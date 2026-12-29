<?php

namespace App\Services\Wrapped;

use App\Models\User;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Підсумок місяця в кіно й музиці: скільки, приблизно годин і улюблені жанри.
 * Показується в «Мій тиждень» (поточний місяць) і доповнює «Підсумки року» (той самий розрахунок за рік).
 * Розділ, вимкнений у режимі людини, у підсумок не потрапляє.
 */
class MediaMonth
{
    /** Тривалість треку, якщо невідома (с). */
    private const TRACK_FALLBACK = 180;

    /** Скільки серій рахувати для серіалу без кількості серій. */
    private const SERIES_FALLBACK = 8;

    /**
     * @return array{month: string, cinema: array{watched: int, hours: int, genres: list<array{name: string, count: int}>}|null, music: array{plays: int, hours: int, genres: list<array{name: string, count: int}>, top_artist: string|null}|null}|null
     */
    public function for(User $user, ?CarbonImmutable $now = null): ?array
    {
        if (! app(Plugins::class)->on('media_month')) {
            return null;
        }
        $now ??= CarbonImmutable::now('Europe/Kyiv');
        $range = [$now->startOfMonth(), $now->endOfMonth()];
        $modules = app(NetworkModes::class)->modulesFor($user);
        $cinema = in_array('cinema', $modules, true) ? $this->cinema($user, $range) : null;
        $music = in_array('music', $modules, true) ? $this->music($user, $range) : null;
        if (($cinema['watched'] ?? 0) === 0 && ($music['plays'] ?? 0) === 0) {
            return null;
        }

        return ['month' => $now->format('Y-m'), 'cinema' => $cinema, 'music' => $music];
    }

    /**
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}  $range
     * @return array{watched: int, hours: int, genres: list<array{name: string, count: int}>}
     */
    public function cinema(User $user, array $range): array
    {
        $rows = DB::table('movie_user')->join('movies', 'movies.id', '=', 'movie_user.movie_id')
            ->where('movie_user.user_id', $user->id)->where('movie_user.status', 'watched')
            ->where('movie_user.watched_at', '>=', $range[0])->where('movie_user.watched_at', '<=', $range[1])
            ->get(['movies.type', 'movies.duration', 'movies.episodes_count', 'movies.genres']);

        $minutes = 0;
        $genres = [];
        foreach ($rows as $row) {
            $length = (int) ($row->duration ?? 0) ?: ($row->type === 'movie' ? 110 : 40);
            $minutes += $row->type === 'movie' ? $length : $length * min(60, (int) ($row->episodes_count ?? 0) ?: self::SERIES_FALLBACK);
            foreach ((array) (is_string($row->genres) ? json_decode($row->genres, true) : $row->genres) as $g) {
                if (is_string($g) && $g !== '') {
                    $genres[$g] = ($genres[$g] ?? 0) + 1;
                }
            }
        }

        return ['watched' => $rows->count(), 'hours' => (int) round($minutes / 60), 'genres' => self::top($genres)];
    }

    /**
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}  $range
     * @return array{plays: int, hours: int, genres: list<array{name: string, count: int}>, top_artist: string|null}
     */
    public function music(User $user, array $range): array
    {
        $rows = DB::table('music_plays')->leftJoin('tracks', 'tracks.id', '=', 'music_plays.track_id')
            ->where('music_plays.user_id', $user->id)
            ->where('music_plays.played_at', '>=', $range[0])->where('music_plays.played_at', '<=', $range[1])
            ->get(['music_plays.artist', 'tracks.duration', 'tracks.genre']);

        $seconds = 0;
        $genres = [];
        $artists = [];
        foreach ($rows as $row) {
            $seconds += (int) ($row->duration ?? 0) ?: self::TRACK_FALLBACK;
            if (is_string($row->genre) && $row->genre !== '') {
                $genres[$row->genre] = ($genres[$row->genre] ?? 0) + 1;
            }
            if (is_string($row->artist) && $row->artist !== '') {
                $artists[$row->artist] = ($artists[$row->artist] ?? 0) + 1;
            }
        }
        arsort($artists);

        return [
            'plays' => $rows->count(),
            'hours' => (int) round($seconds / 3600),
            'genres' => self::top($genres),
            'top_artist' => $artists === [] ? null : (string) array_key_first($artists),
        ];
    }

    /**
     * @param  array<string, int>  $counts
     * @return list<array{name: string, count: int}>
     */
    private static function top(array $counts): array
    {
        arsort($counts);
        $out = [];
        foreach (array_slice($counts, 0, 3, true) as $name => $count) {
            $out[] = ['name' => (string) $name, 'count' => $count];
        }

        return $out;
    }
}
