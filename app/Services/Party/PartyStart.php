<?php

namespace App\Services\Party;

use App\Models\Game;
use App\Models\PartyPost;
use App\Models\User;
use App\Services\Friends\FriendCall;
use App\Services\Friends\FriendList;
use App\Support\Plugins\Plugins;

/**
 * «Зібрати паті» на одному екрані: гра, друзі, які зараз у мережі, й одна кнопка.
 * Обрали друзів — кличемо їх; нікого — шукаємо гравців за хвилину.
 */
class PartyStart
{
    private const FRIENDS = 24;

    public function __construct(private readonly FriendList $list, private readonly PartyBoard $board) {}

    /** @return array<string, mixed> */
    public function state(User $user): array
    {
        $zones = $this->list->zones($user);
        $here = array_slice([...$zones['playing'], ...$zones['online']], 0, self::FRIENDS);
        $friends = $this->list->order(User::query()->whereIn('id', $here), $zones)->get();

        return [
            'games' => $this->games($user),
            'friends' => array_values($friends->map(fn (User $friend) => [...$friend->toCard(), 'zone' => $this->list->zone($friend, $zones)])->all()),
            'play_now' => app(Plugins::class)->on('play_now') ? app(PlayNow::class)->state($user) : null,
            // Мої відкриті паті: куди вже можна повернутися, а не створювати ще одне.
            'mine' => array_values(PartyPost::query()->open()->with(['user', 'game', 'server', 'members.user'])
                ->where(fn ($q) => $q->where('user_id', $user->id)->orWhereHas('members', fn ($m) => $m->where('user_id', $user->id)))
                ->latest('id')->limit(3)->get()->map(fn (PartyPost $party) => $this->board->card($party, $user))->all()),
        ];
    }

    /**
     * @param  list<int>  $friendIds
     * @return array{party: PartyPost, invited: int}
     */
    public function start(User $user, ?Game $game, array $friendIds): array
    {
        return app(FriendCall::class)->gather($user, $game, $friendIds);
    }

    /**
     * Мої ігри, а тоді популярні.
     *
     * @return list<array{slug: string, name: string, cover: string|null}>
     */
    public function games(User $user): array
    {
        $mine = collect(app(ReadyBoard::class)->gameOptions($user, 10))->map(fn (array $g) => ['slug' => (string) $g['slug'], 'name' => (string) $g['name'], 'cover' => $g['cover'] ?? null]);
        $popular = Game::query()->published()->whereNotIn('slug', $mine->pluck('slug')->all())->orderByDesc('popularity')->limit(max(0, 12 - $mine->count()))->get()
            ->map(fn (Game $g) => ['slug' => $g->slug, 'name' => $g->name, 'cover' => $g->cover]);

        return array_values($mine->concat($popular)->all());
    }
}
