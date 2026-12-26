<?php

namespace App\Services\Party;

use App\Models\Game;
use App\Models\PartyMember;
use App\Models\PartyPost;
use App\Models\PlayNowEntry;
use App\Models\User;
use App\Notifications\PartyNotice;
use App\Services\FriendshipService;
use App\Support\TeenMode;
use Illuminate\Support\Facades\DB;

/**
 * «Хочу грати зараз»: одна кнопка — за хвилину підбираємо 1–4 людей онлайн у ту саму гру,
 * створюємо паті й одразу голосову кімнату. Спершу друзі й люди з доброю репутацією тімейта.
 */
class PlayNow
{
    /** Скільки хвилин людина чекає в черзі. */
    public const MINUTES = 3;

    public const SIZES = [1, 2, 3, 4];

    public function __construct(
        private readonly PartyBoard $board,
        private readonly Reputation $reputation,
        private readonly FriendshipService $friendships,
    ) {}

    /** @return array<string, mixed> */
    public function start(User $user, Game $game, int $size): array
    {
        PlayNowEntry::query()->updateOrCreate(['user_id' => $user->id], [
            'game_id' => $game->id, 'size' => $size, 'party_post_id' => null, 'expires_at' => now()->addMinutes(self::MINUTES),
        ]);
        $this->match($user);

        return $this->state($user);
    }

    public function stop(User $user): void
    {
        PlayNowEntry::query()->where('user_id', $user->id)->delete();
    }

    /**
     * Шукаємо людей у черзі на ту саму гру. Достатньо одного — паті з голосовою кімнатою збирається одразу,
     * решта місць добирається, поки паті відкрита.
     */
    public function match(User $user): ?PartyPost
    {
        $mine = PlayNowEntry::query()->where('user_id', $user->id)->first();
        if ($mine === null || $mine->party_post_id !== null || $mine->expires_at->isPast()) {
            return null;
        }

        return DB::transaction(function () use ($user, $mine) {
            $blocked = Reputation::blockedIds($user);
            $others = PlayNowEntry::query()->with('user')->lockForUpdate()
                ->where('game_id', $mine->game_id)->where('user_id', '!=', $user->id)
                ->whereNotIn('user_id', $blocked)
                ->whereNull('party_post_id')->where('expires_at', '>', now())
                ->oldest()->limit(40)->get()
                // Підлітка й незнайомого дорослого разом не зводимо, як і в підборі тімейтів.
                ->reject(fn (PlayNowEntry $e) => $e->user->banned_at !== null || TeenMode::shields($e->user, $user) || TeenMode::shields($user, $e->user));
            if ($others->isEmpty()) {
                return null;
            }
            $friends = array_flip($this->friendships->friendIds($user));
            $scores = $this->reputation->scores(array_values(array_map('intval', $others->pluck('user_id')->all())));
            $picked = $others->sortByDesc(fn (PlayNowEntry $e) => (isset($friends[$e->user_id]) ? 100 : 0) + ($scores[$e->user_id] ?? 0))
                ->take(max(1, $mine->size))->values();
            // Хост — той, хто чекав найдовше.
            $all = $picked->push($mine)->sortBy('created_at')->values();
            $host = $all->first()->user_id === $user->id ? $user : $all->first()->user;
            $game = Game::query()->findOrFail($mine->game_id);
            $party = PartyPost::query()->create([
                'user_id' => $host->id,
                'game_id' => $game->id,
                'title' => 'Грати зараз: '.$game->name,
                'slots' => min(5, max($all->count(), $mine->size + 1)),
                'starts_at' => now(),
                'expires_at' => now()->addHours(PartyBoard::HOURS),
            ]);
            foreach ($all as $entry) {
                if ($entry->user_id !== $host->id) {
                    PartyMember::query()->create(['party_post_id' => $party->id, 'user_id' => $entry->user_id]);
                }
                $entry->update(['party_post_id' => $party->id]);
            }
            $room = $this->board->voiceRoom($party)['id'];
            foreach ($all as $entry) {
                if ($entry->user_id !== $user->id) {
                    $entry->user->notify(new PartyNotice('party_quick', 'Знайшли тімейтів у '.$game->name.' — заходьте в голосову', '/party/'.$party->id.'?voice='.$room, 'Паті зібрана за кнопкою «Хочу грати зараз».', $user));
                }
            }

            return $party;
        });
    }

    /** @return array<string, mixed> */
    public function state(User $user): array
    {
        $mine = PlayNowEntry::query()->with('game')->where('user_id', $user->id)->first();
        if ($mine !== null && $mine->party_post_id === null && $mine->expires_at->isPast()) {
            $mine->delete();
            $mine = null;
        }
        if ($mine !== null && $mine->party_post_id === null) {
            $this->match($user);
            $mine->refresh();
        }
        $party = $mine?->party_post_id !== null ? PartyPost::query()->find($mine->party_post_id) : null;

        return [
            'searching' => $mine !== null && $party === null,
            'game' => $mine?->game ? ['slug' => $mine->game->slug, 'name' => $mine->game->name, 'cover' => $mine->game->cover] : null,
            'size' => $mine?->size,
            'expires_at' => $mine?->expires_at->toIso8601String(),
            'waiting' => $mine ? PlayNowEntry::query()->where('game_id', $mine->game_id)->whereNull('party_post_id')->where('expires_at', '>', now())->count() : 0,
            'party' => $party ? ['id' => $party->id, 'href' => '/party/'.$party->id, 'title' => $party->title, 'voice_room' => $this->board->voiceRoom($party)] : null,
            'sizes' => self::SIZES,
        ];
    }

    /** Прибирання прострочених записів. */
    public function purge(): int
    {
        return PlayNowEntry::query()->where('expires_at', '<', now()->subHour())->delete();
    }
}
