<?php

namespace App\Services;

use App\Jobs\ProcessTrackAudio;
use App\Models\MusicStatus;
use App\Models\Playlist;
use App\Models\Track;
use App\Models\User;
use App\Services\Music\AudioProbe;
use App\Services\Music\PlaylistShares;
use App\Services\Spotify\SpotifyClient;
use App\Services\Spotify\SpotifyException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;

class MusicService
{
    public function __construct(
        private readonly ImageStorage $images,
        private readonly SpotifyClient $spotify,
        private readonly PlaylistShares $shares,
    ) {}

    /**
     * @param  array{title: string, artist: string, album?: string|null, genre?: string|null, duration?: int|null, cover_url?: string|null}  $meta
     * @param  array<string, array{source: string, score: int|float}>  $auto  поля, заповнені автоматикою (теги, ім’я файлу) —
     *                                                                        їх збагачення метаданих може покращити
     */
    public function upload(User $user, UploadedFile $audio, array $meta, ?UploadedFile $cover = null, array $auto = []): Track
    {
        $extension = self::safeExtension($audio);
        $path = $audio->storeAs('music/'.now()->format('Y/m'), Str::random(32).'.'.$extension, 'public');
        $coverPath = $cover ? $this->storeCover($cover)
            : (filled($meta['cover_url'] ?? null) ? $this->coverFromUrl((string) $meta['cover_url']) : null);

        $track = Track::query()->create([
            'user_id' => $user->id,
            'title' => Str::limit(trim($meta['title']), 150, ''),
            'artist' => Str::limit(trim($meta['artist']), 150, ''),
            'album' => isset($meta['album']) ? Str::limit(trim($meta['album']), 150, '') ?: null : null,
            'genre' => isset($meta['genre']) ? Str::limit(trim($meta['genre']), 40, '') ?: null : null,
            'duration' => (int) ($meta['duration'] ?? 0),
            'path' => $path,
            'cover_path' => $coverPath,
            'mime' => $audio->getMimeType(),
            'size' => (int) $audio->getSize(),
            // Формат, який браузер не відтворить (AIFF, WMA, APE…), ховаємо до появи копії AAC.
            'processing' => app(AudioProbe::class)->available() && ! in_array($extension, AudioProbe::PLAYABLE_EXTENSIONS, true),
        ]);

        // Що вказав сам користувач, автоматика (MetadataEnricher) не перезапише ніколи.
        $track->markUserFields(array_keys(array_diff_key(array_filter([
            'title' => true,
            'artist' => true,
            'album' => filled($track->album),
            'genre' => filled($track->genre),
            'cover' => $coverPath !== null,
        ]), $auto)));
        if ($auto !== []) {
            $track->metadata_meta = [...($track->metadata_meta ?? []), ...array_intersect_key($auto, array_flip(Track::META_FIELDS))];
        }
        $track->saveQuietly();

        $this->add($user, $track);
        // Кодек, якість, теги й обкладинка з файлу (через чергу — завантаження не чекає ffmpeg).
        ProcessTrackAudio::dispatch($track->id);

        return $track->refresh();
    }

    /** Обкладинка треку з файлу (завантаження чи редагування): квадрат 600×600. Повертає шлях на диску public. */
    public function storeCover(UploadedFile $cover): string
    {
        return $this->images->store($cover, 'music/covers', cover: [600, 600])['path'];
    }

    /** Хости, звідки сервер сам завантажує обкладинки за посиланням (каталог iTunes). */
    public const COVER_HOSTS = ['mzstatic.com'];

    /** Хости обкладинок для автоматичних метаданих: Cover Art Archive (з переадресацією на archive.org), Spotify, Discogs. */
    public const METADATA_COVER_HOSTS = ['coverartarchive.org', 'archive.org', 'scdn.co', 'spotifycdn.com', 'discogs.com'];

    /**
     * Розширення збереженого файлу — лише зі списку аудіоформатів. Назву дає людина, а файл лежить на домені
     * сайту: «пісня.html» з музикою всередині відкривалася б як сторінка й могла виконати чужий код.
     */
    private static function safeExtension(UploadedFile $audio): string
    {
        $known = [...Track::AUDIO_MIMES, ...Track::FFMPEG_MIMES];
        foreach ([$audio->getClientOriginalExtension(), $audio->extension()] as $extension) {
            if (in_array(strtolower($extension), $known, true)) {
                return strtolower($extension);
            }
        }

        return 'mp3';
    }

    /**
     * Обкладинка за посиланням із каталогу (автозаповнення в застосунку): лише https і лише з дозволених хостів
     * (типово COVER_HOSTS), щоб сервер не ходив куди завгодно; переадресації — лише на ті самі хости.
     * Повертає шлях збереженої обкладинки або null.
     *
     * @param  list<string>|null  $hosts
     * @param  array<string, string>  $headers
     */
    public function coverFromUrl(string $url, ?array $hosts = null, array $headers = []): ?string
    {
        $hosts ??= self::COVER_HOSTS;
        $allowed = function (string $url) use ($hosts): bool {
            $parts = parse_url($url);
            $host = strtolower((string) ($parts['host'] ?? ''));

            return ($parts['scheme'] ?? '') === 'https' && collect($hosts)->contains(fn (string $h) => $host === $h || str_ends_with($host, '.'.$h));
        };
        if (! $allowed($url)) {
            return null;
        }
        $redirects = $hosts === self::COVER_HOSTS ? false : ['max' => 3, 'protocols' => ['https'], 'on_redirect' => function ($request, $response, $uri) use ($allowed) {
            if (! $allowed((string) $uri)) {
                throw new \RuntimeException('Переадресація обкладинки на сторонній хост.');
            }
        }];

        try {
            $response = Http::timeout(10)->withHeaders($headers)->withOptions(['allow_redirects' => $redirects])->get($url);
        } catch (Throwable) {
            return null;
        }

        $body = $response->body();
        if (! $response->successful() || ! str_starts_with((string) $response->header('Content-Type'), 'image/') || $body === '' || strlen($body) > 5 * 1024 * 1024) {
            return null;
        }

        $temp = tempnam(sys_get_temp_dir(), 'cover');
        if ($temp === false) {
            return null;
        }

        try {
            file_put_contents($temp, $body);
            $file = new UploadedFile($temp, 'cover', null, null, true);
            if (! str_starts_with((string) $file->getMimeType(), 'image/')) {
                return null;
            }

            return $this->storeCover($file);
        } catch (Throwable) {
            return null;
        } finally {
            @unlink($temp);
        }
    }

    public function add(User $user, Track $track): bool
    {
        $inserted = DB::table('music_library')->insertOrIgnore([
            'user_id' => $user->id,
            'track_id' => $track->id,
            'created_at' => now(),
        ]);

        if ($inserted) {
            $track->increment('adds_count');
        }

        return $inserted > 0;
    }

    public function remove(User $user, Track $track): void
    {
        $deleted = DB::table('music_library')->where('user_id', $user->id)->where('track_id', $track->id)->delete();
        if ($deleted && $track->adds_count > 0) {
            $track->decrement('adds_count');
        }
    }

    /**
     * @param  iterable<int>  $trackIds
     * @return array<int, bool>
     */
    public function libraryIds(User $user, iterable $trackIds): array
    {
        $ids = [];
        foreach ($trackIds as $id) {
            $ids[] = $id;
        }
        $ids = array_values(array_unique($ids));
        if ($ids === []) {
            return [];
        }

        // Ключ — трек у медіатеці; значення — чи позначений «Улюбленим» (зірочка).
        $owned = [];
        foreach (DB::table('music_library')->where('user_id', $user->id)->whereIn('track_id', $ids)->get(['track_id', 'is_favorite']) as $row) {
            $owned[(int) $row->track_id] = (bool) $row->is_favorite;
        }

        return $owned;
    }

    /**
     * @param  iterable<int|string, Track>  $tracks
     * @return list<array<string, mixed>>
     */
    public function cards(iterable $tracks, User $viewer): array
    {
        $tracks = collect($tracks);
        $trackIds = [];
        foreach ($tracks->pluck('id') as $id) {
            if (is_numeric($id)) {
                $trackIds[] = (int) $id;
            }
        }
        $owned = $this->libraryIds($viewer, $trackIds);

        return array_values($tracks->map(fn (Track $t) => [...$t->toCard(isset($owned[$t->id])), 'favorite' => $owned[$t->id] ?? false])->all());
    }

    public function canManageTrack(Track $track, User $user): bool
    {
        return $track->user_id === $user->id || $user->isStaff();
    }

    /**
     * @param  array{title: string, description: string|null, is_public: bool}  $data
     */
    public function createPlaylist(User $user, array $data): Playlist
    {
        if ($user->playlists()->count() >= Playlist::MAX_PER_USER) {
            throw ValidationException::withMessages(['title' => 'Досягнуто ліміт плейлистів ('.Playlist::MAX_PER_USER.').']);
        }

        return $user->playlists()->create($data);
    }

    public function attach(Playlist $playlist, Track $track, ?int $position = null): bool
    {
        if ($playlist->tracks_count >= Playlist::MAX_TRACKS) {
            throw ValidationException::withMessages(['track' => 'У плейлисті вже максимум треків.']);
        }

        $position ??= (int) DB::table('playlist_track')->where('playlist_id', $playlist->id)->max('position') + 1;
        $inserted = DB::table('playlist_track')->insertOrIgnore([
            'playlist_id' => $playlist->id,
            'track_id' => $track->id,
            'position' => $position,
            'created_at' => now(),
        ]);

        $playlist->recount();
        $playlist->touch();

        return $inserted > 0;
    }

    /** Повертає місце, на якому стояв трек. */
    public function detach(Playlist $playlist, Track $track): ?int
    {
        $position = DB::table('playlist_track')->where('playlist_id', $playlist->id)->where('track_id', $track->id)->value('position');
        $playlist->tracks()->detach($track->id);
        $playlist->recount();

        return is_numeric($position) ? (int) $position : null;
    }

    public function canViewPlaylist(Playlist $playlist, User $viewer): bool
    {
        return $playlist->is_public
            || $playlist->user_id === $viewer->id
            || $viewer->isStaff()
            || $this->collaborates($playlist, $viewer);
    }

    public function canManagePlaylist(Playlist $playlist, User $viewer): bool
    {
        return $playlist->user_id === $viewer->id || $viewer->isStaff() || $this->collaborates($playlist, $viewer);
    }

    public function collaborates(Playlist $playlist, User $viewer): bool
    {
        return DB::table('playlist_collaborators')->where('playlist_id', $playlist->id)->where('user_id', $viewer->id)->exists()
            || $this->shares->reaches($playlist, $viewer);
    }

    /**
     * Треки того самого виконавця, потім того самого жанру.
     *
     * @return list<Track>
     */
    public function similarTracks(Track $track): array
    {
        return array_values(Track::query()
            ->whereKeyNot($track->id)
            ->where(function (Builder $query) use ($track) {
                $query->where('artist', $track->artist);
                if (is_string($track->genre) && $track->genre !== '') {
                    $query->orWhere('genre', $track->genre);
                }
            })
            ->orderByRaw('case when artist = ? then 0 else 1 end', [$track->artist])
            ->orderByDesc('plays_count')
            ->limit(8)
            ->get()
            ->all());
    }

    /**
     * Фіксує, що користувач почав слухати трек.
     *
     * @param  array<string, mixed>|null  $spotifyTrack
     */
    public function nowPlaying(User $user, ?Track $track, ?array $spotifyTrack = null): void
    {
        $duration = $track !== null ? $track->duration : (int) ($spotifyTrack['duration'] ?? 0);

        MusicStatus::query()->updateOrCreate(['user_id' => $user->id], [
            'source' => $track ? 'local' : 'spotify',
            'track_id' => $track?->id,
            'payload' => $track ? null : $spotifyTrack,
            'expires_at' => now()->addSeconds(max($duration, 120) + 60),
        ]);

        if ($track) {
            $track->increment('plays_count');
        }
        $this->logPlay($user, $track, $spotifyTrack);

        Cache::forget($this->statusCacheKey($user));
    }

    /**
     * Історія прослушувань для «Підсумків року». Той самий трек підряд (пауза, перемотка, повторний
     * виклик плеєра) протягом 10 хвилин рахується один раз.
     *
     * @param  array<string, mixed>|null  $spotifyTrack
     */
    private function logPlay(User $user, ?Track $track, ?array $spotifyTrack): void
    {
        $title = $track ? $track->title : (string) ($spotifyTrack['title'] ?? '');
        if ($title === '') {
            return;
        }
        $artist = $track ? (string) $track->artist : (string) ($spotifyTrack['artist'] ?? '');
        $last = DB::table('music_plays')->where('user_id', $user->id)->latest('played_at')->first(['track_id', 'title', 'artist', 'played_at']);
        if ($last !== null && $last->title === $title && $last->artist === $artist
            && now()->diffInMinutes($last->played_at, true) < 10) {
            return;
        }
        DB::table('music_plays')->insert([
            'user_id' => $user->id,
            'track_id' => $track?->id,
            'title' => Str::limit($title, 197, '…'),
            'artist' => Str::limit($artist, 197, '…'),
            'cover_url' => $track ? null : ($spotifyTrack['cover_url'] ?? null),
            'played_at' => now(),
        ]);
    }

    public function stop(User $user): void
    {
        MusicStatus::query()->whereKey($user->id)->update(['expires_at' => now()]);
        Cache::forget($this->statusCacheKey($user));
    }

    /**
     * Що зараз слухає користувач: трек із плеєра GameCon або з Spotify.
     * Іншим — лише якщо ввімкнено «Показувати, що я слухаю» (для Spotify ще й show_now_playing).
     * Позначка «вже у моїх аудіозаписах» рахується для [$viewer] поза кешем, бо кеш спільний для всіх глядачів.
     *
     * @return array<string, mixed>|null
     */
    public function currentFor(User $user, ?User $viewer = null): ?array
    {
        // «Показувати, що я слухаю» вимкнено — статус бачить лише сам власник.
        if (($viewer === null || $viewer->isNot($user)) && ! $user->showsListening()) {
            return null;
        }
        $now = $this->cachedCurrent($user);
        if ($now !== null && ($now['source'] ?? null) === 'local' && isset($now['id'])) {
            $now['in_library'] = $viewer !== null && $viewer->library()->whereKey($now['id'])->exists();
        }

        return $now;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function cachedCurrent(User $user): ?array
    {
        return Cache::remember($this->statusCacheKey($user), now()->addSeconds(30), function () use ($user) {
            $status = $user->musicStatus()->with('track')->first();
            if ($status?->isActive()) {
                if ($status->source === 'local' && $status->track && ! $status->track->trashed()) {
                    return [...$status->track->toCard(), 'is_playing' => true, 'via' => 'gamecon'];
                }

                if ($status->source === 'spotify' && $status->payload) {
                    return [...$status->payload, 'is_playing' => true, 'via' => 'gamecon'];
                }
            }

            $account = $user->spotifyAccount;
            if (! $account?->show_now_playing || ! $this->spotify->configured()) {
                return null;
            }

            try {
                $current = $this->spotify->currentlyPlaying($account);
            } catch (SpotifyException|ConnectionException) {
                return null;
            }

            return $current ? [...$current, 'via' => 'spotify'] : null;
        });
    }

    private function statusCacheKey(User $user): string
    {
        return 'music.now.'.$user->id;
    }
}
