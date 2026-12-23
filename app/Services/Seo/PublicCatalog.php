<?php

namespace App\Services\Seo;

use App\Models\Clan;
use App\Models\Family;
use App\Models\Game;
use App\Models\GtaServer;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Що з каталогів відкрито гостям і пошуковикам: одне правило «є що показати» для сторінки, карти сайту
 * й добірок. Добірка (жанр, мова серверів, сім’ї сервера, клани гри) має адресу лише за достатньої кількості записів.
 *
 * @phpstan-type Collection array{kind: string, path: string, title: string, count: int, lastmod: string|null, type: string, value: string}
 */
class PublicCatalog
{
    /** Найменше справжніх записів, щоб добірка отримала адресу. */
    public const MIN = 3;

    public const MIN_GAMES = 6;

    private const TTL = 3600;

    public const KINDS = ['games', 'servers', 'families', 'clans'];

    /**
     * Запис існує й відкритий гостям (сторінка є, навіть якщо вона ще порожня).
     *
     * @return Builder<Game>|Builder<GtaServer>|Builder<Family>|Builder<Clan>
     */
    public function open(string $kind): Builder
    {
        return match ($kind) {
            'games' => Game::query()->published(),
            'servers' => GtaServer::query()->published(),
            'families' => Family::query()->whereIn('status', Family::WORKING)
                ->where(fn (Builder $q) => $q->whereNull('settings->public->page')->orWhere('settings->public->page', true)),
            'clans' => Clan::query(),
            default => throw new \InvalidArgumentException($kind),
        };
    }

    /**
     * Записи, варті пошуку: мають опис чи справжнє життя, а не саму назву.
     *
     * @return Builder<Game>|Builder<GtaServer>|Builder<Family>|Builder<Clan>
     */
    public function worthy(string $kind): Builder
    {
        $text = fn (Builder $q, string $column) => $q->whereNotNull($column)->where($column, '!=', '');

        return match ($kind) {
            'games' => $this->open($kind)->where(fn (Builder $q) => $q
                ->where(fn (Builder $s) => $text($s, 'details->summary'))
                ->orWhereJsonLength('genres', '>', 0)),
            'servers' => $this->open($kind)->where(fn (Builder $q) => $q
                ->where(fn (Builder $s) => $text($s, 'description'))
                ->orWhere(fn (Builder $s) => $text($s, 'tagline'))
                ->orWhereNotNull('stats_updated_at')
                ->orWhereHas('families', fn (Builder $f) => $f->whereIn('status', Family::WORKING))),
            default => $this->open($kind)->where(fn (Builder $q) => $q
                ->where('members_count', '>=', 2)
                ->orWhere(fn (Builder $s) => $text($s, 'description')->where('members_count', '>', 0))),
        };
    }

    public function isWorthy(string $kind, int $id): bool
    {
        return $this->worthy($kind)->whereKey($id)->exists();
    }

    /** Розділ увімкнено (для людини ще й у її режимі). */
    public function on(string $kind): bool
    {
        return app(ModuleManager::class)->enabled($kind);
    }

    /**
     * Добірки розділу з кількістю записів, найбільші першими.
     *
     * @return list<Collection>
     */
    public function collections(string $kind): array
    {
        if (! $this->on($kind)) {
            return [];
        }
        /** @var list<Collection> $all */
        $all = Cache::remember('seo.collections.'.$kind, self::TTL, fn () => $this->build($kind));
        $modules = app(ModuleManager::class);
        $tags = app(Plugins::class)->on('server_tags');

        return array_values(array_filter($all, fn (array $c) => match ($c['type']) {
            'server' => $modules->enabled('servers'),
            'game' => $modules->enabled('games'),
            'mode', 'region' => $tags,
            default => true,
        }));
    }

    /** @return Collection|null */
    public function collection(string $kind, string $type, string $value): ?array
    {
        foreach ($this->collections($kind) as $collection) {
            if ($collection['type'] === $type && $this->slug($collection) === $value) {
                return $collection;
            }
        }

        return null;
    }

    /**
     * Записи добірки (або всього розділу, якщо $collection === null).
     *
     * @param  Collection|null  $collection
     * @return Builder<Game>|Builder<GtaServer>|Builder<Family>|Builder<Clan>
     */
    public function items(string $kind, ?array $collection = null): Builder
    {
        $query = $this->worthy($kind);
        if ($collection !== null) {
            match ($collection['type']) {
                'genre' => $query->whereJsonContains('genres', $collection['value']),
                'language', 'platform' => $query->where($collection['type'], $collection['value']),
                'client' => $query->where('multiplayer', $collection['value']),
                'mode', 'region' => $query->where('tags->'.$collection['type'], $collection['value']),
                'server' => $query->where('server_id', (int) $collection['value']),
                'game' => $query->where('game_id', (int) $collection['value']),
                default => null,
            };
        }

        return match ($kind) {
            'games' => $query->orderByDesc('popularity')->orderBy('name'),
            'servers' => $query->orderByDesc('is_featured')->orderByRaw('players_online is null')->orderByDesc('players_online')->orderBy('name'),
            default => $query->orderByDesc('members_count')->orderBy('id'),
        };
    }

    /** @param Collection $collection */
    private function slug(array $collection): string
    {
        return Str::afterLast($collection['path'], '/');
    }

    /** @return list<Collection> */
    private function build(string $kind): array
    {
        $rows = match ($kind) {
            'games' => $this->games(),
            'servers' => $this->servers(),
            'families' => $this->grouped('families', 'server_id'),
            default => $this->grouped('clans', 'game_id'),
        };
        $min = $kind === 'games' ? self::MIN_GAMES : self::MIN;
        $rows = array_filter($rows, fn (array $row) => $row['count'] >= $min);
        usort($rows, fn (array $a, array $b) => [$b['count'], $a['title']] <=> [$a['count'], $b['title']]);
        // Дві різні назви з однаковою адресою: лишається більша добірка.
        $seen = [];

        return array_values(array_filter($rows, function (array $row) use (&$seen) {
            if (Str::endsWith($row['path'], '/') || isset($seen[$row['path']])) {
                return false;
            }

            return $seen[$row['path']] = true;
        }));
    }

    /** @return list<Collection> */
    private function games(): array
    {
        $genres = [];
        foreach ($this->worthy('games')->select(['id', 'genres', 'updated_at'])->toBase()->cursor() as $row) {
            foreach (array_unique(array_filter((array) json_decode((string) $row->genres, true), 'is_string')) as $genre) {
                $this->tally($genres, $genre, $row->updated_at);
            }
        }

        return $this->rows('games', 'genre', $genres, fn (string $genre) => ['Ігри жанру «'.$genre.'»', Str::slug($genre, '-', 'uk')]);
    }

    /** @return list<Collection> */
    private function servers(): array
    {
        $groups = ['language' => [], 'client' => [], 'platform' => [], 'mode' => [], 'region' => []];
        foreach ($this->worthy('servers')->get(['id', 'language', 'multiplayer', 'platform', 'tags', 'updated_at']) as $server) {
            if (! $server instanceof GtaServer) {
                continue;
            }
            foreach (['language' => $server->language, 'client' => $server->multiplayer, 'platform' => $server->platform,
                'mode' => $server->tags['mode'] ?? null, 'region' => $server->tags['region'] ?? null] as $type => $value) {
                if (is_string($value) && trim($value) !== '') {
                    $this->tally($groups[$type], $value, $server->updated_at);
                }
            }
        }
        // «Інше» і «власний клієнт» не є темою, за якою шукають.
        unset($groups['client']['other'], $groups['client']['own'], $groups['platform']['pc']);
        $titles = [
            'language' => fn (string $v) => [(GtaServer::LANGUAGES[$v] ?? $v).' сервери GTA', $v],
            'client' => fn (string $v) => ['Сервери GTA на '.(GtaServer::MULTIPLAYERS[$v] ?? $v), $v],
            'platform' => fn (string $v) => ['Мобільні сервери GTA', $v],
            'mode' => fn (string $v) => [['rp' => 'Сервери GTA для рольової гри', 'pvp' => 'Сервери GTA для боїв', 'mixed' => 'Змішані сервери GTA'][$v] ?? 'Сервери GTA: '.$v, $v],
            'region' => fn (string $v) => ['Сервери GTA: '.$v, Str::slug($v, '-', 'uk')],
        ];
        $rows = [];
        foreach ($groups as $type => $values) {
            $rows = [...$rows, ...$this->rows('servers', $type, $values, $titles[$type])];
        }

        return $rows;
    }

    /** @return list<Collection> */
    private function grouped(string $kind, string $column): array
    {
        $values = [];
        foreach ($this->worthy($kind)->whereNotNull($column)->groupBy($column)
            ->select([$column, DB::raw('COUNT(*) as total'), DB::raw('MAX(updated_at) as lastmod')])->toBase()->get() as $row) {
            $values[(string) $row->{$column}] = ['count' => (int) $row->total, 'lastmod' => $row->lastmod !== null ? (string) $row->lastmod : null];
        }
        // Назва й адреса лише з відкритих серверів та ігор.
        $parents = $this->open($kind === 'families' ? 'servers' : 'games')->whereIn('id', array_keys($values))->get(['id', 'slug', 'name'])->keyBy('id');
        $values = array_filter($values, fn ($id) => $parents->has((int) $id), ARRAY_FILTER_USE_KEY);

        return $this->rows($kind, $kind === 'families' ? 'server' : 'game', $values, fn (string $id) => [
            ($kind === 'families' ? 'Сім’ї сервера ' : 'Клани у грі ').$parents[(int) $id]->name, (string) $parents[(int) $id]->slug,
        ]);
    }

    /**
     * @param  array<string, array{count: int, lastmod: string|null}>  $values
     */
    private function tally(array &$values, string $key, mixed $updated): void
    {
        $lastmod = $updated !== null ? (string) $updated : null;
        $values[$key] ??= ['count' => 0, 'lastmod' => null];
        $values[$key]['count']++;
        $values[$key]['lastmod'] = max($values[$key]['lastmod'], $lastmod);
    }

    /**
     * @param  array<array-key, array{count: int, lastmod: string|null}>  $values
     * @param  callable(string): array{0: string, 1: string}  $name  назва й остання частина адреси
     * @return list<Collection>
     */
    private function rows(string $kind, string $type, array $values, callable $name): array
    {
        $rows = [];
        foreach ($values as $value => $info) {
            [$title, $slug] = $name((string) $value);
            $rows[] = [
                'kind' => $kind, 'type' => $type, 'value' => (string) $value, 'title' => $title,
                'path' => '/'.$kind.'/'.$type.'/'.$slug,
                'count' => $info['count'],
                'lastmod' => $info['lastmod'] !== null ? Carbon::parse($info['lastmod'])->toAtomString() : null,
            ];
        }

        return $rows;
    }
}
