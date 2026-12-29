<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyPunishment;
use App\Models\FamilyReport;
use App\Models\FamilyShift;
use App\Models\GroupAbsence;
use App\Services\Leadership\Absences;
use App\Services\Leadership\Groups;
use App\Support\Plugins\Plugins;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Хто готовий до підвищення (T101). Лідер задає умови до рангу: дні, схвалені звіти й відпрацьовані зміни в
 * нинішньому ранзі, екзамен. Само нічого не підвищується: список лише підказує, рішення — за людиною.
 * Новачків із ввімкненим авторангом веде FamilyNewbies — тут їх немає.
 */
class FamilyPromotions
{
    /** «Пізніше» — нагадати знову за стільки днів. */
    public const LATER_DAYS = 14;

    public function __construct(
        private readonly Plugins $plugins,
        private readonly FamilyGate $gate,
        private readonly FamilyService $families,
        private readonly FamilyNewbies $newbies,
        private readonly RankExams $exams,
        private readonly Absences $absences,
        private readonly FamilyAudit $audit,
        private readonly FamilyNotifier $notifier,
    ) {}

    /** @return array{days: int, reports: int, shifts: int}|null Умови до рангу або null, якщо їх не задано. */
    public function rule(Family $family, int $rank): ?array
    {
        $rule = $family->settings['promotion'][$rank] ?? null;
        if (! is_array($rule) || ! ($rule['on'] ?? false)) {
            return null;
        }

        return ['days' => (int) ($rule['days'] ?? 0), 'reports' => (int) ($rule['reports'] ?? 0), 'shifts' => (int) ($rule['shifts'] ?? 0)];
    }

    /**
     * Умови всіх рангів — для редактора лідера.
     *
     * @return list<array<string, mixed>>
     */
    public function rules(Family $family): array
    {
        return array_map(function (int $rank) use ($family): array {
            $saved = (array) ($family->settings['promotion'][$rank] ?? []);
            $exam = (array) ($saved['exam'] ?? []);

            return [
                'rank' => $rank,
                'title' => $family->rankTitle($rank),
                'on' => (bool) ($saved['on'] ?? false),
                'days' => (int) ($saved['days'] ?? 14),
                'reports' => (int) ($saved['reports'] ?? 5),
                'shifts' => (int) ($saved['shifts'] ?? 0),
                'exam' => [
                    'questions' => FamilyCharter::clean((array) ($exam['questions'] ?? []), RankExams::MAX_QUESTIONS),
                    'pass' => (int) ($exam['pass'] ?? 80),
                    'pause_hours' => (int) ($exam['pause_hours'] ?? 24),
                ],
            ];
        }, range(2, Family::DEPUTY_RANK));
    }

    /** @param array<string, mixed> $rule */
    public function saveRule(Family $family, FamilyMember $actor, int $rank, array $rule): void
    {
        // Умови до рангу, який сам дати не можеш, теж не твої.
        abort_unless($this->mayGive($family, $actor, $rank), 403, 'Умови можна задавати лише для рангів, нижчих за ваш.');
        $settings = (array) $family->settings;
        $settings['promotion'][$rank] = [
            'on' => (bool) $rule['on'], 'days' => (int) $rule['days'], 'reports' => (int) $rule['reports'], 'shifts' => (int) $rule['shifts'],
            'exam' => [
                'questions' => FamilyCharter::clean((array) ($rule['exam']['questions'] ?? []), RankExams::MAX_QUESTIONS),
                'pass' => (int) ($rule['exam']['pass'] ?? 80),
                'pause_hours' => (int) ($rule['exam']['pause_hours'] ?? 24),
            ],
        ];
        $family->forceFill(['settings' => $settings])->save();
        $this->audit->log($family, 'PROMOTION_RULE', $actor, null, ['rank' => $family->rankTitle($rank), 'on' => (bool) $rule['on'], 'questions' => count($settings['promotion'][$rank]['exam']['questions'])]);
        $this->notifier->refresh($family, 'members');
    }

    /**
     * Власний поступ до наступного рангу.
     *
     * @return array<string, mixed>|null
     */
    public function mine(Family $family, FamilyMember $member): ?array
    {
        $rule = $this->plugins->on('family_promotions') ? $this->rule($family, $member->rank + 1) : null;
        if ($rule === null || $this->automatic($family, $member)) {
            return null;
        }
        $row = $this->rows($family, collect([$member]))[0];

        return ['rank' => $member->rank + 1, 'title' => $family->rankTitle($member->rank + 1), ...$row['progress'], 'exam' => $this->exams->state($family, $member, $member->rank + 1)];
    }

    /**
     * Готові, кого саме ця людина має право підвищити.
     *
     * @return list<array<string, mixed>>
     */
    public function ready(Family $family, FamilyMember $actor): array
    {
        if (! $this->plugins->on('family_promotions') || ! $this->gate->can($actor, $family, 'members.manage')) {
            return [];
        }
        $away = $this->absences->awayIds($family);

        return array_values(array_map(fn (array $row): array => [
            'member' => $row['member']->toCard($family),
            'to_rank' => $row['member']->rank + 1,
            'to_title' => $family->rankTitle($row['member']->rank + 1),
            'away' => in_array($row['member']->user_id, $away, true),
            ...$row['progress'],
            'exam_result' => $row['exam_result'],
        ], array_filter(
            $this->readyRows($family),
            fn (array $row) => ! $row['member']->promotion_later_until?->isFuture()
                && $actor->outranks($row['member'], $family) && $this->mayGive($family, $actor, $row['member']->rank + 1),
        )));
    }

    public function promote(Family $family, FamilyMember $actor, FamilyMember $member, int $to): void
    {
        $this->assertReady($family, $member, $to);
        $this->families->setRank($family, $actor, $member, $to);
    }

    public function later(Family $family, FamilyMember $actor, FamilyMember $member, int $to): void
    {
        $this->assertReady($family, $member, $to);
        abort_unless($actor->outranks($member, $family), 403);
        // Після паузи нагадаємо знову — тому позначку «сповістили» знімаємо.
        $member->update(['promotion_later_until' => now()->addDays(self::LATER_DAYS), 'promotion_noticed_at' => null]);
    }

    /** Раз на обхід: сказати тим, хто веде склад, що хтось дозрів. Про одного — один раз. */
    public function sweep(): int
    {
        if (! $this->plugins->on('family_promotions')) {
            return 0;
        }
        $count = 0;
        Family::query()->whereIn('status', Family::WORKING)->whereNotNull('settings')->each(function (Family $family) use (&$count): void {
            if (empty($family->settings['promotion'])) {
                return;
            }
            foreach ($this->readyRows($family) as $row) {
                $member = $row['member'];
                if ($member->promotion_noticed_at !== null || $member->promotion_later_until?->isFuture()
                    || FamilyMember::query()->whereKey($member->id)->whereNull('promotion_noticed_at')->update(['promotion_noticed_at' => now()]) === 0) {
                    continue;
                }
                $leaders = $this->gate->holders($family, 'members.manage')
                    ->filter(fn (FamilyMember $m) => $m->outranks($member, $family) && $this->mayGive($family, $m, $member->rank + 1));
                $this->notifier->members($leaders, $family, 'rank', "{$member->displayName()} — час підвищити до «{$family->rankTitle($member->rank + 1)}»: усі умови виконано", route('families.promotions', $family, absolute: false));
                $count++;
            }
        });

        return $count;
    }

    private function assertReady(Family $family, FamilyMember $member, int $to): void
    {
        $ready = $member->rank + 1 === $to && collect($this->readyRows($family))->contains(fn (array $row) => $row['member']->id === $member->id);
        if (! $ready) {
            throw ValidationException::withMessages(['member' => 'Список уже змінився. Оновіть сторінку.']);
        }
    }

    private function mayGive(Family $family, FamilyMember $actor, int $rank): bool
    {
        return $rank < Family::LEADER_RANK && ($actor->user_id === $family->owner_id || $rank < $actor->rank);
    }

    /** Новачка до цільового рангу доведе авторанг. */
    private function automatic(Family $family, FamilyMember $member): bool
    {
        return (bool) $family->setting('newbies.enabled', false) && $this->newbies->isNewbie($family, $member);
    }

    /** @return list<array{member: FamilyMember, progress: array<string, mixed>, exam_result: string|null}> */
    private function readyRows(Family $family): array
    {
        $ranks = array_values(array_filter(range(1, Family::DEPUTY_RANK - 1), fn (int $rank) => $this->rule($family, $rank + 1) !== null));
        if ($ranks === []) {
            return [];
        }
        $members = FamilyMember::query()->with('user')->where('family_id', $family->id)->where('status', FamilyMember::STATUS_ACTIVE)
            ->whereIn('rank', $ranks)->whereNull('probation_until')->where('user_id', '!=', $family->owner_id)
            ->orderByDesc('rank')->orderBy('id')->get()
            ->reject(fn (FamilyMember $m) => $this->automatic($family, $m))->values();

        return array_values(array_filter($this->rows($family, $members->toBase()), fn (array $row) => $row['progress']['ready']));
    }

    /**
     * Поступ одразу для всіх — по одному запиту на звіти, зміни, відпустки, покарання й екзамени.
     *
     * @param  Collection<int, FamilyMember>  $members
     * @return list<array{member: FamilyMember, progress: array<string, mixed>, exam_result: string|null}>
     */
    private function rows(Family $family, Collection $members): array
    {
        if ($members->isEmpty()) {
            return [];
        }
        $ids = array_values($members->map(fn (FamilyMember $m) => $m->id)->all());
        $since = fn (string $column) => fn ($q) => $q->selectRaw('coalesce(m.rank_since, m.joined_at, m.created_at)')->from('family_members as m')->whereColumn('m.id', $column);
        $reports = DB::table('family_reports')->where('family_id', $family->id)->where('status', FamilyReport::STATUS_APPROVED)->whereIn('beneficiary_id', $ids)
            ->where('created_at', '>=', $since('family_reports.beneficiary_id'))->selectRaw('beneficiary_id, count(*) as total')->groupBy('beneficiary_id')->pluck('total', 'beneficiary_id');
        $shifts = FamilyShift::query()->where('family_id', $family->id)->whereIn('member_id', $ids)->whereNotNull('checked_in_at')->where('ends_at', '<=', now())
            ->where('starts_at', '>=', $since('family_shifts.member_id'))->selectRaw('member_id, count(*) as total')->groupBy('member_id')->pluck('total', 'member_id');
        $punished = FamilyPunishment::query()->active()->whereIn('member_id', $ids)
            ->whereIn('type', [FamilyPunishment::TYPE_WARN, FamilyPunishment::TYPE_REPRIMAND, FamilyPunishment::TYPE_MUTE])->pluck('member_id')->flip();
        $rests = $this->absences->on($family)
            ? GroupAbsence::query()->where('group_kind', Groups::FAMILY)->where('group_id', $family->id)->whereIn('user_id', $members->map(fn (FamilyMember $m) => $m->user_id))->get()->groupBy('user_id')
            : collect();
        $passed = $this->exams->passed($ids);

        return array_values($members->map(function (FamilyMember $member) use ($family, $reports, $shifts, $punished, $rests, $passed): array {
            $rule = $this->rule($family, $member->rank + 1) ?? ['days' => 0, 'reports' => 0, 'shifts' => 0];
            $from = $member->rankSince() ?? $member->created_at;
            $days = max(0, (int) $from->diffInDays(now()) - $this->restDays($rests->get($member->user_id), $from));
            $needs = [];
            foreach (['days' => $days, 'reports' => (int) ($reports[$member->id] ?? 0), 'shifts' => (int) ($shifts[$member->id] ?? 0)] as $key => $have) {
                if ($rule[$key] > 0) {
                    $needs[] = ['key' => $key, 'have' => min($have, $rule[$key]), 'need' => $rule[$key]];
                }
            }
            $clean = ! $punished->has($member->id);
            $exam = $passed->get($member->id);
            $exam = $exam !== null && $exam->rank === $member->rank + 1 && $exam->created_at->gte($from) ? $exam : null;
            $examDone = $exam !== null || $this->exams->exam($family, $member->rank + 1) === null;

            return [
                'member' => $member,
                'progress' => ['needs' => $needs, 'clean' => $clean, 'ready' => $clean && $examDone && collect($needs)->every(fn (array $n) => $n['have'] >= $n['need'])],
                'exam_result' => $exam !== null ? "{$exam->score} з ".count($exam->questions) : null,
            ];
        })->all());
    }

    /**
     * Дні відпустки стоять на паузі: строк не скидається, але й не йде.
     *
     * @param  Collection<int, GroupAbsence>|null  $rows
     */
    private function restDays(?Collection $rows, CarbonInterface $from): int
    {
        return (int) ($rows?->sum(function (GroupAbsence $row) use ($from): int {
            $start = $row->starts_on->max($from->copy()->startOfDay());
            $end = ($row->returned_at ?? now())->copy()->startOfDay()->min($row->ends_on->copy()->addDay());

            return max(0, (int) $start->diffInDays($end, false));
        }) ?? 0);
    }
}
