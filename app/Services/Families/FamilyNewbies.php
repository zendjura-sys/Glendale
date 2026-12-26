<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Services\Leadership\Absences;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Новачки сім’ї: досвід (XP), наставник і авторанг.
 *
 * XP рахується з того, що вже є: схвалені звіти, пройдений чек-лист, дні в сім’ї.
 * Правило авторангу (налаштування «newbies») лише підвищує новачка до заданого рангу,
 * коли набрано XP і минуло досить днів; понижень автоматика не робить. Наставник, чий
 * новачок пройшов авторанг, отримує бейдж «Наставник» (рахуємо випускників).
 */
class FamilyNewbies
{
    public const XP_REPORT = 10;

    public const XP_ONBOARDING = 20;

    public const XP_DAY = 2;

    /** Дні в сім’ї дають XP не довше за місяць — далі лише справи. */
    public const XP_DAYS_CAP = 30;

    public function __construct(
        private readonly FamilyAudit $audit,
        private readonly FamilyNotifier $notifier,
        private readonly FamilyChat $chat,
    ) {}

    /** Чи учасник ще новачок: активний, ще не пройшов авторанг і нижче цільового рангу. */
    public function isNewbie(Family $family, FamilyMember $member): bool
    {
        return $member->status === FamilyMember::STATUS_ACTIVE
            && $member->graduated_at === null
            && $member->rank < $this->targetRank($family);
    }

    public function targetRank(Family $family): int
    {
        return max(2, min(Family::DEPUTY_RANK - 1, (int) $family->setting('newbies.to_rank', 2)));
    }

    /** XP учасника з уже наявних даних. */
    public function xp(FamilyMember $member, ?int $reports = null): int
    {
        $reports ??= FamilyReport::query()
            ->where('family_id', $member->family_id)
            ->where('beneficiary_id', $member->id)
            ->where('status', FamilyReport::STATUS_APPROVED)
            ->count();
        $days = $member->joined_at ? min(self::XP_DAYS_CAP, (int) $member->joined_at->diffInDays(now())) : 0;

        return $reports * self::XP_REPORT + ($member->onboarded_at ? self::XP_ONBOARDING : 0) + $days * self::XP_DAY;
    }

    /**
     * Шлях новачка для картки: XP, скільки треба, дні й наставник.
     *
     * @return array<string, mixed>|null
     */
    public function progress(Family $family, FamilyMember $member): ?array
    {
        if (! $this->isNewbie($family, $member)) {
            return null;
        }
        $mentor = $member->mentor_id ? FamilyMember::query()->with('user')->find($member->mentor_id) : null;

        return [
            'xp' => $this->xp($member),
            'need_xp' => (int) $family->setting('newbies.xp', 100),
            'days' => $member->joined_at ? (int) $member->joined_at->diffInDays(now()) : 0,
            'need_days' => (int) $family->setting('newbies.days', 7),
            'auto' => (bool) $family->setting('newbies.enabled', false),
            'to_rank' => $this->targetRank($family),
            'to_rank_title' => $family->rankTitle($this->targetRank($family)),
            'mentor' => $mentor?->toCard($family),
        ];
    }

    /**
     * Скільки новачків кожен наставник довів до авторангу.
     *
     * @return Collection<int, int> mentor_id => кількість
     */
    public function graduates(Family $family): Collection
    {
        return FamilyMember::query()
            ->where('family_id', $family->id)
            ->whereNotNull('mentor_id')
            ->whereNotNull('graduated_at')
            ->selectRaw('mentor_id, count(*) as total')
            ->groupBy('mentor_id')
            ->pluck('total', 'mentor_id')
            ->map(fn ($n) => (int) $n);
    }

    /** Призначити (чи зняти) наставника новачку. */
    public function assignMentor(Family $family, FamilyMember $actor, FamilyMember $newbie, ?FamilyMember $mentor): void
    {
        if (! $this->isNewbie($family, $newbie)) {
            throw ValidationException::withMessages(['mentor_id' => 'Наставника призначають лише новачкам.']);
        }
        if ($mentor && ($mentor->family_id !== $family->id || $mentor->status !== FamilyMember::STATUS_ACTIVE || $mentor->id === $newbie->id || $this->isNewbie($family, $mentor))) {
            throw ValidationException::withMessages(['mentor_id' => 'Наставник — досвідчений учасник цієї сім’ї.']);
        }
        if ($newbie->mentor_id === $mentor?->id) {
            return;
        }

        $newbie->update(['mentor_id' => $mentor?->id]);
        $this->audit->log($family, 'MENTOR_ASSIGN', $actor, $newbie, ['mentor' => $mentor?->displayName()]);
        if ($mentor) {
            $url = route('families.members', $family, absolute: false);
            $this->notifier->members($mentor, $family, 'mentor', "Ви — наставник новачка {$newbie->displayName()}", $url);
            $this->notifier->members($newbie, $family, 'mentor', "Ваш наставник — {$mentor->displayName()}: питайте, якщо щось незрозуміло", route('families.show', $family, absolute: false));
        }
        $this->notifier->refresh($family, 'members');
    }

    /**
     * Перевірити новачка й підвищити, якщо умови авторангу виконано. Повертає true, коли підвищено.
     */
    public function check(Family $family, FamilyMember $member): bool
    {
        if (! $family->setting('newbies.enabled', false) || ! $this->isNewbie($family, $member)) {
            return false;
        }
        // Поки триває випробувальний термін, слово за лідером.
        if ($member->probation_until !== null) {
            return false;
        }
        $days = $member->joined_at ? (int) $member->joined_at->diffInDays(now()) : 0;
        if ($days < (int) $family->setting('newbies.days', 7) || $this->xp($member) < (int) $family->setting('newbies.xp', 100)) {
            return false;
        }

        $before = $member->rank;
        $to = $this->targetRank($family);
        $member->update(['rank' => $to, 'graduated_at' => now()]);
        $this->audit->log($family, 'NEWBIE_PROMOTE', null, $member, [
            'from' => $before,
            'to' => $to,
            'from_title' => $family->rankTitle($before),
            'to_title' => $family->rankTitle($to),
            'xp' => $this->xp($member),
        ]);
        $this->chat->sync($family);
        $this->notifier->members($member, $family, 'rank', "Вітаємо! Ви пройшли шлях новачка й тепер «{$family->rankTitle($to)}»", route('families.show', $family, absolute: false));
        if ($member->mentor_id && ($mentor = FamilyMember::query()->find($member->mentor_id))) {
            $this->notifier->members($mentor, $family, 'mentor', "Ваш новачок {$member->displayName()} отримав ранг «{$family->rankTitle($to)}» — дякуємо за наставництво!", route('families.members', $family, absolute: false));
        }
        $this->notifier->refresh($family, 'members');

        return true;
    }

    /** Обхід усіх новачків у сім’ях з увімкненим авторангом (планувальник). */
    public function sweep(): int
    {
        $promoted = 0;
        Family::query()->whereNotNull('settings')->each(function (Family $family) use (&$promoted) {
            if (! $family->setting('newbies.enabled', false)) {
                return;
            }
            FamilyMember::query()
                ->where('family_id', $family->id)
                ->where('status', FamilyMember::STATUS_ACTIVE)
                ->whereNull('graduated_at')
                ->where('rank', '<', $this->targetRank($family))
                ->each(function (FamilyMember $member) use ($family, &$promoted) {
                    $promoted += (int) $this->check($family, $member);
                });
        });

        return $promoted;
    }

    // ── Випробувальний термін ─────────────────────────────────────────────────

    /**
     * Стан випробувального терміну для картки або null, якщо його немає.
     *
     * @return array{until: string, days_left: int, due: bool, mentor: string|null}|null
     */
    public function probation(Family $family, FamilyMember $member): ?array
    {
        if ($member->status !== FamilyMember::STATUS_ACTIVE || $member->probation_until === null) {
            return null;
        }
        $mentor = $member->mentor_id ? FamilyMember::query()->with('user')->where('family_id', $family->id)->find($member->mentor_id) : null;

        return [...self::probationState($member), 'mentor' => $mentor?->displayName()];
    }

    /**
     * @return array{until: string, days_left: int, due: bool}
     */
    public static function probationState(FamilyMember $member): array
    {
        $until = $member->probation_until ?? now();

        return ['until' => $until->toIso8601String(), 'days_left' => max(0, (int) ceil(now()->diffInHours($until, false) / 24)), 'due' => $until->isPast()];
    }

    /** Рішення керівництва: призначити, продовжити, зарахувати чи попрощатися. */
    public function decide(Family $family, FamilyMember $actor, FamilyMember $member, string $action, int $days = 0, ?string $reason = null): void
    {
        if ($member->status !== FamilyMember::STATUS_ACTIVE) {
            throw ValidationException::withMessages(['member' => 'Ця людина вже не в сім’ї.']);
        }
        if (! $actor->outranks($member, $family)) {
            throw ValidationException::withMessages(['member' => 'Рішення ухвалюють лише щодо учасників із нижчим рангом.']);
        }
        if ($action !== 'start' && $member->probation_until === null) {
            throw ValidationException::withMessages(['member' => 'Випробувального терміну вже немає.']);
        }
        if ($action === 'start' && $member->probation_until !== null) {
            throw ValidationException::withMessages(['member' => 'Випробувальний термін уже триває.']);
        }
        $home = route('families.show', $family, absolute: false);

        switch ($action) {
            case 'start':
            case 'extend':
                // Прострочений термін продовжуємо від сьогодні, а не від дати в минулому.
                $from = $action === 'extend' && $member->probation_until?->isFuture() ? $member->probation_until : now();
                $until = $from->copy()->addDays($days);
                $member->update(['probation_until' => $until, 'probation_noticed_at' => null]);
                $date = $until->copy()->timezone('Europe/Kyiv')->format('d.m.Y');
                $this->audit->log($family, $action === 'start' ? 'PROBATION_START' : 'PROBATION_EXTEND', $actor, $member, ['until' => $date, 'reason' => $reason]);
                $this->notifier->members($member, $family, 'probation', ($action === 'start' ? 'Вам призначено випробувальний термін' : 'Випробувальний термін продовжено')." до {$date}".($reason ? ": {$reason}" : ''), $home);
                break;
            case 'pass':
                $member->update(['probation_until' => null, 'probation_noticed_at' => null]);
                $this->audit->log($family, 'PROBATION_PASS', $actor, $member, ['reason' => $reason]);
                $this->notifier->members($member, $family, 'probation', "Випробувальний термін пройдено — ви повноправний учасник [{$family->tag}]! 🎉", $home);
                $this->chat->announce($family, "{$member->displayName()} проходить випробувальний термін. Вітаємо! 🎉");
                $this->check($family, $member);
                break;
            case 'fail':
                $reason = $reason ?: 'не пройдено випробувальний термін';
                app(FamilyService::class)->kick($family, $actor, $member, $reason);
                $this->audit->log($family, 'PROBATION_FAIL', $actor, $member, ['reason' => $reason]);
                break;
        }
        $this->notifier->refresh($family, 'members');
    }

    /** Термін сплив: один раз нагадати про рішення тим, хто веде склад, і наставнику. */
    public function sweepProbation(): int
    {
        $noticed = 0;
        FamilyMember::query()->with('user')->where('status', FamilyMember::STATUS_ACTIVE)
            ->whereNotNull('probation_until')->where('probation_until', '<=', now())->whereNull('probation_noticed_at')
            ->whereIn('family_id', Family::query()->whereIn('status', Family::WORKING)->select('id'))
            ->eachById(function (FamilyMember $member) use (&$noticed) {
                $family = Family::query()->find($member->family_id);
                // У відпустці термін на паузі: рішення — після повернення.
                if ($family === null || app(Absences::class)->isAway($family, (int) $member->user_id) || FamilyMember::query()->whereKey($member->id)->whereNull('probation_noticed_at')->update(['probation_noticed_at' => now()]) === 0) {
                    return;
                }
                $url = route('families.members', $family, absolute: false);
                $this->notifier->holders($family, 'members.manage', 'probation', "Випробувальний термін {$member->displayName()} завершився — ухваліть рішення", $url, $member);
                $mentor = $member->mentor_id ? FamilyMember::query()->where('family_id', $family->id)->where('status', FamilyMember::STATUS_ACTIVE)->find($member->mentor_id) : null;
                if ($mentor) {
                    $this->notifier->members($mentor, $family, 'probation', "Випробувальний термін вашого новачка {$member->displayName()} завершився — розкажіть лідеру, чи все вдається", $url);
                }
                $noticed++;
            });

        return $noticed;
    }
}
