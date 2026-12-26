<?php

namespace App\Services\Profile;

use App\Models\Comment;
use App\Models\PlayerCard;
use App\Models\PlayerCardTrade;
use App\Models\Post;
use App\Models\User;
use App\Services\FriendshipService;
use App\Support\ProfileSkins;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Колекційні картки гравців: сезонні набори карток друзів і топ-гравців. Нові картки — лише
 * за активність (записи й коментарі за день), купити їх не можна. Альбом за сезонами й обмін.
 */
class PlayerCards
{
    /** Дій за день на одну картку й межа карток на день. */
    public const ACTIONS_PER_CARD = 2;

    public const DAILY_MAX = 3;

    /** Ранг картки: шанс у відсотках (сума 100). */
    public const RARITY = ['common' => 70, 'rare' => 22, 'epic' => 7, 'legend' => 1];

    public function __construct(private readonly FriendshipService $friendships) {}

    public function season(): string
    {
        return now()->format('Y-m');
    }

    /** Дії сьогодні (записи + коментарі). */
    public function actionsToday(User $user): int
    {
        $from = now()->startOfDay();

        return Post::query()->where('author_id', $user->id)->where('created_at', '>=', $from)->count()
            + Comment::query()->where('user_id', $user->id)->where('created_at', '>=', $from)->count();
    }

    /** @return array{earned: int, taken: int, available: int, next_in: int} */
    public function quota(User $user): array
    {
        $actions = $this->actionsToday($user);
        $earned = min(self::DAILY_MAX, intdiv($actions, self::ACTIONS_PER_CARD));
        $log = (array) $user->pref('player_cards_day', []);
        $taken = ($log['day'] ?? null) === now()->toDateString() ? (int) ($log['n'] ?? 0) : 0;

        return ['earned' => $earned, 'taken' => $taken, 'available' => max(0, $earned - $taken),
            'next_in' => $earned >= self::DAILY_MAX ? 0 : self::ACTIONS_PER_CARD - $actions % self::ACTIONS_PER_CARD];
    }

    /**
     * Хто може випасти: друзі й топ-гравці за рівнем, без приватних і заблокованих.
     *
     * @return list<int>
     */
    public function pool(User $user): array
    {
        $friends = $this->friendships->friendIds($user);
        $top = User::query()->where('is_private', false)->whereNull('banned_at')->whereNull('frozen_at')
            ->orderByDesc('last_seen_at')->limit(200)->get()
            ->sortByDesc(fn (User $u) => ProfileSkins::level($u))->take(30)->pluck('id')->all();

        return array_values(array_unique(array_map('intval', array_diff([...$friends, ...$top], [$user->id]))));
    }

    public function pull(User $user): PlayerCard
    {
        if ($this->quota($user)['available'] < 1) {
            throw ValidationException::withMessages(['card' => 'Нова картка — за активність: напишіть запис чи коментар.']);
        }
        $pool = $this->pool($user);
        if ($pool === []) {
            throw ValidationException::withMessages(['card' => 'Поки нема гравців для карток — додайте друзів.']);
        }
        $subject = $pool[array_rand($pool)];
        $rarity = $this->roll();
        $card = DB::transaction(function () use ($user, $subject, $rarity) {
            $card = PlayerCard::query()->firstOrNew(['owner_id' => $user->id, 'subject_id' => $subject, 'season' => $this->season()]);
            if ($card->exists) {
                $card->count++;
                // Повтор картки підвищує ранг до кращого з двох.
                if (array_search($rarity, array_keys(self::RARITY), true) > array_search($card->rarity, array_keys(self::RARITY), true)) {
                    $card->rarity = $rarity;
                }
            } else {
                $card->rarity = $rarity;
                $card->count = 1;
            }
            $card->save();

            return $card;
        });
        $log = (array) $user->pref('player_cards_day', []);
        $today = now()->toDateString();
        $user->mergePref(['player_cards_day' => ['day' => $today, 'n' => (($log['day'] ?? null) === $today ? (int) ($log['n'] ?? 0) : 0) + 1]]);

        return $card->load('subject');
    }

    private function roll(): string
    {
        $n = random_int(1, 100);
        foreach (self::RARITY as $rarity => $chance) {
            $n -= $chance;
            if ($n <= 0) {
                return $rarity;
            }
        }

        return 'common';
    }

    /** @return array<string, mixed> */
    public function album(User $user): array
    {
        $cards = PlayerCard::query()->where('owner_id', $user->id)->with('subject')->latest('updated_at')->get();
        $seasons = $cards->groupBy('season')->sortKeysDesc()->map(fn ($group, $season) => [
            'season' => (string) $season,
            'cards' => $group->filter(fn (PlayerCard $c) => $c->subject !== null)->map(fn (PlayerCard $c) => self::present($c))->values()->all(),
        ])->values()->all();

        return ['season' => $this->season(), 'quota' => $this->quota($user), 'seasons' => $seasons,
            'total' => $cards->count(), 'trades' => $this->incoming($user)];
    }

    /** @return array<string, mixed> */
    public static function present(PlayerCard $card): array
    {
        return ['id' => $card->id, 'season' => $card->season, 'rarity' => $card->rarity, 'count' => $card->count,
            'player' => $card->subject->toCard(), 'level' => ProfileSkins::level($card->subject)];
    }

    public function propose(User $from, int $giveId, int $wantId): PlayerCardTrade
    {
        $give = PlayerCard::query()->where('owner_id', $from->id)->findOrFail($giveId);
        $want = PlayerCard::query()->findOrFail($wantId);
        if ($want->owner_id === $from->id) {
            throw ValidationException::withMessages(['want' => 'Це вже ваша картка.']);
        }

        return PlayerCardTrade::query()->create(['from_id' => $from->id, 'to_id' => $want->owner_id, 'give_card_id' => $give->id, 'want_card_id' => $want->id, 'status' => 'pending']);
    }

    public function settle(PlayerCardTrade $trade, User $to, bool $accept): void
    {
        abort_unless($trade->to_id === $to->id && $trade->status === 'pending', 403);
        if (! $accept) {
            $trade->update(['status' => 'declined']);

            return;
        }
        DB::transaction(function () use ($trade) {
            $this->move($trade->give, $trade->to_id);
            $this->move($trade->want, $trade->from_id);
            $trade->update(['status' => 'done']);
        });
    }

    /** Одна копія картки переходить до іншого власника (без зміни сезону й рангу). */
    private function move(PlayerCard $card, int $to): void
    {
        $target = PlayerCard::query()->firstOrNew(['owner_id' => $to, 'subject_id' => $card->subject_id, 'season' => $card->season]);
        $target->rarity = $target->exists && array_search($target->rarity, array_keys(self::RARITY), true) > array_search($card->rarity, array_keys(self::RARITY), true) ? $target->rarity : $card->rarity;
        $target->count = ($target->exists ? $target->count : 0) + 1;
        $target->save();
        if ($card->count > 1) {
            $card->decrement('count');
        } else {
            $card->delete();
        }
    }

    /** @return list<array<string, mixed>> */
    public function incoming(User $user): array
    {
        return array_values(PlayerCardTrade::query()->where('to_id', $user->id)->where('status', 'pending')->with(['give.subject', 'want.subject', 'from'])->latest('id')->limit(20)->get()
            ->filter(fn (PlayerCardTrade $t) => $t->give?->subject !== null && $t->want?->subject !== null)
            ->map(fn (PlayerCardTrade $t) => ['id' => $t->id, 'from' => $t->from->toCard(), 'give' => self::present($t->give), 'want' => self::present($t->want)])->all());
    }
}
