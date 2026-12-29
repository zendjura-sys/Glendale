<?php

namespace App\Services\Presence;

use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Party\Reputation;
use Illuminate\Support\Facades\DB;

/**
 * «Ігри на телефоні». Список програм живе лише в застосунку; сюди потрапляють тільки обрані ігри й тільки тоді,
 * коли людина ввімкнула «Показувати друзям». Друг бачить лише ті ігри, які є і в нього.
 */
class PhoneGames
{
    public const PLUGIN = 'phone_games';

    public const MAX = 200;

    private const SHARED = 'phone_games_shared';

    private const FACES = 5;

    public function __construct(private readonly FriendshipService $friendships, private readonly PlayingStatus $status) {}

    /**
     * Що потрібно застосунку, щоб самому впізнати ігри: пакети каталогу й хто з друзів має ту саму гру.
     *
     * @return array{known: list<string>, shared: bool, friends: array<string, list<array<string, mixed>>>}
     */
    public function forUser(User $user): array
    {
        return ['known' => $this->status->knownPackages(), 'shared' => $user->pref(self::SHARED, false) === true, 'friends' => $this->friends($user)];
    }

    /**
     * «Показувати друзям»: повний список обраних ігор замість попереднього.
     *
     * @param  list<string>  $packages
     */
    public function share(User $user, array $packages): void
    {
        DB::transaction(function () use ($user, $packages) {
            DB::table('phone_games')->where('user_id', $user->id)->delete();
            DB::table('phone_games')->insert(array_map(fn (string $p) => ['user_id' => $user->id, 'package' => $p], array_values(array_unique($packages))));
        });
        $user->mergePref([self::SHARED => true]);
    }

    public function forget(User $user): void
    {
        DB::table('phone_games')->where('user_id', $user->id)->delete();
        $user->mergePref([self::SHARED => false]);
    }

    /** @return list<string> */
    public function packages(User $user): array
    {
        return array_values(DB::table('phone_games')->where('user_id', $user->id)->orderBy('package')->pluck('package')->map(fn ($p) => (string) $p)->all());
    }

    /**
     * Лише ігри, якими поділився й сам глядач: чужий список цілком не віддаємо.
     *
     * @return array<string, list<array<string, mixed>>>
     */
    private function friends(User $user): array
    {
        $mine = $this->packages($user);
        $ids = array_diff($this->friendships->friendIds($user), Reputation::blockedIds($user));
        if ($mine === [] || $ids === []) {
            return [];
        }
        $rows = DB::table('phone_games')->whereIn('package', $mine)->whereIn('user_id', $ids)->orderBy('id')->get(['user_id', 'package']);
        $people = User::query()->whereIn('id', $rows->pluck('user_id')->unique())->whereNull('banned_at')->whereNull('frozen_at')->get()->keyBy('id');
        $out = [];
        foreach ($rows as $row) {
            $friend = $people->get($row->user_id);
            if ($friend !== null && count($out[$row->package] ?? []) < self::FACES) {
                $out[(string) $row->package][] = $friend->toCard();
            }
        }

        return $out;
    }
}
