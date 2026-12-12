<?php

namespace App\Services\Party;

use App\Models\FriendChallenge;
use App\Models\Game;
use App\Models\Post;
use App\Models\User;
use App\Notifications\PartyNotice;
use App\Services\FriendshipService;
use App\Services\Games\MatchStats;
use Illuminate\Database\Eloquent\Relations\Pivot;
use Illuminate\Support\Carbon;

/**
 * Виклики між друзями: «хто більше перемог у CS2 за тиждень». Перемоги — з Faceit (CS2, автоматично)
 * або відмітками учасників. Наприкінці — таблиця й переможець у стрічці.
 */
class Challenges
{
    public const DAYS = [1, 3, 7, 14];

    public function __construct(private readonly FriendshipService $friendships, private readonly MatchStats $stats) {}

    /** @param  list<int>  $friendIds */
    public function create(User $owner, string $title, ?Game $game, int $days, string $source, array $friendIds): FriendChallenge
    {
        $allowed = array_values(array_intersect($friendIds, $this->friendships->friendIds($owner)));
        abort_if($allowed === [], 422, 'Покличте хоча б одного друга.');
        abort_if($source === 'faceit' && ! $this->stats->faceitConfigured(), 422, 'Faceit зараз не підключено — оберіть ручний підрахунок.');
        $challenge = FriendChallenge::query()->create([
            'user_id' => $owner->id, 'game_id' => $game?->id, 'title' => $title, 'source' => $source, 'ends_at' => now()->addDays($days),
        ]);
        $challenge->members()->sync(array_slice(array_unique([$owner->id, ...$allowed]), 0, 12));
        foreach (User::query()->whereIn('id', $allowed)->get() as $friend) {
            $friend->notify(new PartyNotice('party_challenge', $owner->name.' кидає виклик: «'.$title.'»', '/party/hub#challenges', 'До '.$challenge->ends_at->format('d.m H:i'), $owner));
        }

        return $challenge;
    }

    /** Ручний підрахунок: +1 перемога (чи −1, якщо помилились). */
    public function bump(FriendChallenge $challenge, User $user, int $delta): void
    {
        abort_unless($challenge->members()->whereKey($user->id)->exists(), 403);
        abort_if($challenge->closed_at !== null || $challenge->ends_at->isPast(), 422, 'Виклик уже завершено.');
        abort_if($challenge->source !== 'manual', 422, 'Перемоги рахуються автоматично з Faceit.');
        $score = (int) $challenge->members()->whereKey($user->id)->first()?->pivot?->getAttribute('score');
        $challenge->members()->updateExistingPivot($user->id, ['score' => max(0, $score + ($delta > 0 ? 1 : -1))]);
    }

    /** Faceit: перемоги в CS2 з моменту старту виклику (у кого прив’язаний Steam). */
    public function sync(FriendChallenge $challenge): void
    {
        if ($challenge->source !== 'faceit' || ! $this->stats->faceitConfigured()) {
            return;
        }
        foreach ($challenge->members as $member) {
            if ($member->steam_id === null) {
                continue;
            }
            $data = $this->stats->cs2((string) $member->steam_id, 20);
            $wins = collect((array) ($data['matches'] ?? []))
                ->filter(fn ($m) => is_array($m) && ($m['win'] ?? false) && isset($m['at'])
                    && Carbon::parse((string) $m['at'])->between($challenge->created_at, $challenge->ends_at))
                ->count();
            $challenge->members()->updateExistingPivot($member->id, ['score' => $wins]);
        }
    }

    /** Очки учасника з pivot `friend_challenge_members`. */
    private function score(User $u): int
    {
        $pivot = $u->relationLoaded('pivot') ? $u->getRelation('pivot') : null;

        return $pivot instanceof Pivot ? (int) $pivot->getAttribute('score') : 0;
    }

    /** Завершити прострочені: переможець — у стрічку автора виклику. */
    public function closeDue(): int
    {
        $n = 0;
        FriendChallenge::query()->whereNull('closed_at')->where('ends_at', '<=', now())->with('members', 'game')->each(function (FriendChallenge $c) use (&$n) {
            $this->sync($c);
            $c->load('members');
            $top = $c->members->sortByDesc(fn (User $u) => $this->score($u))->values();
            $best = $top->isEmpty() ? 0 : $this->score($top->first());
            $winner = $best > 0 && $top->filter(fn (User $u) => $this->score($u) === $best)->count() === 1 ? $top->first() : null;
            $lines = ['🏆 Виклик «'.$c->title.'» завершено'.($c->game ? ' · '.$c->game->name : '')];
            $lines[] = $winner ? 'Переможець — '.$winner->name.' ('.$best.')' : 'Нічия — переможця немає.';
            foreach ($top->take(5) as $i => $u) {
                $lines[] = ($i + 1).'. '.$u->name.' — '.$this->score($u);
            }
            $post = Post::query()->create([
                'author_id' => $c->user_id, 'wall_type' => (new User)->getMorphClass(), 'wall_id' => $c->user_id,
                'body' => implode("\n", $lines), 'visibility' => Post::VISIBILITY_FRIENDS, 'comments_enabled' => true,
            ]);
            $c->update(['closed_at' => now(), 'winner_id' => $winner?->id, 'post_id' => $post->id]);
            foreach ($c->members as $m) {
                $m->notify(new PartyNotice('party_challenge', 'Виклик «'.$c->title.'» завершено'.($winner ? ' — переміг '.$winner->name : ''), '/posts/'.$post->id));
            }
            $n++;
        });

        return $n;
    }

    /** @return list<array<string, mixed>> */
    public function forUser(User $user): array
    {
        return array_values(FriendChallenge::query()->with(['members', 'game', 'winner'])
            ->whereHas('members', fn ($q) => $q->whereKey($user->id))
            ->where(fn ($q) => $q->whereNull('closed_at')->orWhere('closed_at', '>', now()->subDays(7)))
            ->latest('id')->limit(10)->get()->map(fn (FriendChallenge $c) => $this->card($c, $user))->all());
    }

    /** @return array<string, mixed> */
    public function card(FriendChallenge $c, User $viewer): array
    {
        $table = $c->members->sortByDesc(fn (User $u) => $this->score($u))->values();

        return [
            'id' => $c->id,
            'title' => $c->title,
            'game' => $c->game?->name,
            'source' => $c->source,
            'ends_at' => $c->ends_at->toIso8601String(),
            'closed' => $c->closed_at !== null,
            'winner' => $c->winner?->toCard(),
            'post_id' => $c->post_id,
            'mine' => $c->user_id === $viewer->id,
            'table' => array_values($table->map(fn (User $u) => [...$u->toCard(), 'score' => $this->score($u), 'me' => $u->id === $viewer->id])->all()),
        ];
    }
}
