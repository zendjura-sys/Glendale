<?php

namespace App\Services\Cards;

use App\Jobs\RefreshCardCatalog;
use App\Models\CardCharacter;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use stdClass;

/**
 * Каталог колекційних карток у таблиці card_catalog: ігри й персонажі з рангом, набором і темою.
 * Їх десятки тисяч, тож усе шукає й рахує база — цілий каталог у пам'ять не завантажуємо ніколи.
 *
 * @phpstan-type Card array{key: string, kind: string, name: string, cover: string|null, rarity: string, movie_id: int|null, game_id: int|null, set: string, theme: string|null, href: string|null}
 * @phpstan-type Summary array{total: int, kinds: list<string>, sets: list<array{kind: string, name: string, total: int}>, themes: list<array{name: string, total: int, cover: Card|null}>}
 */
class CardCatalog
{
    private const CHUNK = 500;

    /** Скільки найбільших наборів кожного виду показує альбом. */
    private const SETS = 24;

    private bool $checked = false;

    public function query(): Builder
    {
        if (! $this->checked) {
            $this->checked = true;
            // Порожньо лише після першого встановлення: збираємо одразу, далі — у черзі.
            if (! DB::table('card_catalog')->exists()) {
                $this->rebuild();
            }
        }

        return DB::table('card_catalog as c');
    }

    /** @return Card|null */
    public function find(string $key): ?array
    {
        $row = $this->query()->where('c.card_key', $key)->first();

        return $row ? $this->present($row) : null;
    }

    /** @return Card */
    public function present(stdClass $row): array
    {
        return [
            'key' => (string) $row->card_key,
            'kind' => (string) $row->kind,
            'name' => (string) $row->name,
            'cover' => $row->cover,
            'rarity' => CardCollection::RARITIES[(int) $row->level] ?? 'N',
            'movie_id' => $row->movie_id === null ? null : (int) $row->movie_id,
            'game_id' => $row->game_id === null ? null : (int) $row->game_id,
            'set' => (string) $row->set_name,
            'theme' => $row->theme,
            'href' => $row->href,
        ];
    }

    /** Персонажі, ранги чи теми змінилися: перезібрати каталог трохи згодом, одним разом. */
    public function changed(): void
    {
        RefreshCardCatalog::dispatch()->delay(now()->addMinutes(3));
    }

    /** Рішення персоналу щодо персонажа видно одразу, не чекаючи збірки. */
    public function applied(CardCharacter $character): void
    {
        $row = DB::table('card_catalog')->where('card_key', 'c'.$character->id);
        if ($character->is_hidden) {
            $row->delete();
        } elseif ($character->manual_rank !== null) {
            $row->update(['level' => $this->level($character->manual_rank)]);
        }
        Cache::forget('cards.summary');
        $this->changed();
    }

    /** @param  array<string, string>  $themes  ключ картки → тема */
    public function themed(array $themes): void
    {
        foreach ($themes as $key => $theme) {
            DB::table('card_catalog')->where('card_key', $key)->update(['theme' => $theme]);
        }
        Cache::forget('cards.summary');
    }

    /**
     * Підсумки каталогу, однакові для всіх людей.
     *
     * @return Summary
     */
    public function summary(): array
    {
        $this->query();

        return Cache::remember('cards.summary', now()->addDay(), function () {
            $kinds = array_map(strval(...), array_values(DB::table('card_catalog')->groupBy('kind')->orderByRaw('min(position)')->pluck('kind')->all()));
            $sets = [];
            foreach ($kinds as $kind) {
                $rows = DB::table('card_catalog')->where('kind', $kind)->groupBy('set_name')->selectRaw('set_name, count(*) as total')
                    ->orderByDesc('total')->orderBy('set_name')->limit(self::SETS)->get();
                foreach ($rows as $row) {
                    $sets[] = ['kind' => $kind, 'name' => (string) $row->set_name, 'total' => (int) $row->total];
                }
            }
            usort($sets, fn (array $a, array $b) => $b['total'] <=> $a['total']);
            $themes = [];
            foreach (DB::table('card_catalog')->whereNotNull('theme')->groupBy('theme')->selectRaw('theme, count(*) as total')->orderByDesc('total')->get() as $row) {
                // Обкладинка теми — найрідкісніша картка.
                $top = DB::table('card_catalog')->where('theme', $row->theme)->orderByDesc('level')->orderBy('position')->first();
                $themes[] = ['name' => (string) $row->theme, 'total' => (int) $row->total, 'cover' => $top ? $this->present($top) : null];
            }

            return ['total' => DB::table('card_catalog')->count(), 'kinds' => $kinds, 'sets' => $sets, 'themes' => $themes];
        });
    }

    /** Зібрати каталог заново частинами; наявні рядки оновлюються на місці, зайві прибираються в кінці. */
    public function rebuild(): void
    {
        $lock = Cache::lock('cards.rebuild', 600);
        if (! $lock->get()) {
            return;
        }
        try {
            $batch = Str::random(12);
            $position = $this->games($batch);
            $this->characters($batch, $position);
            DB::table('card_catalog')->where('batch', '!=', $batch)->delete();
            Cache::forget('cards.summary');
        } finally {
            $lock->release();
        }
    }

    private function games(string $batch): int
    {
        $ids = DB::table('games')->where('is_published', true)->orderByDesc('popularity')->orderBy('id')->pluck('id')->all();
        $total = count($ids);
        foreach (array_chunk($ids, self::CHUNK, true) as $chunk) {
            $games = DB::table('games')->whereIn('id', $chunk)->get(['id', 'slug', 'name', 'cover', 'genres'])->keyBy('id');
            $rows = [];
            foreach ($chunk as $i => $id) {
                if (! $g = $games->get($id)) {
                    continue;
                }
                $genres = json_decode((string) $g->genres, true);
                $rows[] = [
                    'card_key' => 'g'.$id, 'kind' => 'game', 'name' => $g->name, 'cover' => $g->cover,
                    'level' => $this->levelAt($i, $total), 'position' => $i, 'movie_id' => null, 'game_id' => $id,
                    'set_name' => (string) (is_array($genres) ? ($genres[0] ?? 'Інше') : 'Інше'), 'href' => '/games/'.$g->slug, 'batch' => $batch,
                ];
            }
            $this->write($rows);
        }

        return $total;
    }

    private function characters(string $batch, int $offset): void
    {
        // Популярність персонажа: роль × глядачі тайтлу (для ігор — популярність гри / 100).
        // Спершу лише номери в потрібному порядку, самі картки — частинами.
        $ids = DB::table('card_characters as c')
            ->leftJoin('movies as m', 'm.id', '=', 'c.movie_id')
            ->leftJoin('games as g', 'g.id', '=', 'c.game_id')
            ->where('c.is_hidden', false)
            ->where(fn ($q) => $q->where('m.is_published', true)->orWhere('g.is_published', true))
            ->orderByRaw('c.popularity * (1 + COALESCE(m.watchers_count, FLOOR(COALESCE(g.popularity, 0) / 100))) DESC')
            ->orderBy('c.id')->pluck('c.id')->all();
        $total = count($ids);
        $disk = Storage::disk('public');
        foreach (array_chunk($ids, self::CHUNK, true) as $chunk) {
            $found = DB::table('card_characters as c')
                ->leftJoin('movies as m', 'm.id', '=', 'c.movie_id')
                ->leftJoin('games as g', 'g.id', '=', 'c.game_id')
                ->whereIn('c.id', $chunk)->get([
                    'c.id', 'c.name', 'c.image_url', 'c.movie_id', 'c.game_id', 'c.ai_rank', 'c.manual_rank',
                    'm.slug as movie_slug', 'm.title as movie_title', 'm.type as movie_type', 'm.poster_url', 'm.poster_path',
                    'g.slug as game_slug', 'g.name as game_name', 'g.cover as game_cover',
                ])->keyBy('id');
            $rows = [];
            foreach ($chunk as $i => $id) {
                if (! $c = $found->get($id)) {
                    continue;
                }
                // Ранг: вручну від персоналу → оцінка ІІ («чим крутіший персонаж — тим крутіша картка») → за популярністю.
                $rank = $c->manual_rank ?: $c->ai_rank;
                $game = $c->game_id !== null && $c->game_slug !== null;
                $rows[] = [
                    'card_key' => 'c'.$id,
                    'kind' => $game ? 'game' : (in_array($c->movie_type, ['anime', 'serial'], true) ? $c->movie_type : 'movie'),
                    'name' => $c->name,
                    'cover' => $c->image_url ?: ($game ? $c->game_cover : ($c->poster_path ? $disk->url($c->poster_path) : $c->poster_url)),
                    'level' => $rank ? $this->level($rank) : $this->levelAt($i, $total),
                    'position' => $offset + $i,
                    'movie_id' => $game ? null : $c->movie_id,
                    'game_id' => $game ? $c->game_id : null,
                    'set_name' => (string) ($game ? $c->game_name : $c->movie_title),
                    'href' => $game ? '/games/'.$c->game_slug : '/cinema/'.$c->movie_slug,
                    'batch' => $batch,
                ];
            }
            $this->write($rows);
        }
    }

    /** @param  list<array<string, mixed>>  $rows */
    private function write(array $rows): void
    {
        if ($rows === []) {
            return;
        }
        $themes = DB::table('card_themes')->whereIn('card_key', array_column($rows, 'card_key'))->pluck('theme', 'card_key');
        $rows = array_map(fn (array $row) => [...$row, 'theme' => $themes[$row['card_key']] ?? null], $rows);
        DB::table('card_catalog')->upsert($rows, ['card_key'], ['kind', 'name', 'cover', 'level', 'position', 'movie_id', 'game_id', 'set_name', 'theme', 'href', 'batch']);
    }

    private function level(string $rarity): int
    {
        return (int) array_search($rarity, CardCollection::RARITIES, true);
    }

    /** Ранг за місцем у списку популярності. */
    private function levelAt(int $index, int $total): int
    {
        // Найпопулярніша картка виду завжди має найвищий ранг.
        if ($index === 0) {
            return $this->level('U');
        }
        $share = $index / max(1, $total);
        $edge = 0.0;
        foreach (CardCollection::SHARE as $rarity => $part) {
            $edge += $part;
            if ($share < $edge) {
                return $this->level($rarity);
            }
        }

        return 0;
    }
}
