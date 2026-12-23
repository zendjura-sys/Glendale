<?php

namespace App\Services\Cards;

use App\Models\User;
use App\Notifications\CardGifted;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use stdClass;

/**
 * Колекційні картки: ігри каталогу й персонажі аніме, фільмів і серіалів. Ранг — за популярністю
 * в межах свого виду (16 рангів від N до U). Раз на добу безкоштовний набір; дублікати
 * розбираються на кристали, з кристалів можна створити картку, якої бракує.
 * Ключ картки: g12 — гра #12, c5 — персонаж #5.
 */
class CardCollection
{
    /** Ранги від найнижчого до найвищого. */
    public const RARITIES = ['N', 'G', 'F', 'E', 'D', 'C', 'B', 'A', 'R', 'SR', 'SSR', 'S', 'SS', 'SSS', 'EX', 'U'];

    /** Частка каталогу (від найпопулярніших), що отримує ранг — від U вниз; решта — N. */
    public const SHARE = [
        'U' => 0.01, 'EX' => 0.015, 'SSS' => 0.02, 'SS' => 0.025, 'S' => 0.03, 'SSR' => 0.04, 'SR' => 0.05, 'R' => 0.07,
        'A' => 0.08, 'B' => 0.09, 'C' => 0.1, 'D' => 0.1, 'E' => 0.1, 'F' => 0.09, 'G' => 0.08,
    ];

    /** Шанс рангу в наборі, у тисячних (сума 1000). */
    public const DROP = [
        'N' => 200, 'G' => 160, 'F' => 140, 'E' => 120, 'D' => 100, 'C' => 80, 'B' => 60, 'A' => 45,
        'R' => 35, 'SR' => 25, 'SSR' => 15, 'S' => 9, 'SS' => 5, 'SSS' => 3, 'EX' => 2, 'U' => 1,
    ];

    /** Тематичні набори, до яких ШІ відносить картки. */
    public const THEMES = [
        'Фентезі', 'Меха', 'Супергерої', 'Круті хлопці', 'Кіберпанк', 'Магія й чаклунство', 'Ніндзя й самураї',
        'Космос', 'Жахи', 'Мілітарі', 'Лиходії', 'Милі й кумедні', 'Детективи', 'Спорт і гонки', 'Виживання',
        'Стратегії', 'Шутери', 'Романтика', 'Пригоди', 'Інше',
    ];

    public const PACK_SIZE = 3;

    public const SHOWCASE_MAX = 5;

    /** Скільки карток альбому віддає один запит і межа для повторного завантаження вже відкритого. */
    public const PAGE = 60;

    public const PAGE_MAX = 300;

    public function __construct(private readonly CardCatalog $catalog) {}

    /** Кристали за розщеплену картку рангу: від 1 (N) до 10 000 (U), рівномірно за рангами. */
    public function dust(string $rarity): int
    {
        $i = array_search($rarity, self::RARITIES, true);

        return (int) round(10000 ** (($i === false ? 0 : $i) / (count(self::RARITIES) - 1)));
    }

    /** Ціна створення картки рангу з кристалів. */
    public function craftCost(string $rarity): int
    {
        return $this->dust($rarity) * 10;
    }

    /** Кожні 10 кристалів додають 0,01% шансу на вищий ранг; межа — +50%. */
    public const BOOST_CAP = 50000;

    /**
     * Ваги рангів у стотисячних з урахуванням кристалів: шанс забирається з нижчих рангів
     * (від N угору) і пропорційно додається рангам від R до U.
     *
     * @return array<string, int>
     */
    public function weights(int $crystals = 0): array
    {
        $w = array_map(fn (int $p) => $p * 100, self::DROP);
        $boost = min(max(0, $crystals), self::BOOST_CAP);
        if ($boost === 0) {
            return $w;
        }
        $high = array_slice(self::RARITIES, array_search('R', self::RARITIES, true));
        $take = $boost;
        foreach (self::RARITIES as $r) {
            if ($take <= 0 || in_array($r, $high, true)) {
                break;
            }
            $cut = min($w[$r], $take);
            $w[$r] -= $cut;
            $take -= $cut;
        }
        $given = $boost - $take;
        $highTotal = array_sum(array_intersect_key($w, array_flip($high)));
        foreach ($high as $r) {
            $w[$r] += (int) round($given * $w[$r] / max(1, $highTotal));
        }

        return $w;
    }

    /** Шанс рангу R і вище у відсотках (для повзунка кристалів). */
    public function highChance(int $crystals): float
    {
        $w = $this->weights($crystals);
        $high = array_slice(self::RARITIES, array_search('R', self::RARITIES, true));

        return round(array_sum(array_intersect_key($w, array_flip($high))) / max(1, array_sum($w)) * 100, 2);
    }

    public function packSize(User $user): int
    {
        return self::PACK_SIZE + ($user->isPlus() ? 1 : 0);
    }

    /** Скинути очікування набору (бонус календаря входу): наступний набір можна відкрити одразу. */
    public function grantPack(User $user): void
    {
        DB::table('card_wallets')->upsert(
            [['user_id' => $user->id, 'pack_at' => null, 'shards' => 0, 'packs_opened' => 0, 'created_at' => now(), 'updated_at' => now()]],
            ['user_id'],
            ['pack_at' => null, 'updated_at' => now()],
        );
    }

    /** Коли можна відкрити наступний безкоштовний набір (null — вже можна). */
    public function nextPackAt(User $user): ?string
    {
        $at = DB::table('card_wallets')->where('user_id', $user->id)->value('pack_at');
        if (! $at) {
            return null;
        }
        $next = now()->parse($at)->addDay();

        return $next->isFuture() ? $next->toIso8601String() : null;
    }

    /**
     * Відкрити щоденний набір: випадкові картки з урахуванням шансів рангу.
     *
     * @return list<array<string, mixed>>
     */
    public function openPack(User $user, int $crystals = 0): array
    {
        if (! $this->catalog->query()->exists()) {
            throw ValidationException::withMessages(['pack' => 'Каталог карток поки порожній.']);
        }

        return DB::transaction(function () use ($user, $crystals) {
            $wallet = DB::table('card_wallets')->where('user_id', $user->id)->lockForUpdate()->first();
            if ($wallet && $wallet->pack_at && now()->parse($wallet->pack_at)->addDay()->isFuture()) {
                throw ValidationException::withMessages(['pack' => 'Наступний набір буде доступний пізніше.']);
            }
            $this->spendCrystals($user, $crystals);
            $drawn = [];
            for ($i = 0; $i < $this->packSize($user); $i++) {
                $drawn[] = $this->give($user, $this->draw(null, $crystals));
            }
            DB::table('card_wallets')->upsert(
                [['user_id' => $user->id, 'pack_at' => now(), 'packs_opened' => 1, 'shards' => 0, 'created_at' => now(), 'updated_at' => now()]],
                ['user_id'],
                ['pack_at' => now(), 'packs_opened' => DB::raw('card_wallets.packs_opened + 1'), 'updated_at' => now()],
            );
            Log::info('cards: pack opened', ['user' => $user->id, 'cards' => array_column($drawn, 'key')]);

            return $drawn;
        });
    }

    private function rollRarity(int $crystals = 0): string
    {
        $weights = $this->weights($crystals);
        $roll = random_int(1, array_sum($weights));
        foreach (array_reverse($weights, true) as $rarity => $chance) {
            if ($roll <= $chance) {
                return $rarity;
            }
            $roll -= $chance;
        }

        return 'N';
    }

    /**
     * Випадкова картка з урахуванням рангу й кристалів. Випав ранг, якого в наборі немає, —
     * найближчий нижчий, потім вищий.
     *
     * @param  (Closure(Builder): mixed)|null  $pool  умова набору; null — увесь каталог
     * @return array<string, mixed>
     */
    public function draw(?Closure $pool = null, int $crystals = 0): array
    {
        $query = fn () => $this->catalog->query()->when($pool !== null, $pool ?? fn () => null);
        $levels = array_map(intval(...), $query()->distinct()->pluck('c.level')->all());
        $want = (int) array_search($this->rollRarity($crystals), self::RARITIES, true);
        $lower = array_filter($levels, fn (int $l) => $l <= $want);
        $level = $lower !== [] ? max($lower) : min($levels ?: [0]);
        $count = $query()->where('c.level', $level)->count();
        abort_if($count === 0, 404);

        return $this->catalog->present($query()->where('c.level', $level)->orderBy('c.id')->offset(random_int(0, $count - 1))->limit(1)->get()->firstOrFail());
    }

    /** Списати кристали (у транзакції виклику). */
    public function spendCrystals(User $user, int $crystals): void
    {
        if ($crystals <= 0) {
            return;
        }
        $have = (int) DB::table('card_wallets')->where('user_id', $user->id)->lockForUpdate()->value('shards');
        if ($crystals > $have || $crystals > self::BOOST_CAP) {
            throw ValidationException::withMessages(['crystals' => 'Стільки кристалів немає.']);
        }
        DB::table('card_wallets')->where('user_id', $user->id)->decrement('shards', $crystals);
    }

    /**
     * Додати картку людині: нова чи дублікат і скільки кристалів дасть розщеплення.
     *
     * @param  array<string, mixed>  $card
     * @return array<string, mixed>
     */
    public function give(User $user, array $card): array
    {
        $copies = (int) DB::table('user_cards')->where('user_id', $user->id)->where('card_key', $card['key'])->value('copies');
        DB::table('user_cards')->upsert(
            [['user_id' => $user->id, 'card_key' => $card['key'], 'game_id' => $card['game_id'], 'copies' => 1, 'created_at' => now(), 'updated_at' => now()]],
            ['user_id', 'card_key'],
            ['copies' => DB::raw('user_cards.copies + 1'), 'updated_at' => now()],
        );

        return [...$card, 'new' => $copies === 0, 'copies' => $copies + 1, 'dust' => $this->dust((string) $card['rarity'])];
    }

    /** Розщепити копії картки на кристали (одна лишається, якщо keepOne). Повертає кристали. */
    public function split(User $user, string $key, int $count, bool $keepOne = true): int
    {
        $card = $this->catalog->find($key);
        abort_unless($card !== null, 404);

        return DB::transaction(function () use ($user, $card, $count, $keepOne) {
            $row = DB::table('user_cards')->where('user_id', $user->id)->where('card_key', $card['key'])->lockForUpdate()->first(['id', 'copies']);
            $max = $row ? (int) $row->copies - ($keepOne ? 1 : 0) : 0;
            $count = min(max(1, $count), $max);
            if ($count <= 0) {
                throw ValidationException::withMessages(['card' => 'Розщепити можна лише дублікати.']);
            }
            DB::table('user_cards')->where('id', $row->id)->update(['copies' => $row->copies - $count, 'showcase' => $row->copies - $count > 0 ? DB::raw('showcase') : false, 'updated_at' => now()]);
            if ($row->copies - $count <= 0) {
                DB::table('user_cards')->where('id', $row->id)->delete();
            }
            $gain = $count * $this->dust($card['rarity']);
            $this->addShards($user, $gain);
            Log::info('cards: split', ['user' => $user->id, 'card' => $card['key'], 'count' => $count, 'crystals' => $gain]);

            return $gain;
        });
    }

    /** Подарувати другові один дублікат. */
    public function gift(User $user, string $key, User $friend): void
    {
        $card = $this->catalog->find($key);
        abort_unless($card !== null, 404);
        abort_if($friend->id === $user->id, 422);
        DB::transaction(function () use ($user, $card, $friend) {
            $row = DB::table('user_cards')->where('user_id', $user->id)->where('card_key', $card['key'])->lockForUpdate()->first(['id', 'copies']);
            if (! $row || $row->copies < 2) {
                throw ValidationException::withMessages(['card' => 'Подарувати можна лише дублікат — одна картка лишається у вас.']);
            }
            DB::table('user_cards')->where('id', $row->id)->decrement('copies');
            $this->give($friend, $card);
        });
        $friend->notify(new CardGifted($user, (string) $card['name'], (string) $card['rarity']));
        Log::info('cards: gift', ['from' => $user->id, 'to' => $friend->id, 'card' => $card['key']]);
    }

    /** Розібрати всі дублікати (лишається по одній картці). Повертає отримані кристали. */
    public function dustDuplicates(User $user): int
    {
        return DB::transaction(function () use ($user) {
            $rows = DB::table('user_cards')->where('user_id', $user->id)->where('copies', '>', 1)->lockForUpdate()->get(['id', 'card_key', 'copies']);
            $levels = $this->owned($user)->where('u.copies', '>', 1)->pluck('c.level', 'u.card_key');
            $gain = 0;
            foreach ($rows as $row) {
                $gain += ((int) $row->copies - 1) * $this->dust(self::RARITIES[(int) ($levels[$row->card_key] ?? 0)]);
            }
            if ($gain > 0) {
                DB::table('user_cards')->whereIn('id', $rows->pluck('id'))->update(['copies' => 1, 'updated_at' => now()]);
                $this->addShards($user, $gain);
            }

            return $gain;
        });
    }

    /** Створити картку з кристалів (лише якої ще немає). */
    public function craft(User $user, string $key): void
    {
        $card = $this->catalog->find($key);
        abort_unless($card !== null, 404);
        DB::transaction(function () use ($user, $card) {
            $shards = (int) DB::table('card_wallets')->where('user_id', $user->id)->lockForUpdate()->value('shards');
            $cost = $this->craftCost($card['rarity']);
            if (DB::table('user_cards')->where('user_id', $user->id)->where('card_key', $card['key'])->exists()) {
                throw ValidationException::withMessages(['card' => 'Ця картка вже є у вашій колекції.']);
            }
            if ($shards < $cost) {
                throw ValidationException::withMessages(['card' => 'Бракує кристалів.']);
            }
            DB::table('card_wallets')->where('user_id', $user->id)->decrement('shards', $cost);
            DB::table('user_cards')->insert(['user_id' => $user->id, 'card_key' => $card['key'], 'game_id' => $card['game_id'], 'copies' => 1, 'created_at' => now(), 'updated_at' => now()]);
        });
    }

    /** Вітрина профілю: до трьох карток. */
    public function toggleShowcase(User $user, string $key): void
    {
        $row = DB::table('user_cards')->where('user_id', $user->id)->where('card_key', $key)->first(['id', 'showcase']);
        abort_unless($row !== null, 404);
        if (! $row->showcase && DB::table('user_cards')->where('user_id', $user->id)->where('showcase', true)->count() >= self::SHOWCASE_MAX) {
            throw ValidationException::withMessages(['card' => 'На вітрині вже п’ять карток — спершу приберіть одну.']);
        }
        DB::table('user_cards')->where('id', $row->id)->update(['showcase' => ! $row->showcase, 'updated_at' => now()]);
    }

    public function addShards(User $user, int $amount): void
    {
        // Гаманця ще немає — створюємо порожній, далі атомарно додаємо кристали.
        DB::table('card_wallets')->insertOrIgnore(['user_id' => $user->id, 'shards' => 0, 'packs_opened' => 0, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('card_wallets')->where('user_id', $user->id)->increment('shards', $amount, ['updated_at' => now()]);
    }

    /** Картки людини разом із каталогом. */
    private function owned(User $user): Builder
    {
        return $this->catalog->query()->join('user_cards as u', 'u.card_key', '=', 'c.card_key')->where('u.user_id', $user->id);
    }

    /**
     * Сторінка альбому: картки з позначкою «скільки копій у людини».
     *
     * @param  array{theme?: string|null, kind?: string|null, set?: string|null, have?: string|null, after?: int|null, limit?: int|null}  $filter
     * @return array{cards: list<array<string, mixed>>, next: int|null}
     */
    public function page(User $user, array $filter = []): array
    {
        $limit = min(self::PAGE_MAX, max(1, (int) ($filter['limit'] ?? self::PAGE)));
        $have = $filter['have'] ?? null;
        $rows = $this->catalog->query()
            ->leftJoin('user_cards as u', fn (JoinClause $j) => $j->on('u.card_key', '=', 'c.card_key')->where('u.user_id', $user->id))
            ->when($filter['theme'] ?? null, fn (Builder $q, string $theme) => $q->where('c.theme', $theme))
            ->when($filter['kind'] ?? null, fn (Builder $q, string $kind) => $q->where('c.kind', $kind))
            ->when($filter['set'] ?? null, fn (Builder $q, string $set) => $q->where('c.set_name', $set))
            ->when($have === 'owned', fn (Builder $q) => $q->whereNotNull('u.id'))
            ->when($have === 'missing', fn (Builder $q) => $q->whereNull('u.id'))
            ->when(isset($filter['after']), fn (Builder $q) => $q->where('c.position', '>', (int) ($filter['after'] ?? 0)))
            ->orderBy('c.position')->limit($limit + 1)->get(['c.*', 'u.copies', 'u.showcase']);
        $more = $rows->count() > $limit;
        $rows = $rows->take($limit);

        return ['cards' => array_values($rows->map(fn (stdClass $r) => $this->mine($r))->all()), 'next' => $more ? (int) $rows->last()->position : null];
    }

    /** @return array<string, mixed> */
    private function mine(stdClass $row): array
    {
        return [...$this->catalog->present($row), 'copies' => (int) ($row->copies ?? 0), 'showcase' => (bool) ($row->showcase ?? false)];
    }

    /**
     * Альбом людини: перша сторінка карток, набори й теми з прогресом.
     *
     * @param  array{theme?: string|null, kind?: string|null, set?: string|null, have?: string|null, after?: int|null, limit?: int|null}  $filter
     * @return array<string, mixed>
     */
    public function album(User $user, array $filter = []): array
    {
        $summary = $this->catalog->summary();
        $wallet = DB::table('card_wallets')->where('user_id', $user->id)->first();
        $counts = $this->owned($user)->selectRaw('count(*) as owned, coalesce(sum(u.copies - 1), 0) as duplicates')->first();
        $bySet = [];
        foreach ($this->owned($user)->groupBy('c.kind', 'c.set_name')->selectRaw('c.kind, c.set_name, count(*) as owned')->get() as $row) {
            $bySet[$row->kind.'|'.$row->set_name] = (int) $row->owned;
        }
        $byTheme = $this->owned($user)->whereNotNull('c.theme')->groupBy('c.theme')->selectRaw('c.theme, count(*) as owned')->pluck('owned', 'theme');
        $covers = DB::table('user_cards')->where('user_id', $user->id)
            ->whereIn('card_key', array_filter(array_map(fn (array $t) => $t['cover']['key'] ?? null, $summary['themes'])))->pluck('copies', 'card_key');

        return [
            ...$this->page($user, $filter),
            'total' => $summary['total'],
            'owned' => (int) ($counts->owned ?? 0),
            // Три найрідкісніші картки людини — для шапки.
            'top' => array_values($this->owned($user)->orderByDesc('c.level')->orderBy('c.position')->limit(3)->get(['c.*', 'u.copies', 'u.showcase'])->map(fn (stdClass $r) => $this->mine($r))->all()),
            'kinds' => $summary['kinds'],
            'sets' => array_map(fn (array $s) => [...$s, 'owned' => $bySet[$s['kind'].'|'.$s['name']] ?? 0], $summary['sets']),
            'shards' => (int) ($wallet->shards ?? 0),
            'packs_opened' => (int) ($wallet->packs_opened ?? 0),
            'next_pack_at' => $this->nextPackAt($user),
            'pack_size' => $this->packSize($user),
            'duplicates' => (int) ($counts->duplicates ?? 0),
            'ranks' => array_map(fn (string $r) => ['rank' => $r, 'drop' => self::DROP[$r] / 10, 'dust' => $this->dust($r), 'craft' => $this->craftCost($r)], self::RARITIES),
            'base_high' => $this->highChance(0),
            // Колекції за темами (від ШІ): прогрес і найрідкісніша картка набору для обкладинки.
            'collections' => array_map(fn (array $t) => [
                ...$t,
                'owned' => (int) ($byTheme[$t['name']] ?? 0),
                'cover' => $t['cover'] ? [...$t['cover'], 'copies' => (int) ($covers[$t['cover']['key']] ?? 0)] : null,
            ], $summary['themes']),
        ];
    }

    /**
     * Вітрина для профілю: обрані вручну, далі — найрідкісніші до п'яти, і скільки зібрано.
     *
     * @return array{cards: list<array<string, mixed>>, owned: int, total: int}|null
     */
    public function showcase(User $user): ?array
    {
        $owned = DB::table('user_cards')->where('user_id', $user->id)->count();
        if ($owned === 0) {
            return null;
        }
        $rows = $this->owned($user)->orderByDesc('u.showcase')->orderByDesc('c.level')->orderBy('c.position')->limit(self::SHOWCASE_MAX)->get(['c.*']);

        return [
            'cards' => array_values($rows->map(fn (stdClass $r) => $this->catalog->present($r))->all()),
            'owned' => $owned,
            'total' => $this->catalog->summary()['total'],
        ];
    }
}
