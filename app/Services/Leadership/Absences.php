<?php

namespace App\Services\Leadership;

use App\Models\Clan;
use App\Models\Community;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GroupAbsence;
use App\Models\User;
use App\Notifications\LeadershipNotice;
use App\Services\Clans\ClanService;
use App\Services\Families\FamilyAudit;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyGate;
use App\Services\Families\FamilyNotifier;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * «Мене не буде з … до …»: поки людина у відпустці, вона не «неактивна» — нагадування, норми й
 * випробувальний термін чекають. Виплати не чіпаємо: що зароблено, те й лишається.
 */
class Absences
{
    /** Найбільше, що може дозволити лідер; 0 — відпустки вимкнено. */
    public const MAX_DAYS = 90;

    /** Наскільки наперед можна попередити. */
    public const AHEAD_DAYS = 60;

    /** @var array<string, Collection<int, GroupAbsence>> */
    private array $rows = [];

    public function __construct(
        private readonly Plugins $plugins,
        private readonly Groups $groups,
        private readonly ClanService $clans,
        private readonly FamilyGate $gate,
        private readonly FamilyAudit $audit,
        private readonly FamilyChat $familyChat,
        private readonly FamilyNotifier $familyNotifier,
    ) {}

    public function on(Family|Clan|Community $group): bool
    {
        return ! $group instanceof Community && $this->plugins->on('group_absence');
    }

    /** @return list<int> Хто відсутній сьогодні (user_id). */
    public function awayIds(Family|Clan|Community $group): array
    {
        $day = $this->day()->toDateString();

        return array_values($this->open($group)->filter(fn (GroupAbsence $a) => $a->started($day) && $a->ends_on->toDateString() >= $day)
            ->map(fn (GroupAbsence $a) => $a->user_id)->all());
    }

    public function isAway(Family|Clan|Community $group, int $userId): bool
    {
        return in_array($userId, $this->awayIds($group), true);
    }

    /** Людині у відпустці не нагадують. */
    public function assertHere(Family|Clan|Community $group, User $target): void
    {
        if ($this->isAway($group, $target->id)) {
            throw ValidationException::withMessages(['member' => 'Людина у відпустці — нагадування почекають.']);
        }
    }

    /**
     * Блок над складом: моя відпустка, дозволений строк і чи можу я його змінити.
     *
     * @return array{mine: array{from: string, to: string, reason: string|null, now: bool}|null, max_days: int, can_limit: bool}|null
     */
    public function panel(Family|Clan $group, User $viewer): ?array
    {
        if (! $this->on($group)) {
            return null;
        }
        $limit = $this->canLimit($group, $viewer);

        return $this->limit($group) === 0 && ! $limit ? null : [
            'mine' => $this->state($group, $viewer->id, true),
            'max_days' => $this->limit($group),
            'can_limit' => $limit,
        ];
    }

    /**
     * Причину бачить сама людина й ті, хто веде склад; решта — лише дати.
     *
     * @return array{from: string, to: string, reason: string|null, now: bool}|null
     */
    public function state(Family|Clan $group, int $userId, bool $withReason): ?array
    {
        $day = $this->day()->toDateString();
        $row = $this->open($group)->first(fn (GroupAbsence $a) => $a->user_id === $userId && $a->ends_on->toDateString() >= $day);

        return $row === null ? null : [
            'from' => $row->starts_on->toDateString(),
            'to' => $row->ends_on->toDateString(),
            'reason' => $withReason ? $row->reason : null,
            'now' => $row->started($day),
        ];
    }

    public function announce(Family|Clan $group, User $user, string $from, string $to, ?string $reason): void
    {
        $limit = $this->limit($group);
        abort_if($limit === 0, 403, 'Лідер вимкнув відпустки.');
        $today = $this->day();
        [$start, $end] = [CarbonImmutable::parse($from, 'Europe/Kyiv')->startOfDay(), CarbonImmutable::parse($to, 'Europe/Kyiv')->startOfDay()];
        $error = match (true) {
            $start->lt($today) => ['from' => 'Заднім числом не можна: почніть із сьогодні або пізніше.'],
            $start->gt($today->addDays(self::AHEAD_DAYS)) => ['from' => 'Попередити можна щонайбільше за '.self::AHEAD_DAYS.' днів.'],
            $end->lt($start) => ['to' => 'Повернення не може бути раніше за початок.'],
            (int) round($start->diffInDays($end)) + 1 > $limit => ['to' => "Лідер дозволяє щонайбільше {$limit} дн."],
            $this->state($group, $user->id, true) !== null => ['from' => 'Відпустку вже записано. Спершу скасуйте її.'],
            default => null,
        };
        if ($error !== null) {
            throw ValidationException::withMessages($error);
        }
        $reason = trim((string) $reason) ?: null;
        GroupAbsence::query()->create([
            'group_kind' => Groups::kind($group), 'group_id' => $group->id, 'user_id' => $user->id,
            'starts_on' => $start->toDateString(), 'ends_on' => $end->toDateString(), 'reason' => $reason,
        ]);
        $this->rows = [];
        $dates = $start->format('d.m').' — '.$end->format('d.m');
        $this->journal($group, $user, 'ABSENCE_START', "Відпустка: {$dates}", ['from' => $start->format('d.m.Y'), 'to' => $end->format('d.m.Y')]);
        $text = $this->name($group, $user).": відпустка {$dates}".($reason ? " — {$reason}" : '');
        if ($group instanceof Family) {
            $this->familyNotifier->holders($group, 'members.manage', 'absence', $text, '/f/'.$group->slug.'/members', $this->gate->member($group, $user));

            return;
        }
        $this->groups->people($group)->map(fn (array $p) => $p['user'])
            ->filter(fn (User $u) => $u->id !== $user->id && $this->groups->canManage($group, $u))
            ->each(fn (User $u) => $u->notify(new LeadershipNotice('clan', $group->id, $user, $text, '/clans/'.$group->slug.'?tab=members')));
    }

    /** Скасувати заплановану або повернутися раніше. */
    public function finish(Family|Clan $group, User $user): string
    {
        $row = $this->open($group)->first(fn (GroupAbsence $a) => $a->user_id === $user->id);
        abort_if($row === null, 404, 'Відпустки вже немає.');
        $today = $this->day();
        $started = $row->started($today->toDateString());
        $this->close($group, $row, $user, $today->min($row->ends_on->shiftTimezone('Europe/Kyiv')->addDay()));

        return $started ? 'З поверненням! Норми й нагадування знову діють.' : 'Відпустку скасовано.';
    }

    public function setLimit(Family|Clan $group, User $actor, int $days): void
    {
        abort_unless($this->canLimit($group, $actor), 403);
        if ($group->absence_days === $days) {
            return;
        }
        $was = $group->absence_days;
        $group->forceFill(['absence_days' => $days])->save();
        $this->journal($group, $actor, 'ABSENCE_LIMIT', 'Відпустка: '.($days === 0 ? 'вимкнено' : "до {$days} дн."), ['from' => $was, 'to' => $days]);
    }

    /** Щоранку: у кого відпустка скінчилася — привітати в чаті й сповістити саму людину. */
    public function sweep(): int
    {
        $count = 0;
        $today = $this->day();
        GroupAbsence::query()->with('user')->whereNull('returned_at')->where('ends_on', '<', $today->toDateString())
            ->eachById(function (GroupAbsence $row) use (&$count) {
                $group = $this->groups->find($row->group_kind, $row->group_id);
                if ($group instanceof Community || $group === null || $row->user === null || ! $this->groups->isMember($group, $row->user)) {
                    $row->update(['returned_at' => now()]);

                    return;
                }
                $this->close($group, $row, $row->user, $row->ends_on->shiftTimezone('Europe/Kyiv')->addDay());
                $row->user->notify(new LeadershipNotice(Groups::kind($group), $group->id, null, 'З поверненням до '.Groups::name($group).'! Відпустка скінчилася — вам раді.', Groups::url($group)));
                $count++;
            });

        return $count;
    }

    public function limit(Family|Clan $group): int
    {
        // Щойно створена модель ще не прочитала типове значення з бази.
        return (int) ($group->absence_days ?? 30);
    }

    private function close(Family|Clan $group, GroupAbsence $row, User $user, CarbonImmutable $back): void
    {
        if (GroupAbsence::query()->whereKey($row->id)->whereNull('returned_at')->update(['returned_at' => now()]) === 0) {
            return;
        }
        $this->rows = [];
        $spent = max(0, (int) round($row->starts_on->shiftTimezone('Europe/Kyiv')->diffInDays($back, false)));
        $this->journal($group, $user, 'ABSENCE_END', $spent > 0 ? 'Повернення з відпустки' : 'Відпустку скасовано', ['days' => $spent]);
        if ($spent === 0) {
            return;
        }
        if ($group instanceof Family) {
            // Випробувальний термін стояв на паузі — дні відпустки до нього повертаються.
            FamilyMember::query()->where('family_id', $group->id)->where('user_id', $user->id)->whereNotNull('probation_until')->whereNull('probation_noticed_at')
                ->each(fn (FamilyMember $m) => $m->update(['probation_until' => $m->probation_until?->addDays($spent)]));
        }
        $text = $this->name($group, $user).' знову з нами. З поверненням! 👋';
        $group instanceof Family ? $this->familyChat->announce($group, $text) : $this->clans->announce($group, $text);
    }

    private function canLimit(Family|Clan $group, User $user): bool
    {
        return $group->owner_id === $user->id || ($group instanceof Family
            ? $this->gate->can($this->gate->member($group, $user), $group, 'settings.manage')
            : $this->clans->can($this->clans->member($group, $user), $group, 'settings.manage'));
    }

    private function name(Family|Clan $group, User $user): string
    {
        return ($group instanceof Family ? $this->gate->member($group, $user)?->displayName() : null) ?? $user->name;
    }

    /** @param  array<string, int|string>  $details */
    private function journal(Family|Clan $group, User $user, string $action, string $text, array $details): void
    {
        if ($group instanceof Family) {
            $member = $this->gate->member($group, $user);
            $this->audit->log($group, $action, $member, $action === 'ABSENCE_LIMIT' ? null : $member, $details);
            $this->familyNotifier->refresh($group, 'members');
        } else {
            $this->clans->log($group, $user, 'absence', $user->name.' · '.$text);
        }
    }

    /** @return Collection<int, GroupAbsence> */
    private function open(Family|Clan|Community $group): Collection
    {
        if (! $this->on($group)) {
            return collect();
        }

        return $this->rows[Groups::kind($group).$group->id] ??= GroupAbsence::query()->where('group_kind', Groups::kind($group))
            ->where('group_id', $group->id)->whereNull('returned_at')->orderBy('id')->get()->toBase();
    }

    private function day(): CarbonImmutable
    {
        return CarbonImmutable::now('Europe/Kyiv')->startOfDay();
    }
}
