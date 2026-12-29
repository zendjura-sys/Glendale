<?php

namespace App\Services\Friends;

use App\Models\User;
use App\Services\FriendshipService;
use Illuminate\Database\Eloquent\Builder;

/**
 * Порядок у списку друзів: спершу ті, хто зараз грає, далі — хто в мережі, решта — за останнім візитом.
 * «Невидимі» стоять серед тих, кого немає в мережі, і не рахуються: інакше порядок видав би їх.
 */
class FriendList
{
    public const PLAYING = 'playing';

    public const ONLINE = 'online';

    public const OFFLINE = 'offline';

    public function __construct(private readonly FriendshipService $friendships) {}

    /**
     * @return array{playing: list<int>, online: list<int>, hidden: list<int>}
     */
    public function zones(User $viewer): array
    {
        $zones = ['playing' => [], 'online' => [], 'hidden' => []];
        $this->friendships->friendsQuery($viewer)
            ->where(fn (Builder $q) => $q->where('last_seen_at', '>=', now()->subMinutes(5))->orWhere('playing_until', '>', now())->orWhere('preferences->presence', 'invisible'))
            ->get(['id', 'last_seen_at', 'preferences', 'playing_kind', 'playing_label', 'playing_until'])
            ->each(function (User $friend) use (&$zones, $viewer) {
                $zone = match (true) {
                    $friend->hiddenFrom($viewer) => 'hidden',
                    $friend->playing() !== null => self::PLAYING,
                    $friend->last_seen_at?->gte(now()->subMinutes(5)) === true => self::ONLINE,
                    default => null,
                };
                if ($zone !== null) {
                    $zones[$zone][] = $friend->id;
                }
            });

        return $zones;
    }

    /**
     * Друзі, яких людина зараз бачить у мережі чи в грі.
     *
     * @return list<int>
     */
    public function here(User $viewer): array
    {
        $zones = $this->zones($viewer);

        return [...$zones['playing'], ...$zones['online']];
    }

    /**
     * @param  Builder<User>  $query
     * @param  array{playing: list<int>, online: list<int>, hidden: list<int>}  $zones
     * @return Builder<User>
     */
    public function order(Builder $query, array $zones): Builder
    {
        foreach (['playing' => 'desc', 'online' => 'desc', 'hidden' => 'asc'] as $zone => $direction) {
            if ($zones[$zone] !== []) {
                $marks = implode(',', array_fill(0, count($zones[$zone]), '?'));
                $sql = 'case when users.id in ('.$marks.') then 1 else 0 end';
                $query->orderByRaw($direction === 'desc' ? $sql.' desc' : $sql.' asc', $zones[$zone]);
            }
        }

        return $query->orderByDesc('last_seen_at')->orderBy('id');
    }

    /**
     * @param  array{playing: list<int>, online: list<int>, hidden: list<int>}  $zones
     * @return 'playing'|'online'|'offline'
     */
    public function zone(User $friend, array $zones): string
    {
        return match (true) {
            in_array($friend->id, $zones['playing'], true) => self::PLAYING,
            in_array($friend->id, $zones['online'], true) => self::ONLINE,
            default => self::OFFLINE,
        };
    }
}
