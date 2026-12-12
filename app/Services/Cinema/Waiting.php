<?php

namespace App\Services\Cinema;

use App\Models\GameWishlist;
use App\Models\Movie;
use App\Models\MovieAnticipation;
use App\Models\User;
use App\Notifications\WaitingReleaseNotice;
use App\Services\FriendshipService;
use App\Support\Modules\ModuleManager;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;

/**
 * «Чекаю»: фільми, серіали й сезони (movie_anticipations) разом з іграми зі списку бажаного, які ще не вийшли.
 * Відлік днів, скільки друзів теж чекають і нагадування в день виходу.
 */
class Waiting
{
    public function __construct(private readonly FriendshipService $friends, private readonly ModuleManager $modules) {}

    /**
     * @return list<array<string, mixed>>
     */
    public function list(User $user): array
    {
        $today = now('Europe/Kyiv')->startOfDay();
        $friendIds = $this->friends->friendIds($user);
        $items = [];

        if ($this->modules->enabled('cinema')) {
            $rows = MovieAnticipation::query()->with('movie')->where('user_id', $user->id)->get()->filter(fn (MovieAnticipation $a) => $a->movie !== null);
            $ids = $rows->pluck('movie_id')->all();
            $friends = $ids === [] || $friendIds === [] ? collect() : MovieAnticipation::query()->whereIn('movie_id', $ids)->whereIn('user_id', $friendIds)
                ->selectRaw('movie_id, count(*) as n')->groupBy('movie_id')->pluck('n', 'movie_id');
            $totals = $ids === [] ? collect() : MovieAnticipation::query()->whereIn('movie_id', $ids)->selectRaw('movie_id, count(*) as n')->groupBy('movie_id')->pluck('n', 'movie_id');
            foreach ($rows as $a) {
                $items[] = [
                    'kind' => 'movie', 'id' => $a->movie_id, 'title' => $a->movie->title, 'label' => $a->label,
                    'cover' => $a->movie->poster, 'href' => '/cinema/'.$a->movie->slug, 'type' => Movie::TYPES[$a->movie->type] ?? $a->movie->type,
                    ...$this->when($a->release_on, $today),
                    'friends' => (int) ($friends[$a->movie_id] ?? 0), 'total' => (int) ($totals[$a->movie_id] ?? 0),
                ];
            }
        }

        if ($this->modules->enabled('games')) {
            $wishes = GameWishlist::query()->with('game')->where('user_id', $user->id)
                ->whereHas('game', fn ($q) => $q->whereNull('released')->orWhereDate('released', '>=', $today->toDateString()))->get();
            $ids = $wishes->pluck('game_id')->all();
            $friends = $ids === [] || $friendIds === [] ? collect() : GameWishlist::query()->whereIn('game_id', $ids)->whereIn('user_id', $friendIds)
                ->selectRaw('game_id, count(*) as n')->groupBy('game_id')->pluck('n', 'game_id');
            $totals = $ids === [] ? collect() : GameWishlist::query()->whereIn('game_id', $ids)->selectRaw('game_id, count(*) as n')->groupBy('game_id')->pluck('n', 'game_id');
            foreach ($wishes as $wish) {
                $items[] = [
                    'kind' => 'game', 'id' => $wish->game_id, 'title' => $wish->game->name, 'label' => null,
                    'cover' => $wish->game->cover, 'href' => '/games/'.$wish->game->slug, 'type' => 'Гра',
                    ...$this->when($wish->game->released, $today),
                    'friends' => (int) ($friends[$wish->game_id] ?? 0), 'total' => (int) ($totals[$wish->game_id] ?? 0),
                ];
            }
        }

        // Найближчі виходи першими; без дати — у кінці.
        usort($items, fn (array $a, array $b) => [$a['days'] === null, $a['days'] ?? 0, $a['title']] <=> [$b['days'] === null, $b['days'] ?? 0, $b['title']]);

        return $items;
    }

    /**
     * Стан для сторінки тайтлу: чи чекаю, підпис, дата, скільки друзів і всього людей чекають.
     *
     * @return array{mine: bool, label: string|null, release_on: string|null, friends: int, total: int}
     */
    public function movieState(User $user, Movie $movie): array
    {
        $mine = MovieAnticipation::query()->where('user_id', $user->id)->where('movie_id', $movie->id)->first();
        $friendIds = $this->friends->friendIds($user);

        return [
            'mine' => $mine !== null,
            'label' => $mine?->label,
            'release_on' => $mine?->release_on?->toDateString(),
            'friends' => $friendIds === [] ? 0 : MovieAnticipation::query()->where('movie_id', $movie->id)->whereIn('user_id', $friendIds)->count(),
            'total' => MovieAnticipation::query()->where('movie_id', $movie->id)->count(),
        ];
    }

    public function wait(User $user, Movie $movie, ?string $label, ?string $releaseOn): MovieAnticipation
    {
        $row = MovieAnticipation::query()->firstOrNew(['user_id' => $user->id, 'movie_id' => $movie->id]);
        $date = $releaseOn !== null && $releaseOn !== '' ? Carbon::parse($releaseOn)->toDateString() : null;
        // Нова дата — нагадаємо ще раз.
        if ($row->release_on?->toDateString() !== $date) {
            $row->notified_at = null;
        }
        $row->fill(['label' => $label !== null && trim($label) !== '' ? mb_substr(trim($label), 0, 60) : null, 'release_on' => $date])->save();

        return $row;
    }

    public function stop(User $user, Movie $movie): void
    {
        MovieAnticipation::query()->where('user_id', $user->id)->where('movie_id', $movie->id)->delete();
    }

    /** Нагадування в день виходу (або впродовж двох днів після — якщо пропустили запуск). */
    public function releases(): int
    {
        $today = now('Europe/Kyiv')->startOfDay();
        $sent = 0;
        MovieAnticipation::query()->with(['user', 'movie'])->whereNull('notified_at')
            ->whereDate('release_on', '>=', $today->copy()->subDays(2)->toDateString())->whereDate('release_on', '<=', $today->toDateString())
            ->chunkById(200, function ($rows) use (&$sent) {
                foreach ($rows as $a) {
                    if ($a->movie === null) {
                        continue;
                    }
                    $friendIds = $this->friends->friendIds($a->user);
                    $friends = $friendIds === [] ? 0 : MovieAnticipation::query()->where('movie_id', $a->movie_id)->whereIn('user_id', $friendIds)->count();
                    $title = $a->movie->title.($a->label ? ' · '.$a->label : '');
                    $a->user->notify(new WaitingReleaseNotice(
                        'Сьогодні виходить '.$title.' — ви чекали',
                        '/cinema/'.$a->movie->slug,
                        $friends > 0 ? 'Друзів, які теж чекали: '.$friends.'. Можна дивитися разом.' : null,
                    ));
                    $a->forceFill(['notified_at' => now()])->save();
                    $sent++;
                }
            });
        Log::info('cinema: waiting releases', ['notified' => $sent]);

        return $sent;
    }

    /**
     * @return array{release_on: string|null, days: int|null}
     */
    private function when(?CarbonInterface $date, CarbonInterface $today): array
    {
        if ($date === null) {
            return ['release_on' => null, 'days' => null];
        }

        return ['release_on' => $date->toDateString(), 'days' => max(0, (int) $today->diffInDays($date->copy()->startOfDay(), false))];
    }
}
