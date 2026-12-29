<?php

namespace App\Services\Friends;

use App\Models\Game;
use App\Models\PartyPost;
use App\Models\User;
use App\Models\UserBlock;
use App\Notifications\PartyInvite;
use App\Services\FriendshipService;
use App\Services\Party\PartyBoard;
use App\Services\Party\Reputation;
use Illuminate\Support\Facades\RateLimiter;

/**
 * «Покликати» зі списку друзів: один дотик — і другові приходить запрошення в паті.
 * Своє свіже паті використовуємо ще раз, щоб кілька друзів зібралися в одному.
 */
class FriendCall
{
    /** Скільки годин відкрите паті ще вважаємо «сьогоднішнім». */
    private const FRESH_HOURS = 6;

    public function __construct(private readonly FriendshipService $friendships, private readonly PartyBoard $board) {}

    public function send(User $from, User $friend): PartyPost
    {
        abort_unless($this->friendships->status($from, $friend) === FriendshipService::FRIENDS, 403, 'Покликати можна лише друга.');
        abort_if(UserBlock::either($from, $friend), 403);
        // У що грає друг; якщо не видно — у що граю я.
        $target = ($friend->hiddenFrom($from) ? null : $friend->playing()) ?? $from->playing();
        $this->limit($from);
        $party = $this->party($from, $target, 1);
        abort_if($party->hasMember($friend), 422, 'Друг уже у вашому паті.');
        abort_unless($this->invite($from, $friend, $party), 422, 'Цю людину вже запрошено.');

        return $party;
    }

    /**
     * Кілька друзів одразу — з екрана «Зібрати паті».
     *
     * @param  list<int>  $friendIds
     * @param  string|null  $title  назва гри, якої немає в каталозі
     * @return array{party: PartyPost, invited: int}
     */
    public function gather(User $from, ?Game $game, array $friendIds, ?string $title = null): array
    {
        $friends = User::query()->whereIn('id', array_intersect($friendIds, $this->friendships->friendIds($from)))
            ->whereNotIn('id', Reputation::blockedIds($from))->get();
        abort_if($friends->isEmpty(), 422, 'Оберіть друзів, яких хочете покликати.');
        $this->limit($from);
        $party = $this->party($from, match (true) {
            $game !== null => ['kind' => 'game', 'id' => $game->id, 'label' => $game->name],
            $title !== null => ['kind' => 'game', 'id' => null, 'label' => $title],
            default => $from->playing(),
        }, $friends->count());
        $invited = $friends->reject(fn (User $friend) => $party->hasMember($friend))
            ->filter(fn (User $friend) => $this->invite($from, $friend, $party))->count();

        return ['party' => $party, 'invited' => $invited];
    }

    private function limit(User $from): void
    {
        $key = 'friend-call:'.$from->id;
        abort_if(RateLimiter::tooManyAttempts($key, 30), 429, 'Забагато запрошень — спробуйте пізніше.');
        RateLimiter::hit($key, 3600);
    }

    /** Одне запрошення в те саме паті на добу: false — уже кликали. */
    private function invite(User $from, User $friend, PartyPost $party): bool
    {
        $once = 'party-invite:'.$party->id.':'.$friend->id;
        if (RateLimiter::tooManyAttempts($once, 1)) {
            return false;
        }
        RateLimiter::hit($once, 86400);
        $friend->notify(new PartyInvite($from, $party));

        return true;
    }

    /** @param array<string, mixed>|null $target */
    private function party(User $from, ?array $target, int $people): PartyPost
    {
        $column = match (true) {
            $target === null || $target['id'] === null => null,
            $target['kind'] === 'server' => 'gta_server_id',
            default => 'game_id',
        };
        $mine = PartyPost::query()->open()->with('members')->where('user_id', $from->id)
            ->where('created_at', '>=', now()->subHours(self::FRESH_HOURS))->latest('id')->get()
            ->filter(fn (PartyPost $p) => $p->members->count() + $people < $p->slots
                && ($p->starts_at === null || $p->starts_at->lte(now()->addHours(self::FRESH_HOURS)))
                && match (true) {
                    $target === null => true,
                    // Гри немає в каталозі — її видно лише в назві.
                    $column === null => $p->title === 'Граємо зараз: '.$target['label'],
                    default => $p->getAttribute($column) === (int) $target['id'],
                })
            ->first();

        return $mine ?? $this->board->create($from, [
            'title' => $target === null ? 'Граємо разом' : 'Граємо зараз: '.$target['label'],
            'slots' => min(20, max(5, $people + 1)),
            'mic_required' => false,
            ...($column === null ? [] : [$column => (int) $target['id']]),
        ]);
    }
}
