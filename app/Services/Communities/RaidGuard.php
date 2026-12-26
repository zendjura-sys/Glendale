<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityLog;
use App\Models\CommunityMember;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\CommunityService;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;

/**
 * Наліт — коли за кілька хвилин у спільноту масово заходять чужі. Режим захисту вмикається сам
 * (або вручну) на годину: вступ — лише за заявкою, новачки не пишуть, а керівник може прибрати
 * всіх, хто зайшов під час нальоту, одним натиском.
 */
class RaidGuard
{
    public const WINDOW_MINUTES = 10;

    public const HOURS = 1;

    public function __construct(private readonly CommunityChannels $channels) {}

    public function active(Community $community): bool
    {
        return $community->raid_until !== null && $community->raid_until->isFuture();
    }

    /** Скільки вступів за 10 хвилин — уже наліт: від 20 у малій спільноті до 100 у великій. */
    public static function threshold(int $members): int
    {
        return max(20, min(100, (int) ceil($members * 0.05)));
    }

    /** Після кожного вступу. Спільноти, куди сайт додає кожного новачка сам, не рахуємо. */
    public function joined(Community $community): void
    {
        if ($community->auto_join || $this->active($community) || Cache::has($this->pauseKey($community))) {
            return;
        }
        $recent = $community->memberships()->where('created_at', '>=', now()->subMinutes(self::WINDOW_MINUTES))->count();
        if ($recent < self::threshold($community->members_count) || ! Cache::add('raid:start:'.$community->id, true, 60)) {
            return;
        }
        $this->start($community, null);
        Notification::send($this->admins($community), new AccountNotice(
            'community_raid', null, "«{$community->name}»: схоже на наліт",
            "За 10 хвилин вступило {$recent} людей. На годину вступ — лише за заявкою, а новачки не пишуть.",
            route('communities.members', $community, absolute: false),
        ));
    }

    /** Увімкнути захист; $actor = null — спрацював сам. */
    public function start(Community $community, ?User $actor): void
    {
        $community->forceFill([
            'raid_since' => $this->active($community) ? $community->raid_since : now()->subMinutes(self::WINDOW_MINUTES),
            'raid_until' => now()->addHours(self::HOURS),
        ])->save();
        CommunityLog::record($community, $actor, 'raid.on', null, $actor === null ? 'автоматично' : null);
    }

    /** Вимкнути. Добу сам не вмикається: керівник сказав, що це не наліт. */
    public function stop(Community $community, User $actor): void
    {
        $community->forceFill(['raid_since' => null, 'raid_until' => null])->save();
        Cache::put($this->pauseKey($community), true, now()->addDay());
        CommunityLog::record($community, $actor, 'raid.off');
    }

    /** Чи мовчить ця людина під час нальоту (зайшла вже з ним). */
    public function silences(Community $community, ?CommunityMember $member): bool
    {
        return $this->active($community) && $member !== null && $member->role === CommunityMember::ROLE_MEMBER
            && $community->raid_since !== null && $member->created_at !== null && $member->created_at->gte($community->raid_since);
    }

    /** Прибрати всіх, хто зайшов чи подав заявку під час нальоту. Керівників не чіпаємо. */
    public function removeNewcomers(Community $community, User $actor): int
    {
        if (! $this->active($community)) {
            return 0;
        }
        $removed = 0;
        $this->newcomers($community)->with('user')->get()->each(function (CommunityMember $member) use ($community, &$removed): void {
            $member->delete();
            $this->channels->forget($community, $member->user);
            $removed++;
        });
        app(CommunityService::class)->recount($community);
        CommunityLog::record($community, $actor, 'raid.clean', null, (string) $removed);

        return $removed;
    }

    /** @return array{active: bool, until: string|null, newcomers: int} */
    public function state(Community $community): array
    {
        $active = $this->active($community);

        return [
            'active' => $active,
            'until' => $active ? $community->raid_until?->toIso8601String() : null,
            'newcomers' => $active ? $this->newcomers($community)->count() : 0,
        ];
    }

    /** @return HasMany<CommunityMember, Community> */
    private function newcomers(Community $community): HasMany
    {
        return $community->memberships()->where('role', CommunityMember::ROLE_MEMBER)->where('created_at', '>=', $community->raid_since);
    }

    /** @return Collection<int, User> */
    private function admins(Community $community): Collection
    {
        return User::query()->whereIn('id', $community->activeMembers()->whereIn('role', [CommunityMember::ROLE_OWNER, CommunityMember::ROLE_ADMIN])->pluck('user_id'))->get();
    }

    private function pauseKey(Community $community): string
    {
        return 'raid:pause:'.$community->id;
    }
}
