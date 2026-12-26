<?php

namespace App\Services\Games;

use App\Models\Game;
use App\Models\GameGiftMark;
use App\Models\GameWishlist;
use App\Models\User;
use App\Services\FriendshipService;
use Illuminate\Support\Facades\DB;

/**
 * «Таємний подарунок»: друзі домовляються, хто дарує гру зі списку бажаного, а власник про це не знає.
 * Позначка живе 30 днів, поки гра в списку й люди дружать.
 */
class SecretGifts
{
    public const DAYS = 30;

    public function __construct(private readonly FriendshipService $friendships) {}

    /**
     * Позначки для друга: хто саме дарує — не кажемо.
     *
     * @param  list<int>  $wishIds
     * @return array<int, 'free'|'mine'|'taken'>
     */
    public function states(User $owner, User $viewer, array $wishIds): array
    {
        $states = array_fill_keys($wishIds, 'free');
        foreach (GameGiftMark::query()->with('user')->whereIn('game_wishlist_id', $wishIds)->get() as $mark) {
            if ($this->alive($mark, $owner)) {
                $states[$mark->game_wishlist_id] = $mark->user_id === $viewer->id ? 'mine' : 'taken';
            }
        }

        return $states;
    }

    /** @return 'free'|'mine'|'taken' */
    public function state(User $owner, User $viewer, Game $game): string
    {
        $id = $this->wish($owner, $game)->id;

        return $this->states($owner, $viewer, [$id])[$id];
    }

    /** false — хтось устиг раніше. */
    public function claim(User $owner, User $viewer, Game $game): bool
    {
        return DB::transaction(function () use ($owner, $viewer, $game): bool {
            $wish = $this->wish($owner, $game);
            $mark = GameGiftMark::query()->with('user')->where('game_wishlist_id', $wish->id)->first();
            if ($mark !== null && $this->alive($mark, $owner)) {
                return $mark->user_id === $viewer->id;
            }
            $mark?->delete();

            // Двоє натиснули разом: унікальний ключ пускає одного.
            return GameGiftMark::query()->insertOrIgnore(['game_wishlist_id' => $wish->id, 'user_id' => $viewer->id, 'created_at' => now()]) === 1;
        });
    }

    public function release(User $owner, User $viewer, Game $game): void
    {
        GameGiftMark::query()->where('game_wishlist_id', $this->wish($owner, $game)->id)->where('user_id', $viewer->id)->delete();
    }

    private function wish(User $owner, Game $game): GameWishlist
    {
        return GameWishlist::query()->where('user_id', $owner->id)->where('game_id', $game->id)->firstOrFail();
    }

    private function alive(GameGiftMark $mark, User $owner): bool
    {
        return $mark->created_at->gt(now()->subDays(self::DAYS))
            && $this->friendships->status($mark->user, $owner) === FriendshipService::FRIENDS;
    }
}
