<?php

namespace App\Services\Shifts;

use App\Models\Clan;
use App\Models\ClanShift;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyShift;
use App\Models\FamilyShiftPartner;
use App\Notifications\EventReminder;
use App\Services\Families\ShiftGoals;
use App\Services\Leadership\Absences;
use App\Support\UserTime;

/**
 * Нагадування перед зміною (сім’ї й клани), якщо в налаштуваннях групи воно увімкнене: сім’ї — за годину
 * і за 10 хвилин (бригадиру й напарникам), клани — за годину. Кожне нагадування — лише раз.
 * Після зміни бригадир отримує підсумок: завдання, напарники, звіти команди за час зміни.
 */
class ShiftReminders
{
    public function __construct(private readonly ShiftGoals $goals, private readonly Absences $absences) {}

    public function remind(): int
    {
        $sent = 0;
        $window = [now(), now()->addHour()];

        // Сім’ї: за годину і ще раз за 10 хвилин — бригадиру й схваленим напарникам.
        foreach ([['reminded_at', 60, 'о'], ['reminded_soon_at', 10, 'за 10 хв, о']] as [$column, $minutes, $prefix]) {
            FamilyShift::query()->with(['member.user', 'partners.member.user'])->whereNull($column)->whereNotNull('member_id')
                ->whereBetween('starts_at', [now(), now()->addMinutes($minutes)])->limit(500)->get()
                ->each(function (FamilyShift $s) use (&$sent, $column, $prefix) {
                    $s->forceFill([$column => now()])->save();
                    $family = Family::query()->find($s->family_id);
                    if ($family === null || ! $family->sectionEnabled('shifts') || ! $family->setting('shifts.remind', true)) {
                        return;
                    }
                    $team = collect([$s->member])->merge($s->partners->where('status', FamilyShiftPartner::APPROVED)->pluck('member'))->filter();
                    foreach ($team as $member) {
                        if ($member->user === null || $this->absences->isAway($family, $member->user->id)) {
                            continue;
                        }
                        $member->user->notify(new EventReminder(
                            'Зміна «'.$s->title.'» '.$prefix.' '.UserTime::format($s->starts_at, $member->user, 'H:i').' — '.$family->name,
                            '/f/'.$family->slug.'/shifts',
                            $family->id,
                        ));
                        $sent++;
                    }
                });
        }

        // Почав зміну (з годинника чи телефона) — за 10 хв до кінця вібрація й нагадування закінчити.
        FamilyShift::query()->with('member.user')->whereNotNull('checked_in_at')->whereNull('checked_out_at')->whereNull('reminded_end_at')
            ->whereBetween('ends_at', [now(), now()->addMinutes(10)])->limit(500)->get()
            ->each(function (FamilyShift $s) use (&$sent) {
                $s->forceFill(['reminded_end_at' => now()])->save();
                $family = Family::query()->find($s->family_id);
                if ($family === null || $s->member?->user === null) {
                    return;
                }
                $s->member->user->notify(new EventReminder(
                    'Зміна «'.$s->title.'» закінчується о '.UserTime::format($s->ends_at, $s->member->user, 'H:i').' — не забудьте відмітити «Закінчив»',
                    '/f/'.$family->slug.'/shifts',
                    $family->id,
                ));
                $sent++;
            });

        ClanShift::query()->with('user')->whereNull('reminded_at')->whereNotNull('user_id')
            ->whereBetween('starts_at', $window)->limit(500)->get()
            ->each(function (ClanShift $s) use (&$sent) {
                $s->forceFill(['reminded_at' => now()])->save();
                $clan = Clan::query()->find($s->clan_id);
                if ($clan === null || $s->user === null || ! $clan->hasFeature('shifts') || ! $clan->setting('shifts_remind') || $this->absences->isAway($clan, $s->user->id)) {
                    return;
                }
                $s->user->notify(new EventReminder(
                    'Зміна «'.$s->title.'» о '.UserTime::format($s->starts_at, $s->user, 'H:i').' — '.$clan->name,
                    '/clans/'.$clan->slug.'?tab=shifts',
                ));
                $sent++;
            });

        return $sent;
    }

    /** Підсумок бригадиру після завершення зміни (лише зміни, що скінчилися за останню добу). */
    public function summarize(): int
    {
        $sent = 0;
        FamilyShift::query()->with(['member.user', 'partners.member'])->whereNull('summarized_at')->whereNotNull('member_id')
            ->whereBetween('ends_at', [now()->subDay(), now()])->limit(500)->get()
            ->each(function (FamilyShift $s) use (&$sent) {
                $s->forceFill(['summarized_at' => now()])->save();
                $family = Family::query()->find($s->family_id);
                $user = $s->member?->user;
                if ($family === null || $user === null || ! $family->sectionEnabled('shifts')) {
                    return;
                }
                $user->notify(new EventReminder($this->summary($s), '/f/'.$family->slug.'/shifts', $family->id));
                $sent++;
            });

        return $sent;
    }

    public function summary(FamilyShift $s): string
    {
        $partners = $s->partners->where('status', FamilyShiftPartner::APPROVED);
        $team = $partners->pluck('member_id')->push($s->member_id)->filter()->all();
        $reports = FamilyReport::query()->where('family_id', $s->family_id)->whereIn('beneficiary_id', $team)
            ->whereBetween('created_at', [$s->starts_at, $s->ends_at->copy()->addHours(ShiftGoals::GRACE_HOURS)])->get(['status']);
        $parts = ['Зміна «'.$s->title.'» завершилась'];
        if ($s->checked_in_at !== null) {
            $m = $s->workedMinutes();
            $parts[] = 'відпрацьовано '.($m >= 60 ? intdiv($m, 60).' год '.($m % 60).' хв' : $m.' хв');
        }
        if ($s->goal) {
            $count = (int) $s->goal['count'];
            $done = $s->completed_at ? $count : min($count, $this->goals->progress($s));
            $parts[] = 'завдання '.$done.'/'.$count.($done >= $count ? ' ✅' : '');
        }
        $parts[] = $partners->isEmpty() ? 'без напарників' : 'напарники: '.$partners->map(fn (FamilyShiftPartner $p) => $p->member instanceof FamilyMember ? $p->member->displayName() : null)->filter()->implode(', ');
        $parts[] = 'звітів команди: '.$reports->count().' (схвалено '.$reports->where('status', FamilyReport::STATUS_APPROVED)->count().')';

        return implode(' · ', $parts);
    }
}
