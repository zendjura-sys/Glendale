<?php

namespace App\Services\Games;

use App\Models\Game;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Лад у каталозі ігор: зливає дублі (IGDB, RAWG і стартовий список називають ту саму гру різними адресами)
 * і добирає зі Steam українські описи, обкладинки й жанри, яких бракує.
 * Нічого не видаляє: дубль ховається й веде на головну картку, а те, що люди до нього додали, переходить на неї.
 */
class GameTidy
{
    /** Жанри RAWG і Steam англійською → назви каталогу. */
    public const GENRES = [
        'Action' => 'Екшн', 'Adventure' => 'Пригоди', 'RPG' => 'RPG', 'Role-Playing' => 'RPG', 'Strategy' => 'Стратегія', 'Shooter' => 'Шутер',
        'Casual' => 'Казуальна', 'Simulation' => 'Симулятор', 'Puzzle' => 'Головоломка', 'Arcade' => 'Аркада', 'Platformer' => 'Платформер',
        'Racing' => 'Перегони', 'Massively Multiplayer' => 'MMO', 'Sports' => 'Спорт', 'Fighting' => 'Файтинг', 'Family' => 'Для всієї родини',
        'Board Games' => 'Настільна', 'Educational' => 'Освітня', 'Card' => 'Карти', 'Indie' => 'Інді',
    ];

    /** Номери жанрів Steam → назви каталогу (сам текст Steam залежить від мови запиту). */
    private const STEAM_GENRES = [
        1 => 'Екшн', 2 => 'Стратегія', 3 => 'RPG', 4 => 'Казуальна', 9 => 'Перегони', 18 => 'Спорт', 23 => 'Інді', 25 => 'Пригоди', 28 => 'Симулятор', 29 => 'MMO',
    ];

    /** Таблиці, де гра записана як вид + номер. */
    private const KIND_COLUMNS = ['kind', 'subject_type', 'type'];

    /**
     * @param  list<string>  $genres
     * @return list<string>
     */
    public static function genres(array $genres): array
    {
        return array_values(array_unique(array_map(fn (string $g) => self::GENRES[$g] ?? $g, $genres)));
    }

    /** Назва без знаків, регістру й «The»: «PUBG: BATTLEGROUNDS™» = «PUBG Battlegrounds». */
    public static function nameKey(string $name): string
    {
        $name = Str::lower(Str::ascii(str_replace(['™', '®', '©', '&'], ['', '', '', ' and '], $name)));

        return (string) preg_replace('/^the\s+|[^a-z0-9]+/', '', trim($name)) ?: Str::lower(trim($name));
    }

    /**
     * Гра з такою самою назвою, що вийшла тоді ж. Римейки з тією самою назвою («Need for Speed» 1994 і 2015) — різні ігри.
     */
    public function twin(string $name, ?string $released): ?Game
    {
        $first = mb_substr(trim($name), 0, 1);
        $year = $released ? (int) substr($released, 0, 4) : null;
        $same = Game::query()->whereNull('merged_into_id')->where('name', 'like', addcslashes($first, '%_\\').'%')->where('letter', Game::letterOf($name))
            ->get(['id', 'name', 'released'])
            ->filter(fn (Game $g) => self::nameKey($g->name) === self::nameKey($name))
            ->filter(fn (Game $g) => $year === null || $g->released === null || abs($g->released->year - $year) <= 1);

        return $same->count() === 1 ? Game::query()->find($same->first()?->id) : null;
    }

    /** Зливає всі дублі каталогу. Повертає, скільки карток сховано. */
    public function merge(): int
    {
        $groups = [];
        foreach (Game::query()->whereNull('merged_into_id')->orderBy('id')->cursor() as $game) {
            $groups[self::nameKey($game->name)][] = $game->id;
        }
        $merged = 0;
        foreach ($groups as $ids) {
            if (count($ids) < 2) {
                continue;
            }
            // Головна — картка IGDB (найповніша), далі найпопулярніша.
            $games = Game::query()->whereIn('id', $ids)->orderByRaw('igdb_id is null')->orderByDesc('popularity')->orderBy('id')->get();
            $years = $games->map(fn (Game $g) => $g->released?->year)->filter();
            foreach ($games->slice(1) as $game) {
                $keeper = $games->first(fn (Game $g) => $g->id !== $game->id && $g->merged_into_id === null && $this->sameGame($g, $game, $years->unique()->count()));
                if ($keeper !== null && ($game->igdb_id === null || $keeper->igdb_id === null)) {
                    $this->mergeInto($game, $keeper);
                    $merged++;
                }
            }
        }

        return $merged;
    }

    private function sameGame(Game $a, Game $b, int $years): bool
    {
        if ($a->released !== null && $b->released !== null) {
            return abs($a->released->year - $b->released->year) <= 1;
        }

        // Рік невідомий: ігор з такою назвою кілька — зливаємо лише за спільною адресою в Steam.
        return $years <= 1 || ($a->steamAppId() !== null && $a->steamAppId() === $b->steamAppId());
    }

    public function mergeInto(Game $from, Game $to): void
    {
        DB::transaction(function () use ($from, $to) {
            foreach (Schema::getTables(Schema::getCurrentSchemaName()) as $table) {
                $name = $table['name'];
                $columns = Schema::getColumnListing($name);
                if (in_array('game_id', $columns, true)) {
                    $this->move($name, ['game_id' => $from->id], ['game_id' => $to->id]);
                }
                foreach (in_array('subject_id', $columns, true) ? array_intersect(self::KIND_COLUMNS, $columns) : [] as $kind) {
                    $this->move($name, [$kind => 'game', 'subject_id' => $from->id], ['subject_id' => $to->id]);
                }
            }

            $links = [];
            foreach ([...($from->links ?? []), ...($to->links ?? [])] as $link) {
                $links[$link['store']] = $link;
            }
            $rawg = $to->rawg_id ?? $from->rawg_id;
            $igdb = $to->igdb_id ?? $from->igdb_id;
            $from->forceFill(['merged_into_id' => $to->id, 'is_published' => false, 'rawg_id' => null, 'igdb_id' => null])->saveQuietly();
            $to->forceFill([
                'links' => array_values($links),
                'platforms' => array_values(array_unique([...($to->platforms ?? []), ...($from->platforms ?? [])])),
                'genres' => self::genres($to->genres ?: ($from->genres ?? [])),
                'modes' => $to->modes ?: $from->modes,
                'details' => ($to->details ?? []) + ($from->details ?? []),
                'cover' => $to->cover ?? $from->cover,
                'released' => $to->released ?? $from->released,
                'rating' => $to->rating ?? $from->rating,
                'popularity' => max($to->popularity, $from->popularity),
                'logo_path' => $to->logo_path ?? $from->logo_path,
                'rawg_id' => $rawg,
                'igdb_id' => $igdb,
            ])->saveQuietly();
            // Хто вже вів на дубль, веде одразу на головну.
            Game::query()->where('merged_into_id', $from->id)->update(['merged_into_id' => $to->id]);
        });
    }

    /**
     * Переносить записи людей. Якщо людина вже має такий запис на головній картці (оцінила обидві),
     * другий лишається на дублі — нічого не губиться.
     *
     * @param  array<string, int|string>  $where
     * @param  array<string, int>  $set
     */
    private function move(string $table, array $where, array $set): void
    {
        if (! DB::table($table)->where($where)->exists()) {
            return;
        }
        try {
            DB::transaction(fn () => DB::table($table)->where($where)->update($set));

            return;
        } catch (UniqueConstraintViolationException) {
            // Далі — по одному запису.
        }
        $primary = collect(Schema::getIndexes($table))->firstWhere('primary', true)['columns'] ?? ['id'];
        foreach (DB::table($table)->where($where)->get($primary) as $row) {
            try {
                DB::transaction(fn () => DB::table($table)->where((array) $row)->update($set));
            } catch (UniqueConstraintViolationException) {
                continue;
            }
        }
    }

    /**
     * Добирає зі Steam те, чого бракує. Спершу популярні ігри; кожну — раз на пів року.
     *
     * @return array{checked: int, filled: int}
     */
    public function fill(int $limit = 100, int $pauseMs = 1500): array
    {
        $checked = $filled = 0;
        $games = Game::query()->published()->whereNull('merged_into_id')
            ->where('links', 'like', '%store.steampowered.com%')
            ->where(fn ($q) => $q->whereNull('filled_at')->orWhere('filled_at', '<', now()->subDays(180)))
            ->orderByRaw('filled_at is not null')->orderByDesc('popularity')->limit($limit)->get();
        foreach ($games as $game) {
            $app = $this->steam((int) $game->steamAppId());
            if ($app === null) {
                break; // Steam просить зачекати або не відповідає — продовжимо наступного разу.
            }
            $checked++;
            $filled += $this->apply($game, $app) ? 1 : 0;
            if ($pauseMs > 0) {
                usleep($pauseMs * 1000);
            }
        }

        return ['checked' => $checked, 'filled' => $filled];
    }

    /**
     * @param  array<string, mixed>  $app
     */
    private function apply(Game $game, array $app): bool
    {
        $details = $game->details ?? [];
        $text = trim(html_entity_decode(strip_tags((string) ($app['short_description'] ?? '')), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
        $before = [$details, $game->cover, $game->genres];
        if ($text !== '') {
            // Якщо української на сторінці немає, Steam віддає англійську: її беремо лише замість порожнечі.
            if (preg_match('/[іїєґ]/ui', $text) === 1) {
                $details['summary_uk'] = Str::limit($text, 2000);
            } elseif (blank($details['summary'] ?? null)) {
                $details['summary'] = Str::limit($text, 2000);
            }
        }
        $image = is_string($app['header_image'] ?? null) && str_starts_with($app['header_image'], 'https://') ? strtok($app['header_image'], '?') : null;
        $genres = [];
        foreach (is_array($app['genres'] ?? null) ? $app['genres'] : [] as $genre) {
            $genres[] = self::STEAM_GENRES[(int) ($genre['id'] ?? 0)] ?? null;
        }
        $game->forceFill([
            'details' => $details,
            'cover' => $game->cover ?: (is_string($image) ? $image : null),
            'genres' => $game->genres ?: array_slice(array_values(array_filter($genres)), 0, 5),
            'filled_at' => now(),
        ])->saveQuietly();

        return $before !== [$game->details, $game->cover, $game->genres];
    }

    /**
     * @return array<string, mixed>|null null — зупинитися (ліміт чи немає зв'язку); [] — такої гри в магазині немає
     */
    private function steam(int $appId): ?array
    {
        if ($appId <= 0) {
            return [];
        }
        try {
            $response = Http::timeout(8)->connectTimeout(4)->acceptJson()->get(SteamStore::URL, ['appids' => $appId, 'cc' => 'ua', 'l' => 'ukrainian']);
        } catch (ConnectionException) {
            return null;
        }
        if (! $response->successful() || ! is_array($response->json())) {
            return null;
        }
        $data = $response->json($appId.'.data');

        return is_array($data) ? $data : [];
    }

    /** Англійські жанри старих карток RAWG → українські, щоб у фільтрі не було «Action» поруч з «Екшн». */
    public function translateGenres(): int
    {
        $count = 0;
        Game::query()->whereNotNull('genres')->select(['id', 'genres'])->chunkById(500, function ($games) use (&$count) {
            foreach ($games as $game) {
                $genres = self::genres($game->genres ?? []);
                if ($genres !== $game->genres) {
                    $game->forceFill(['genres' => $genres])->saveQuietly();
                    $count++;
                }
            }
        });

        return $count;
    }

    /**
     * Чого бракує в каталозі (для адмінки).
     *
     * @return array{merged: int, summary: int, summary_uk: int, cover: int, genres: int}
     */
    public function gaps(): array
    {
        $live = fn () => Game::query()->published()->whereNull('merged_into_id');

        return [
            'merged' => Game::query()->whereNotNull('merged_into_id')->count(),
            'summary' => $live()->where(fn ($q) => $q->whereNull('details')->orWhere(fn ($q) => $q->whereNull('details->summary')->whereNull('details->summary_uk')))->count(),
            'summary_uk' => $live()->whereNotNull('details->summary_uk')->count(),
            'cover' => $live()->where(fn ($q) => $q->whereNull('cover')->orWhere('cover', ''))->count(),
            'genres' => $live()->where(fn ($q) => $q->whereNull('genres')->orWhere('genres', '[]'))->count(),
        ];
    }
}
