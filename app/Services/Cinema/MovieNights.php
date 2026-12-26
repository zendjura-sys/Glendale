<?php

namespace App\Services\Cinema;

use App\Models\Movie;
use App\Models\MovieNight;
use App\Models\User;
use App\Notifications\MovieNightNotice;
use App\Services\FriendshipService;
use App\Support\UserTime;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Кіновечір: ведучий пропонує 2–5 фільмів і кличе друзів; кожен гість голосує за один фільм.
 * За 30 хв — нагадування, у призначений час переможець відкривається кімнатою спільного перегляду.
 */
class MovieNights
{
    public const MAX_OPTIONS = 5;

    public const MAX_GUESTS = 20;

    public function __construct(private readonly FriendshipService $friends, private readonly WatchParties $parties) {}

    /**
     * @param  list<int>  $movieIds
     * @param  list<int>  $guestIds
     */
    public function create(User $host, string $title, CarbonInterface $startsAt, array $movieIds, array $guestIds): MovieNight
    {
        $movies = Movie::query()->published()->whereIn('id', array_unique($movieIds))->pluck('id')->all();
        if (count($movies) < 1) {
            throw ValidationException::withMessages(['movies' => 'Додайте хоча б один фільм.']);
        }
        $guests = array_values(array_intersect(array_unique($guestIds), $this->friends->friendIds($host)));
        if ($guests === []) {
            throw ValidationException::withMessages(['guests' => 'Покличте хоча б одного друга.']);
        }

        $night = DB::transaction(function () use ($host, $title, $startsAt, $movies, $guests) {
            $night = MovieNight::query()->create(['host_id' => $host->id, 'title' => $title, 'starts_at' => $startsAt, 'status' => MovieNight::VOTING]);
            $night->options()->attach($movies);
            $night->guests()->attach([$host->id, ...$guests]);

            return $night;
        });

        $text = $host->name.' кличе на кіновечір «'.$title.'»'.(count($movies) > 1 ? ' — проголосуйте за фільм' : '');
        foreach (User::query()->whereIn('id', $guests)->get() as $guest) {
            $guest->notify(new MovieNightNotice($text, $this->url($night), $host->id, UserTime::format($startsAt, $guest, 'd.m H:i')));
        }

        return $night;
    }

    public function vote(MovieNight $night, User $user, int $movieId): void
    {
        abort_unless($this->isGuest($night, $user), 403, 'Вас не кликали на цей кіновечір.');
        abort_unless($night->status === MovieNight::VOTING, 422, 'Голосування вже завершене.');
        abort_unless($night->options()->whereKey($movieId)->exists(), 422, 'Цього фільму немає серед варіантів.');
        $night->guests()->updateExistingPivot($user->id, ['movie_id' => $movieId]);
    }

    public function cancel(MovieNight $night, User $user): void
    {
        abort_unless($night->host_id === $user->id, 403, 'Скасувати може лише ведучий.');
        $night->update(['status' => MovieNight::CANCELLED]);
    }

    /** Підбиває голоси й відкриває кімнату спільного перегляду з переможцем. */
    public function start(MovieNight $night): MovieNight
    {
        if ($night->status !== MovieNight::VOTING) {
            return $night;
        }
        $winner = $this->winner($night);
        $host = $night->host;
        if ($winner === null || $host === null) {
            $night->update(['status' => MovieNight::CANCELLED]);

            return $night;
        }
        $party = $this->parties->create($winner, $host, null);
        $night->update(['status' => MovieNight::STARTED, 'winner_movie_id' => $winner->id, 'party_code' => $party->code]);
        $text = 'Кіновечір «'.$night->title.'» почався: дивимося «'.$winner->title.'» разом';
        foreach ($night->guests()->where('users.id', '!=', $host->id)->get() as $guest) {
            $guest->notify(new MovieNightNotice($text, '/watch/'.$party->code, $host->id));
        }

        return $night;
    }

    /** Щохвилини: нагадування за 30 хв і старт тих, чий час настав. */
    public function tick(): int
    {
        $done = 0;
        $soon = MovieNight::query()->where('status', MovieNight::VOTING)->whereNull('reminded_at')
            ->where('starts_at', '<=', now()->addMinutes(MovieNight::REMIND_MINUTES))->where('starts_at', '>', now())->get();
        foreach ($soon as $night) {
            $night->update(['reminded_at' => now()]);
            foreach ($night->guests()->get() as $guest) {
                $guest->notify(new MovieNightNotice('За '.MovieNight::REMIND_MINUTES.' хв кіновечір «'.$night->title.'»'.($night->options()->count() > 1 ? ' — встигніть проголосувати' : ''), $this->url($night)));
            }
            $done++;
        }
        foreach (MovieNight::query()->where('status', MovieNight::VOTING)->where('starts_at', '<=', now())->get() as $night) {
            $this->start($night);
            $done++;
        }

        return $done;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function list(User $user): array
    {
        $ids = DB::table('movie_night_guests')->where('user_id', $user->id)->pluck('movie_night_id');

        return array_values(MovieNight::query()->whereIn('id', $ids)->where('status', '!=', MovieNight::CANCELLED)
            ->where('starts_at', '>', now()->subHours(6))->orderBy('starts_at')->limit(30)->get()
            ->map(fn (MovieNight $n) => $this->state($n, $user))->all());
    }

    /**
     * @return array<string, mixed>
     */
    public function state(MovieNight $night, User $viewer): array
    {
        $guests = $night->guests()->get();
        // Голос кожного гостя: user_id → movie_id.
        $picks = DB::table('movie_night_guests')->where('movie_night_id', $night->id)->pluck('movie_id', 'user_id');
        $votes = $picks->filter()->countBy();
        $mine = $picks[$viewer->id] ?? null;
        $winner = $night->winner_movie_id !== null ? Movie::query()->find($night->winner_movie_id) : null;

        return [
            'id' => $night->id,
            'title' => $night->title,
            'starts_at' => $night->starts_at->toIso8601String(),
            'status' => $night->status,
            'is_host' => $night->host_id === $viewer->id,
            'host' => $night->host?->toCard(),
            'options' => $night->options()->get()->map(fn (Movie $m) => [
                'movie' => $m->toCard(),
                'votes' => (int) ($votes[$m->id] ?? 0),
                'mine' => $mine !== null && (int) $mine === $m->id,
            ])->values()->all(),
            'guests' => $guests->map(fn (User $g) => $g->toCard() + ['voted' => ($picks[$g->id] ?? null) !== null])->values()->all(),
            'voted' => $votes->sum(),
            'winner' => $winner?->toCard(),
            'party_url' => $night->party_code !== null ? '/watch/'.$night->party_code : null,
        ];
    }

    public function isGuest(MovieNight $night, User $user): bool
    {
        return DB::table('movie_night_guests')->where('movie_night_id', $night->id)->where('user_id', $user->id)->exists();
    }

    private function winner(MovieNight $night): ?Movie
    {
        $options = $night->options()->orderBy('movie_night_options.id')->get();
        $votes = DB::table('movie_night_guests')->where('movie_night_id', $night->id)->whereNotNull('movie_id')->pluck('movie_id')->countBy();

        return $options->sortByDesc(fn (Movie $m) => (int) ($votes[$m->id] ?? 0))->first();
    }

    private function url(MovieNight $night): string
    {
        return '/cinema/nights?night='.$night->id;
    }
}
