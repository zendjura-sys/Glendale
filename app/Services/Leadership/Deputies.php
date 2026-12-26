<?php

namespace App\Services\Leadership;

use App\Models\Clan;
use App\Models\ClanLog;
use App\Models\Family;
use App\Models\FamilyAuditLog;
use App\Models\FamilyMember;
use App\Models\GroupAbsence;
use App\Models\GroupDeputy;
use App\Models\User;
use App\Notifications\LeadershipNotice;
use App\Services\Auth\SecurityCheck;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Заступник на час (T106): лідер додає людині права до певного дня, ранг не міняється, а права зникають самі.
 * Ранги, права й налаштування не передаються — інакше заступник міг би лишити їх собі назавжди; казна — лише
 * окремою галочкою. Видалити групу, передати лідерство чи призначити заступника може тільки сам лідер.
 */
class Deputies
{
    public const MAX_DAYS = 60;

    /** Те, що дозволило б лишити права собі. */
    private const NEVER = ['ranks.manage', 'settings.manage'];

    /** Лише окремою галочкою. */
    public const MONEY = 'treasury.manage';

    /** @var array<string, GroupDeputy|null> */
    private array $rows = [];

    public function __construct(private readonly Plugins $plugins) {}

    /** Чи має людина це право за дорученням просто зараз. */
    public function allows(string $kind, int $groupId, int $userId, string $permission): bool
    {
        $row = $this->active($kind, $groupId);

        return $row !== null && $row->user_id === $userId && in_array($permission, $row->permissions, true) && ! in_array($permission, self::NEVER, true);
    }

    public function is(string $kind, int $groupId, int $userId): bool
    {
        return $this->active($kind, $groupId)?->user_id === $userId;
    }

    /**
     * Блок над складом: лідерові — вибір, заступнику — його права й строк. Решті — нічого.
     *
     * @return array<string, mixed>|null
     */
    public function panel(Family|Clan $group, User $viewer): ?array
    {
        if (! $this->plugins->on('group_deputy')) {
            return null;
        }
        $row = $this->active(Groups::kind($group), $group->id);
        $leader = $group->owner_id === $viewer->id;
        if (! $leader && $row?->user_id !== $viewer->id) {
            return null;
        }
        $names = $this->permissions($group);

        return [
            'leader' => $leader,
            'max_days' => self::MAX_DAYS,
            'current' => $row === null ? null : [
                'user' => $row->user?->toCard(),
                // Останній день включно.
                'to' => $row->ends_at->copy()->setTimezone('Europe/Kyiv')->subSecond()->toDateString(),
                'permissions' => array_values(array_intersect_key($names, array_flip($row->permissions))),
            ],
            'permissions' => $leader ? array_map(fn (string $key) => ['key' => $key, 'label' => $names[$key], 'money' => $key === self::MONEY], array_keys($names)) : [],
            // Лідер записав відпустку — одразу пропонуємо лишити когось за себе до її кінця.
            'absence_to' => $leader && $row === null ? GroupAbsence::query()->where('group_kind', Groups::kind($group))->where('group_id', $group->id)->where('user_id', $viewer->id)
                ->whereNull('returned_at')->where('ends_on', '>=', now('Europe/Kyiv')->toDateString())->orderBy('ends_on')->first()?->ends_on->toDateString() : null,
        ];
    }

    /** @param list<string> $permissions */
    public function appoint(Family|Clan $group, User $leader, User $user, array $permissions, string $to): void
    {
        abort_unless($group->owner_id === $leader->id, 403, 'Призначити заступника може лише лідер.');
        $groups = app(Groups::class);
        $end = CarbonImmutable::parse($to, 'Europe/Kyiv')->startOfDay();
        $today = CarbonImmutable::now('Europe/Kyiv')->startOfDay();
        $permissions = array_values(array_intersect(array_keys($this->permissions($group)), $permissions));
        $error = match (true) {
            SecurityCheck::leaderNeeds2fa($leader) => ['two_factor' => 'Увімкніть двофакторний захист або ключ доступу в налаштуваннях безпеки — без нього права не передати.'],
            $user->id === $leader->id || ! $groups->isMember($group, $user) => ['user_id' => 'Оберіть людину зі складу.'],
            $permissions === [] => ['permissions' => 'Позначте хоча б одне право.'],
            $end->lt($today) => ['to' => 'Цей день уже минув.'],
            $end->gte($today->addDays(self::MAX_DAYS)) => ['to' => 'Щонайбільше на '.self::MAX_DAYS.' днів.'],
            // Казну захищаємо так само, як у самого лідера.
            in_array(self::MONEY, $permissions, true) && $this->plugins->on('leader_2fa') && ! SecurityCheck::hasSecondFactor($user) => ['permissions' => 'Щоб довірити казну, ця людина має ввімкнути двофакторний захист.'],
            default => null,
        };
        if ($error !== null) {
            throw ValidationException::withMessages($error);
        }
        $kind = Groups::kind($group);
        $previous = $this->active($kind, $group->id);
        DB::transaction(function () use ($group, $kind, $leader, $user, $permissions, $end) {
            $this->open($kind, $group->id)->update(['closed_at' => now()]);
            GroupDeputy::query()->create([
                'group_kind' => $kind, 'group_id' => $group->id, 'user_id' => $user->id, 'leader_id' => $leader->id,
                'permissions' => $permissions, 'ends_at' => $end->addDay()->utc(),
            ]);
        });
        $this->rows = [];
        $date = $end->format('d.m');
        $this->journal($group, $leader, $user, 'DEPUTY_SET', "Заступник на час: {$user->name} до {$date}", ['to' => $end->format('d.m.Y'), 'rights' => count($permissions)]);
        $this->tell($group, $user, $leader, 'довіряє вам права в '.Groups::name($group)." до {$date} включно");
        if ($previous?->user !== null && $previous->user_id !== $user->id) {
            $this->tell($group, $previous->user, $leader, 'завершує ваше доручення в '.Groups::name($group));
        }
    }

    /** Лідер скасовує раніше, або сам заступник відмовляється. */
    public function cancel(Family|Clan $group, User $by): void
    {
        $row = $this->active(Groups::kind($group), $group->id);
        abort_if($row === null, 404, 'Доручення вже немає.');
        abort_unless($group->owner_id === $by->id || $row->user_id === $by->id, 403);
        $this->close($row);
        $this->journal($group, $by, $row->user, 'DEPUTY_END', 'Доручення завершено', []);
        $other = $row->user_id === $by->id ? User::query()->find($group->owner_id) : $row->user;
        if ($other instanceof User) {
            $this->tell($group, $other, $by, ($row->user_id === $by->id ? 'більше не заступник у ' : 'завершує ваше доручення в ').Groups::name($group));
        }
    }

    /** Людина пішла зі складу або лідер змінився: повернеться — без старих прав. */
    public function drop(string $kind, int $groupId, ?int $userId = null): void
    {
        $this->open($kind, $groupId)->when($userId, fn ($q, int $id) => $q->where('user_id', $id))->update(['closed_at' => now()]);
        $this->rows = [];
    }

    /** Права зникають самі рівно о кінці строку; тут — лише запис у журналі й сповіщення. */
    public function sweep(): int
    {
        $count = 0;
        GroupDeputy::query()->with('user')->whereNull('closed_at')->where('ends_at', '<=', now())->eachById(function (GroupDeputy $row) use (&$count) {
            if (! $this->close($row)) {
                return;
            }
            $group = app(Groups::class)->find($row->group_kind, $row->group_id);
            if (! $group instanceof Family && ! $group instanceof Clan) {
                return;
            }
            $this->journal($group, null, $row->user, 'DEPUTY_END', 'Строк доручення минув', []);
            foreach ([$row->user, User::query()->find($group->owner_id)] as $user) {
                if ($user instanceof User) {
                    $this->tell($group, $user, null, 'Строк доручення в '.Groups::name($group).' минув');
                }
            }
            $count++;
        });

        return $count;
    }

    private function active(string $kind, int $groupId): ?GroupDeputy
    {
        $key = "{$kind}:{$groupId}";
        if (! array_key_exists($key, $this->rows)) {
            $this->rows[$key] = $this->plugins->on('group_deputy') ? $this->open($kind, $groupId)->with('user')->latest('id')->first() : null;
        }
        $row = $this->rows[$key];

        // Час звіряємо щоразу: пам’ять запиту не продовжує права.
        return $row !== null && $row->ends_at->isFuture() ? $row : null;
    }

    /** @return Builder<GroupDeputy> */
    private function open(string $kind, int $groupId): Builder
    {
        return GroupDeputy::query()->where('group_kind', $kind)->where('group_id', $groupId)->whereNull('closed_at');
    }

    private function close(GroupDeputy $row): bool
    {
        $this->rows = [];

        return GroupDeputy::query()->whereKey($row->id)->whereNull('closed_at')->update(['closed_at' => now()]) === 1;
    }

    /** @return array<string, string> */
    private function permissions(Family|Clan $group): array
    {
        return array_diff_key($group instanceof Family ? Family::PERMISSIONS : Clan::PERMISSIONS, array_flip(self::NEVER));
    }

    /** @param array<string, mixed> $details */
    private function journal(Family|Clan $group, ?User $by, ?User $target, string $action, string $text, array $details): void
    {
        if ($group instanceof Clan) {
            ClanLog::query()->create(['clan_id' => $group->id, 'actor_id' => $by?->id, 'action' => 'deputy', 'text' => $text, 'created_at' => now()]);

            return;
        }
        $member = fn (?User $user) => $user === null ? null : FamilyMember::query()->where('family_id', $group->id)->where('user_id', $user->id)->value('id');
        FamilyAuditLog::query()->create([
            'family_id' => $group->id, 'actor_user_id' => $by?->id, 'actor_member_id' => $member($by), 'target_member_id' => $member($target),
            'action' => $action, 'details' => $details ?: null, 'created_at' => now(),
        ]);
    }

    private function tell(Family|Clan $group, User $user, ?User $actor, string $text): void
    {
        $user->notify(new LeadershipNotice(Groups::kind($group), $group->id, $actor, $text, Groups::url($group).($group instanceof Clan ? '?tab=members' : '/members')));
    }
}
