<?php

namespace App\Services\Friends;

use App\Models\Follow;
use App\Models\Friendship;
use App\Models\Game;
use App\Models\GameBacklog;
use App\Models\GtaServer;
use App\Models\TeammateProfile;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Party\Reputation;
use App\Services\Party\Teammates;
use App\Support\TeenMode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * «Можливо, ви знайомі»: друзі друзів і люди, з якими збігаються ігри чи сервер, мова й час гри.
 * Без спільного — нікого: випадкових людей не показуємо, краще порожньо.
 */
class FriendMatches
{
    /** Кого давно не було — не радимо: заявка лишилася б без відповіді. */
    private const AWAY_DAYS = 30;

    private const POOL = 300;

    public function __construct(private readonly FriendshipService $friendships) {}

    /**
     * @return list<array{user: User, mutual: int, reasons: list<array<string, mixed>>}>
     */
    public function for(User $viewer, int $limit): array
    {
        $friendIds = $this->friendships->friendIds($viewer);
        $excluded = array_values(array_map('intval', [
            $viewer->id, ...$friendIds, ...Reputation::blockedIds($viewer),
            ...Friendship::query()->where('requester_id', $viewer->id)->pluck('addressee_id')->all(),
            ...Friendship::query()->where('addressee_id', $viewer->id)->pluck('requester_id')->all(),
        ]));
        $mutual = array_diff_key($this->mutual($friendIds), array_flip($excluded));
        arsort($mutual);
        $mine = $this->tastes([$viewer->id])[$viewer->id];

        $people = TeenMode::hideFrom(User::query(), $viewer)
            ->whereIn('id', array_unique([...array_slice(array_keys($mutual), 0, self::POOL), ...$this->sharing($mine, $excluded)]))
            ->whereNotIn('id', $excluded)->whereNull('banned_at')->whereNull('frozen_at')
            ->where('last_seen_at', '>=', now()->subDays(self::AWAY_DAYS))
            ->limit(self::POOL)->get();
        $tastes = $this->tastes(array_values($people->map(fn (User $u) => $u->id)->all()));
        $teen = TeenMode::on($viewer);

        $rows = [];
        foreach ($people as $user) {
            // Підліткові не радимо незнайомих дорослих, а дорослому — підлітків (hideFrom вище).
            $common = $mutual[$user->id] ?? 0;
            if ($common === 0 && $teen && ! TeenMode::on($user)) {
                continue;
            }
            [$score, $reasons, $subjects] = $this->compare($mine, $tastes[$user->id], $common > 0 || ! $user->is_private);
            if ($common === 0 && $subjects === []) {
                continue;
            }
            $rows[] = ['user' => $user, 'mutual' => $common, 'score' => min(60, $common * 12) + $score, 'reasons' => $reasons, 'subjects' => $subjects];
        }
        usort($rows, fn (array $a, array $b) => [$b['score'], $b['user']->last_seen_at] <=> [$a['score'], $a['user']->last_seen_at]);
        $rows = array_slice($rows, 0, $limit);
        $names = $this->names(array_merge(...array_column($rows, 'subjects'), ...[[]]));

        return array_map(fn (array $r) => ['user' => $r['user'], 'mutual' => $r['mutual'], 'reasons' => [
            ...array_map(fn (string $name) => ['type' => 'game', 'name' => $name], array_slice(array_values(array_filter(array_map(fn (string $s) => $names[$s] ?? null, $r['subjects']))), 0, 2)),
            ...$r['reasons'],
        ]], $rows);
    }

    /**
     * Скільки спільних друзів у кожного друга друзів.
     *
     * @param  list<int>  $friendIds
     * @return array<int, int>
     */
    private function mutual(array $friendIds): array
    {
        $scores = [];
        if ($friendIds !== []) {
            $mine = array_flip($friendIds);
            Friendship::query()->where('status', Friendship::ACCEPTED)
                ->where(fn (Builder $q) => $q->whereIn('requester_id', $friendIds)->orWhereIn('addressee_id', $friendIds))
                ->get(['requester_id', 'addressee_id'])
                ->each(function (Friendship $f) use (&$scores, $mine) {
                    foreach ([$f->requester_id, $f->addressee_id] as $id) {
                        if (! isset($mine[$id])) {
                            $scores[$id] = ($scores[$id] ?? 0) + 1;
                        }
                    }
                });
        }

        return $scores;
    }

    /**
     * Люди, що грають у те саме (підписки, полиця ігор, анкети тімейтів).
     *
     * @param  array{subjects: list<string>, languages: list<string>, times: list<string>}  $mine
     * @param  list<int>  $excluded
     * @return list<int>
     */
    private function sharing(array $mine, array $excluded): array
    {
        $ids = ['game' => [], 'server' => []];
        foreach ($mine['subjects'] as $subject) {
            [$kind, $id] = explode(':', $subject);
            $ids[$kind][] = (int) $id;
        }
        if ($ids['game'] === [] && $ids['server'] === []) {
            return [];
        }
        $found = Follow::query()
            ->where(fn (Builder $q) => $q->where(fn (Builder $g) => $g->where('kind', Follow::GAME)->whereIn('subject_id', $ids['game']))
                ->orWhere(fn (Builder $s) => $s->where('kind', Follow::SERVER)->whereIn('subject_id', $ids['server'])))
            ->whereNotIn('user_id', $excluded)
            ->groupBy('user_id')->orderByRaw('count(*) desc')->orderByRaw('max(id) desc')->limit(self::POOL)->pluck('user_id')->all();
        if ($ids['game'] !== []) {
            $found = [...$found, ...GameBacklog::query()->whereIn('game_id', $ids['game'])->whereNotIn('user_id', $excluded)
                ->groupBy('user_id')->orderByRaw('count(*) desc')->orderByRaw('max(updated_at) desc')->limit(self::POOL)->pluck('user_id')->all()];
            $found = [...$found, ...TeammateProfile::query()->where('visible', true)->whereNotIn('user_id', $excluded)
                ->where(function (Builder $q) use ($ids) {
                    foreach (array_slice($ids['game'], 0, 12) as $game) {
                        $q->orWhereJsonContains('games', $game);
                    }
                })->latest('updated_at')->limit(self::POOL)->pluck('user_id')->all()];
        }

        return array_values(array_unique(array_map('intval', $found)));
    }

    /**
     * Ігри й сервери, мови й час гри кожної людини.
     *
     * @param  list<int>  $userIds
     * @return array<int, array{subjects: list<string>, languages: list<string>, times: list<string>}>
     */
    private function tastes(array $userIds): array
    {
        $subjects = $languages = $times = array_fill_keys($userIds, []);
        foreach (Follow::query()->whereIn('user_id', $userIds)->whereIn('kind', [Follow::GAME, Follow::SERVER])->get() as $row) {
            $subjects[$row->user_id][] = ($row->kind === Follow::GAME ? 'game:' : 'server:').$row->subject_id;
        }
        foreach (GameBacklog::query()->whereIn('user_id', $userIds)->get() as $row) {
            $subjects[$row->user_id][] = 'game:'.$row->game_id;
        }
        foreach (TeammateProfile::query()->whereIn('user_id', $userIds)->where('visible', true)->get() as $row) {
            foreach ($row->games ?? [] as $game) {
                $subjects[$row->user_id][] = 'game:'.$game;
            }
            $languages[$row->user_id] = array_values($row->languages ?? []);
            $times[$row->user_id] = array_values($row->times ?? []);
        }
        // Анкети немає — час беремо з того, коли людина справді грає, а мову — з мови сайту.
        foreach (DB::table('play_hours')->whereIn('user_id', $userIds)->get()->groupBy('user_id') as $userId => $rows) {
            if ($times[$userId] === []) {
                $times[$userId] = Teammates::times(array_values($rows->map(fn (object $r) => [(int) $r->weekday, (int) $r->hour])->all()));
            }
        }
        foreach (User::query()->whereIn('id', $userIds)->whereNotNull('locale')->pluck('locale', 'id') as $userId => $locale) {
            if ($languages[$userId] === []) {
                $languages[$userId] = [(string) $locale];
            }
        }
        $out = [];
        foreach ($userIds as $id) {
            $out[$id] = ['subjects' => array_values(array_unique($subjects[$id])), 'languages' => $languages[$id], 'times' => $times[$id]];
        }

        return $out;
    }

    /**
     * @param  array{subjects: list<string>, languages: list<string>, times: list<string>}  $mine
     * @param  array{subjects: list<string>, languages: list<string>, times: list<string>}  $other
     * @return array{0: int, 1: list<array<string, mixed>>, 2: list<string>}
     */
    private function compare(array $mine, array $other, bool $open): array
    {
        $subjects = $open ? array_values(array_intersect($mine['subjects'], $other['subjects'])) : [];
        $score = $subjects === [] ? 0 : 30 + min(20, (count($subjects) - 1) * 5);
        $reasons = [];
        if ($mine['languages'] !== [] && $other['languages'] !== []) {
            if (array_intersect($mine['languages'], $other['languages']) === []) {
                // Без спільної мови разом не пограти.
                return [$score - 25, [], []];
            }
            $score += 10;
            $reasons[] = ['type' => 'language'];
        }
        $times = $open ? array_values(array_intersect($mine['times'], $other['times'])) : [];
        if ($times !== []) {
            $score += 15;
            $reasons[] = ['type' => 'time', 'times' => $times];
        }

        return [$score, $reasons, $subjects];
    }

    /**
     * @param  list<string>  $subjects
     * @return array<string, string>
     */
    private function names(array $subjects): array
    {
        $ids = fn (string $kind) => array_map(fn (string $s) => (int) explode(':', $s)[1], array_filter($subjects, fn (string $s) => str_starts_with($s, $kind.':')));
        $out = [];
        foreach (Game::query()->whereIn('id', $ids('game'))->pluck('name', 'id') as $id => $name) {
            $out['game:'.$id] = (string) $name;
        }
        foreach (GtaServer::query()->whereIn('id', $ids('server'))->pluck('name', 'id') as $id => $name) {
            $out['server:'.$id] = (string) $name;
        }

        return $out;
    }
}
