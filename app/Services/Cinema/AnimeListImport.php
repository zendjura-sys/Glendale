<?php

namespace App\Services\Cinema;

use App\Models\Movie;
use App\Models\User;
use App\Services\Cinema\Metadata\ShikimoriProvider;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

/**
 * Імпорт списків: аніме — Shikimori (за ніком, публічний профіль), MyAnimeList (файл експорту XML),
 * Anixart (експорт закладок CSV — зіставляємо за назвами); кіно — Letterboxd (CSV або ZIP експорту),
 * IMDb (CSV оцінок чи «Watchlist») і Trakt (JSON експорту) — за id IMDb/TMDB, інакше за назвою й роком.
 * Id Shikimori збігається з MyAnimeList, тож тайтли знаходимо за shikimori_id каталогу.
 * Уже позначені тайтли не перезаписуються; імпорт не дає колекційних карток (вони — за перегляд на сайті).
 */
/**
 * @phpstan-type Row array{id: string|null, status: string, score: int, episodes: int, title: string, titles?: list<string>, year?: int|null, imdb?: string|null, tmdb?: string|null}
 */
class AnimeListImport
{
    /** Статуси Shikimori й MyAnimeList → статуси GameCon. */
    private const STATUS = [
        'planned' => 'planned', 'plan to watch' => 'planned', 'watching' => 'watching', 'rewatching' => 'watching',
        'completed' => 'watched', 'on_hold' => 'on_hold', 'on-hold' => 'on_hold', 'dropped' => 'dropped',
        // Anixart (експорт закладок CSV, російською).
        'смотрю' => 'watching', 'просмотрено' => 'watched', 'в планах' => 'planned', 'брошено' => 'dropped', 'отложено' => 'on_hold',
    ];

    /**
     * @return list<array{id: string, status: string, score: int, episodes: int, title: string}>
     */
    public function fromShikimori(string $nickname): array
    {
        $nickname = trim($nickname);
        if ($nickname === '' || mb_strlen($nickname) > 60) {
            throw ValidationException::withMessages(['nickname' => 'Вкажіть нік на Shikimori.']);
        }
        try {
            return app(ShikimoriProvider::class)->userRates($nickname);
        } catch (CinemaException) {
            throw ValidationException::withMessages(['nickname' => 'Не вдалося отримати список — перевірте нік і що профіль відкритий.']);
        }
    }

    /**
     * Файл експорту MyAnimeList (XML, можна .gz).
     *
     * @return list<array{id: string, status: string, score: int, episodes: int, title: string}>
     */
    public function fromMalXml(string $contents): array
    {
        if (str_starts_with($contents, "\x1f\x8b")) {
            $contents = (string) @gzdecode($contents);
        }
        // Без мережі й без зовнішніх сутностей (захист від XXE).
        $xml = @simplexml_load_string($contents, 'SimpleXMLElement', LIBXML_NONET | LIBXML_NOCDATA);
        if ($xml === false || ! isset($xml->anime)) {
            throw ValidationException::withMessages(['file' => 'Це не схоже на експорт списку MyAnimeList (XML).']);
        }
        $out = [];
        foreach ($xml->anime as $a) {
            $out[] = [
                'id' => (string) $a->series_animedb_id,
                'status' => strtolower((string) $a->my_status),
                'score' => (int) $a->my_score,
                'episodes' => (int) $a->my_watched_episodes,
                'title' => (string) $a->series_title,
            ];
        }

        return $out;
    }

    /**
     * Експорт закладок Anixart (CSV: №, назва, оригінальна назва, альтернативні, обране, статус).
     * У файлі трапляються лапки всередині назв, тому статус беремо з останньої колонки рядка.
     *
     * @return list<Row>
     */
    public function fromAnixartCsv(string $contents): array
    {
        $contents = preg_replace('/^\xEF\xBB\xBF/', '', $contents) ?? $contents;
        // fgetcsv коректно читає назви з переносами рядків у лапках.
        $stream = fopen('php://temp', 'r+');
        if ($stream === false) {
            throw ValidationException::withMessages(['file' => 'Не вдалося прочитати файл.']);
        }
        fwrite($stream, $contents);
        rewind($stream);
        $header = fgetcsv($stream, escape: '') ?: [];
        $lines = [];
        while (($cols = fgetcsv($stream, escape: '')) !== false) {
            $lines[] = $cols;
        }
        fclose($stream);
        if (count($header) < 6 || ! str_contains(mb_strtolower(implode(',', $header)), 'статус')) {
            throw ValidationException::withMessages(['file' => 'Це не схоже на експорт закладок Anixart (CSV).']);
        }
        $out = [];
        foreach ($lines as $cols) {
            if ($cols === [null] || count($cols) < 2) {
                continue;
            }
            $status = mb_strtolower(trim((string) end($cols)));
            $titles = array_values(array_filter([trim((string) ($cols[1] ?? '')), trim((string) ($cols[2] ?? ''))]));
            foreach (explode(',', (string) ($cols[3] ?? '')) as $alt) {
                $alt = trim($alt, " \t\"");
                if ($alt !== '' && $alt !== 'Не указаны' && mb_strlen($alt) <= 200) {
                    $titles[] = $alt;
                }
            }
            if ($titles === []) {
                continue;
            }
            $out[] = ['id' => null, 'status' => $status, 'score' => 0, 'episodes' => 0, 'title' => $titles[0], 'titles' => $titles];
        }

        return $out;
    }

    /**
     * Letterboxd: ZIP усього експорту (watched, ratings, watchlist) або окремий CSV
     * (Date, Name, Year, Letterboxd URI[, Rating 0.5–5]). Файл «watchlist» — «В планах».
     *
     * @return list<Row>
     */
    public function fromLetterboxd(string $contents, string $filename = ''): array
    {
        if (str_starts_with($contents, "PK\x03\x04")) {
            if (! class_exists(\ZipArchive::class)) {
                throw ValidationException::withMessages(['file' => 'Архіви тут не читаються — завантажте окремо watched.csv, ratings.csv чи watchlist.csv.']);
            }
            $tmp = tempnam(sys_get_temp_dir(), 'lbx');
            file_put_contents((string) $tmp, $contents);
            $zip = new \ZipArchive;
            $files = [];
            if ($zip->open((string) $tmp) === true) {
                foreach (['ratings.csv', 'watched.csv', 'watchlist.csv'] as $name) {
                    $data = $zip->getFromName($name);
                    if (is_string($data)) {
                        $files[$name] = $data;
                    }
                }
                $zip->close();
            }
            @unlink((string) $tmp);
            if ($files === []) {
                throw ValidationException::withMessages(['file' => 'В архіві немає watched.csv, ratings.csv чи watchlist.csv — це точно експорт Letterboxd?']);
            }
            // Оцінки першими: їхній рядок з оцінкою перемагає дубль з watched.
            $rows = [];
            foreach ($files as $name => $data) {
                foreach ($this->letterboxdCsv($data, $name) as $row) {
                    $rows[self::norm($row['title']).'|'.($row['year'] ?? '')] ??= $row;
                }
            }

            return array_values($rows);
        }

        return $this->letterboxdCsv($contents, $filename);
    }

    /** @return list<Row> */
    private function letterboxdCsv(string $contents, string $filename): array
    {
        [$header, $lines] = self::csv($contents);
        $col = array_flip(array_map(fn ($h) => mb_strtolower(trim((string) $h)), $header));
        if (! isset($col['name'], $col['letterboxd uri'])) {
            throw ValidationException::withMessages(['file' => 'Це не схоже на експорт Letterboxd (CSV з колонками Name, Year, Letterboxd URI).']);
        }
        $planned = str_contains(mb_strtolower($filename), 'watchlist');
        $out = [];
        foreach ($lines as $cols) {
            $title = trim((string) ($cols[$col['name']] ?? ''));
            if ($title === '') {
                continue;
            }
            $rating = isset($col['rating']) ? (float) ($cols[$col['rating']] ?? 0) : 0.0;
            $out[] = ['id' => null, 'status' => $planned ? 'planned' : 'completed', 'score' => (int) round($rating * 2), 'episodes' => 0,
                'title' => $title, 'titles' => [$title], 'year' => (int) ($cols[$col['year'] ?? -1] ?? 0) ?: null];
        }

        return $out;
    }

    /**
     * IMDb: CSV оцінок (Const, Your Rating, Title, Year…) — «Переглянуто» з оцінкою;
     * CSV списку чи Watchlist (Position, Const, Title…) — «В планах».
     *
     * @return list<Row>
     */
    public function fromImdbCsv(string $contents): array
    {
        [$header, $lines] = self::csv($contents);
        $col = array_flip(array_map(fn ($h) => mb_strtolower(trim((string) $h)), $header));
        if (! isset($col['const'], $col['title'])) {
            throw ValidationException::withMessages(['file' => 'Це не схоже на експорт IMDb (CSV з колонками Const і Title).']);
        }
        $rated = isset($col['your rating']);
        $out = [];
        foreach ($lines as $cols) {
            $title = trim((string) ($cols[$col['title']] ?? ''));
            $imdb = trim((string) ($cols[$col['const']] ?? ''));
            if ($title === '' || ! preg_match('/^tt\d+$/', $imdb)) {
                continue;
            }
            $titles = array_values(array_filter([$title, trim((string) ($cols[$col['original title'] ?? -1] ?? ''))]));
            $out[] = ['id' => null, 'imdb' => $imdb, 'status' => $rated ? 'completed' : 'planned', 'episodes' => 0,
                'score' => $rated ? (int) ($cols[$col['your rating']] ?? 0) : 0,
                'title' => $title, 'titles' => $titles, 'year' => (int) ($cols[$col['year'] ?? -1] ?? 0) ?: null];
        }

        return $out;
    }

    /**
     * Trakt: JSON експорту (watched-movies, watched-shows, ratings-*, watchlist) — масив записів
     * з movie/show { title, year, ids { imdb, tmdb } }. Оцінка 1–10; у watchlist — «В планах».
     *
     * @return list<Row>
     */
    public function fromTraktJson(string $contents): array
    {
        $items = json_decode($contents, true);
        if (! is_array($items) || ! array_is_list($items)) {
            throw ValidationException::withMessages(['file' => 'Це не схоже на експорт Trakt (JSON).']);
        }
        $out = [];
        foreach ($items as $item) {
            $media = is_array($item) ? ($item['movie'] ?? $item['show'] ?? null) : null;
            if (! is_array($media) || trim((string) ($media['title'] ?? '')) === '') {
                continue;
            }
            $planned = isset($item['listed_at']) && ! isset($item['plays']) && ! isset($item['rating']);
            $title = trim((string) $media['title']);
            $out[] = ['id' => null, 'imdb' => ($media['ids']['imdb'] ?? null) ?: null, 'tmdb' => isset($media['ids']['tmdb']) ? (string) $media['ids']['tmdb'] : null,
                'status' => $planned ? 'planned' : 'completed', 'score' => (int) ($item['rating'] ?? 0), 'episodes' => 0,
                'title' => $title, 'titles' => [$title], 'year' => (int) ($media['year'] ?? 0) ?: null];
        }
        if ($out === []) {
            throw ValidationException::withMessages(['file' => 'У файлі Trakt немає фільмів чи серіалів.']);
        }

        return $out;
    }

    /**
     * @return array{0: list<string|null>, 1: list<list<string|null>>}
     */
    private static function csv(string $contents): array
    {
        $contents = preg_replace('/^\xEF\xBB\xBF/', '', $contents) ?? $contents;
        $stream = fopen('php://temp', 'r+');
        if ($stream === false) {
            throw ValidationException::withMessages(['file' => 'Не вдалося прочитати файл.']);
        }
        fwrite($stream, $contents);
        rewind($stream);
        $header = fgetcsv($stream, escape: '') ?: [];
        $lines = [];
        while (($cols = fgetcsv($stream, escape: '')) !== false) {
            if ($cols !== [null]) {
                $lines[] = $cols;
            }
        }
        fclose($stream);

        return [$header, $lines];
    }

    /** Назва для порівняння: без регістру, розділових знаків і зайвих пробілів. */
    private static function norm(string $title): string
    {
        return trim((string) preg_replace(['/[^\p{L}\p{N}]+/u'], ' ', mb_strtolower($title)));
    }

    /**
     * Збіги з каталогом.
     *
     * @param  list<Row>  $rows
     * @return array{matched: list<array<string, mixed>>, unmatched: int, total: int}
     */
    public function preview(User $user, array $rows): array
    {
        $columns = ['id', 'slug', 'title', 'title_original', 'year', 'poster_url', 'poster_path', 'shikimori_id', 'imdb_id', 'tmdb_id'];
        $ids = array_values(array_unique(array_filter(array_column($rows, 'id'))));
        $movies = Movie::query()->where('is_published', true)->whereIn('shikimori_id', $ids)->get($columns)->keyBy('shikimori_id');
        $imdb = array_values(array_unique(array_filter(array_column($rows, 'imdb'))));
        $byImdb = $imdb === [] ? collect() : Movie::query()->where('is_published', true)->whereIn('imdb_id', $imdb)->get($columns)->keyBy('imdb_id');
        $tmdb = array_values(array_unique(array_filter(array_column($rows, 'tmdb'))));
        $byTmdb = $tmdb === [] ? collect() : Movie::query()->where('is_published', true)->whereIn('tmdb_id', $tmdb)->get($columns)->keyBy('tmdb_id');
        // Без id (Anixart, Letterboxd) — шукаємо за назвами: українська, оригінальна й альтернативні; з роком — точніше.
        $byTitle = collect();
        if (collect($rows)->contains(fn ($r) => $r['id'] === null)) {
            Movie::query()->where('is_published', true)->get($columns)
                ->each(function (Movie $m) use (&$byTitle) {
                    foreach ([$m->title, $m->title_original] as $t) {
                        if (is_string($t) && $t !== '') {
                            $byTitle->put(self::norm($t), $m);
                            if ($m->year) {
                                $byTitle->put(self::norm($t).'|'.$m->year, $m);
                            }
                        }
                    }
                });
        }
        $have = DB::table('movie_user')->where('user_id', $user->id)->whereNotNull('status')->pluck('status', 'movie_id');
        $matched = [];
        $hit = [];
        foreach ($rows as $i => $r) {
            $movie = $r['id'] !== null ? $movies->get($r['id']) : null;
            $movie ??= isset($r['imdb']) ? $byImdb->get($r['imdb']) : null;
            $movie ??= isset($r['tmdb']) ? $byTmdb->get($r['tmdb']) : null;
            foreach ($r['titles'] ?? [] as $t) {
                $movie ??= ! empty($r['year']) ? $byTitle->get(self::norm($t).'|'.$r['year']) : null;
            }
            foreach (empty($r['year']) ? ($r['titles'] ?? []) : [] as $t) {
                $movie ??= $byTitle->get(self::norm($t));
            }
            $status = self::STATUS[$r['status']] ?? null;
            if (! $movie || ! $status) {
                continue;
            }
            $hit[$i] = true;
            $matched[] = [
                'movie_id' => $movie->id, 'slug' => $movie->slug, 'title' => $movie->title, 'poster' => $movie->poster,
                'status' => $status, 'rating' => $r['score'] >= 1 && $r['score'] <= 10 ? $r['score'] : null,
                'episodes' => $r['episodes'], 'current' => $have[$movie->id] ?? null,
            ];
        }

        // Відсутні — рядки файлу без збігу (назва з файлу, а не з каталогу).
        $missing = [];
        foreach ($rows as $i => $r) {
            if (count($missing) < 40 && ! isset($hit[$i]) && isset(self::STATUS[$r['status']])) {
                $missing[] = $r['title'];
            }
        }

        return ['matched' => $matched, 'unmatched' => count($rows) - count($matched), 'total' => count($rows), 'missing' => $missing];
    }

    /**
     * Зберегти попередній перегляд на 30 хвилин (щоб імпорт не завантажував список удруге).
     *
     * @param  array{matched: list<array<string, mixed>>}  $preview
     */
    public function remember(User $user, array $preview): void
    {
        Cache::put('anime_import.'.$user->id, $preview['matched'], now()->addMinutes(30));
    }

    /**
     * @param  list<int>  $movieIds
     */
    public function import(User $user, array $movieIds): int
    {
        $matched = collect((array) Cache::get('anime_import.'.$user->id, []))->keyBy('movie_id');
        $added = 0;
        foreach ($movieIds as $id) {
            $row = $matched->get((int) $id);
            if (! $row || $row['current']) {
                continue;
            }
            $exists = DB::table('movie_user')->where('user_id', $user->id)->where('movie_id', $row['movie_id']);
            $values = ['status' => $row['status'], 'rating' => $row['rating'], 'watched_at' => $row['status'] === 'watched' ? now() : null, 'updated_at' => now()];
            if ($exists->exists()) {
                $exists->whereNull('status')->update($values);
            } else {
                DB::table('movie_user')->insert([...$values, 'user_id' => $user->id, 'movie_id' => $row['movie_id'], 'created_at' => now()]);
            }
            $added++;
        }
        Cache::forget('anime_import.'.$user->id);
        Log::info('cinema: anime list imported', ['user' => $user->id, 'added' => $added]);

        return $added;
    }
}
