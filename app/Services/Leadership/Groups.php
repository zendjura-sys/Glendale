<?php

namespace App\Services\Leadership;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityLog;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\User;
use App\Services\Clans\ClanService;
use App\Services\Communities\CommunityPermissions;
use App\Services\Families\FamilyAudit;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyGate;
use App\Services\Families\FamilyNotifier;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Сім’я, клан і спільнота під одним кутом: хто лідер, хто в складі й за ким старшинство.
 * Так зміна лідера, чорний список і панель лідера працюють однаково всюди.
 */
class Groups
{
    public const FAMILY = 'family';

    public const CLAN = 'clan';

    public const COMMUNITY = 'community';

    public const KINDS = [self::FAMILY, self::CLAN, self::COMMUNITY];

    private const MODULES = [self::FAMILY => 'families', self::CLAN => 'clans', self::COMMUNITY => 'communities'];

    public function __construct(
        private readonly FamilyGate $gate,
        private readonly FamilyAudit $audit,
        private readonly FamilyChat $familyChat,
        private readonly FamilyNotifier $familyNotifier,
        private readonly ClanService $clans,
        private readonly CommunityPermissions $permissions,
    ) {}

    public function on(string $kind): bool
    {
        return isset(self::MODULES[$kind]) && app(ModuleManager::class)->enabled(self::MODULES[$kind]);
    }

    public function find(string $kind, int $id): Family|Clan|Community|null
    {
        return match ($kind) {
            self::FAMILY => Family::query()->find($id),
            self::CLAN => Clan::query()->find($id),
            self::COMMUNITY => Community::query()->find($id),
            default => null,
        };
    }

    public static function kind(Family|Clan|Community $group): string
    {
        return match (true) {
            $group instanceof Family => self::FAMILY,
            $group instanceof Clan => self::CLAN,
            default => self::COMMUNITY,
        };
    }

    public static function name(Family|Clan|Community $group): string
    {
        return $group instanceof Community ? $group->name : "[{$group->tag}] {$group->name}";
    }

    public static function url(Family|Clan|Community $group): string
    {
        return match (true) {
            $group instanceof Family => '/f/',
            $group instanceof Clan => '/clans/',
            default => '/c/',
        }.$group->slug;
    }

    /**
     * Активний склад із людьми, старші перші: посада, потім хто раніше прийшов.
     *
     * @return Collection<int, array{user: User, standing: int, joined_at: Carbon}>
     */
    public function people(Family|Clan|Community $group): Collection
    {
        $rows = match (true) {
            $group instanceof Family => FamilyMember::query()->with('user')->where('family_id', $group->id)->whereNotNull('user_id')
                ->where('status', FamilyMember::STATUS_ACTIVE)->orderByDesc('rank')->orderBy('id')->get()
                ->map(fn (FamilyMember $m) => ['user' => $m->user, 'standing' => $m->rank, 'joined_at' => $m->joined_at ?? $m->created_at]),
            $group instanceof Clan => ClanMember::query()->with('user')->where('clan_id', $group->id)
                ->where('status', ClanMember::STATUS_ACTIVE)->orderByDesc('rank')->orderBy('id')->get()
                ->map(fn (ClanMember $m) => ['user' => $m->user, 'standing' => $m->rank, 'joined_at' => $m->joined_at ?? $m->created_at]),
            default => CommunityMember::query()->with('user')->where('community_id', $group->id)
                ->where('status', CommunityMember::STATUS_ACTIVE)
                ->orderByRaw("case role when 'owner' then 0 when 'admin' then 1 when 'editor' then 2 else 3 end")->orderBy('id')->limit(500)->get()
                ->map(fn (CommunityMember $m) => ['user' => $m->user, 'standing' => ['owner' => 3, 'admin' => 2, 'editor' => 1][$m->role] ?? 0, 'joined_at' => $m->created_at]),
        };

        return $rows->toBase()->filter(fn (array $row) => $row['user'] instanceof User)->values();
    }

    public function isMember(Family|Clan|Community $group, User $user): bool
    {
        return match (true) {
            $group instanceof Family => FamilyMember::query()->where('family_id', $group->id)->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->exists(),
            $group instanceof Clan => $this->clans->member($group, $user) !== null,
            default => (bool) $group->membershipFor($user)?->isActive(),
        };
    }

    /** Кому дозволено вести склад: приймати, нагадувати, вносити до чорного списку. */
    public function canManage(Family|Clan|Community $group, User $user): bool
    {
        return match (true) {
            $group instanceof Family => $this->gate->can($this->gate->member($group, $user), $group, 'members.manage'),
            $group instanceof Clan => $this->clans->can($this->clans->member($group, $user), $group, 'members.manage'),
            default => (bool) $group->membershipFor($user)?->isAdmin() || $this->permissions->has($group, $user, CommunityPermissions::REVIEW_REQUESTS),
        };
    }

    /**
     * Новий лідер. Попередній (якщо лишився в складі) стає заступником, офіцером чи адміністратором.
     */
    public function appoint(Family|Clan|Community $group, User $next, ?User $actor): void
    {
        $previous = $group->owner_id;
        DB::transaction(function () use ($group, $next, $previous) {
            if ($group instanceof Family) {
                $members = FamilyMember::query()->where('family_id', $group->id);
                (clone $members)->where('user_id', $previous)->where('status', FamilyMember::STATUS_ACTIVE)->update(['rank' => Family::DEPUTY_RANK]);
                (clone $members)->where('user_id', $next->id)->firstOrFail()->update(['rank' => Family::LEADER_RANK, 'duties' => null]);
            } elseif ($group instanceof Clan) {
                $members = ClanMember::query()->where('clan_id', $group->id);
                (clone $members)->where('user_id', $previous)->where('status', ClanMember::STATUS_ACTIVE)->update(['rank' => Clan::LEADER_RANK - 1]);
                (clone $members)->where('user_id', $next->id)->firstOrFail()->update(['rank' => Clan::LEADER_RANK]);
            } else {
                $members = CommunityMember::query()->where('community_id', $group->id);
                (clone $members)->where('role', CommunityMember::ROLE_OWNER)->update(['role' => CommunityMember::ROLE_ADMIN]);
                (clone $members)->where('user_id', $next->id)->firstOrFail()->update(['role' => CommunityMember::ROLE_OWNER]);
            }
            $group->update(['owner_id' => $next->id]);
            app(Deputies::class)->drop(self::kind($group), $group->id);
        });

        $this->log($group, $actor, $next);
        if ($group instanceof Family) {
            $this->gate->forget();
            $this->familyChat->ensure($group);
            $display = FamilyMember::query()->where('family_id', $group->id)->where('user_id', $next->id)->first()?->displayName() ?? $next->name;
            $this->familyChat->announce($group, "👑 Лідерство передано: {$display}.");
            $this->familyNotifier->refresh($group, 'members');
        } elseif ($group instanceof Clan) {
            $this->clans->syncChat($group);
        }
    }

    private function log(Family|Clan|Community $group, ?User $actor, User $next): void
    {
        if ($group instanceof Family) {
            $target = FamilyMember::query()->where('family_id', $group->id)->where('user_id', $next->id)->first();
            $from = $actor === null ? null : FamilyMember::query()->where('family_id', $group->id)->where('user_id', $actor->id)->first();
            $this->audit->log($group, 'RANK_UPDATE', $from, $target, ['transfer' => true, 'from' => $from?->displayName(), 'to' => $target?->displayName()], $actor);
        } elseif ($group instanceof Clan) {
            $this->clans->log($group, $actor, 'transfer', 'Лідерство передано '.$next->name);
        } else {
            CommunityLog::record($group, $actor, 'member.role', $next, 'Власник');
        }
    }

    /** Чорний список: сім’я має свою давню таблицю, клан і спільнота — спільну. */
    public function blocked(Family|Clan|Community $group, User $user): bool
    {
        return app(Plugins::class)->on('family_blacklist') && $this->blocks($group)->where('user_id', $user->id)->exists();
    }

    public function block(Family|Clan|Community $group, User $user, User $by): void
    {
        DB::table($group instanceof Family ? 'family_blocks' : 'group_blocks')->insertOrIgnore([
            ...($group instanceof Family ? ['family_id' => $group->id] : ['kind' => self::kind($group), 'subject_id' => $group->id, 'blocked_by' => $by->id]),
            'user_id' => $user->id, 'created_at' => now(),
        ]);
    }

    public function unblock(Family|Clan|Community $group, User $user): void
    {
        $this->blocks($group)->where('user_id', $user->id)->delete();
    }

    /** @return Collection<int, User> */
    public function blockedPeople(Family|Clan|Community $group): Collection
    {
        return User::query()->whereIn('id', $this->blocks($group)->select('user_id'))->orderBy('name')->limit(200)->get()->toBase();
    }

    private function blocks(Family|Clan|Community $group): Builder
    {
        return $group instanceof Family
            ? DB::table('family_blocks')->where('family_id', $group->id)
            : DB::table('group_blocks')->where('kind', self::kind($group))->where('subject_id', $group->id);
    }
}
