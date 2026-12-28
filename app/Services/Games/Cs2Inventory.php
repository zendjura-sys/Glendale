<?php

namespace App\Services\Games;

use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Вітрина інвентарю CS2: публічний інвентар Steam (steamcommunity.com/inventory) і ціни Steam Market.
 * Інвентар кешується на 6 год, ціна предмета — на добу для всіх (Steam жорстко обмежує priceoverview);
 * за один показ дізнаємося ціну не більше [PRICE_BATCH] нових предметів — решта підтягнеться згодом.
 */
class Cs2Inventory
{
    public const APP = 730;

    private const PRICE_BATCH = 12;

    /** Гривня в Steam Market. */
    private const CURRENCY = 18;

    /** Людина сховала вітрину зі сторінки. */
    public static function hidden(User $user): bool
    {
        return (bool) $user->pref('cs2_inventory_hidden', false);
    }

    /**
     * @return array{items: list<array<string, mixed>>, count: int, total: float|null, priced: int, currency: string}|null
     */
    public function forUser(User $user, int $top = 12): ?array
    {
        if ($user->steam_id === null) {
            return null;
        }
        $steamId = (string) $user->steam_id;
        $items = Cache::get("cs2.inv.{$steamId}");
        if (! is_array($items)) {
            $items = $this->fetch($steamId) ?? [];
            Cache::put("cs2.inv.{$steamId}", $items, $items === [] ? now()->addMinutes(30) : now()->addHours(6));
        }
        if ($items === []) {
            return null;
        }

        $budget = self::PRICE_BATCH;
        $total = 0.0;
        $priced = 0;
        foreach ($items as $i => $item) {
            $price = $item['marketable'] ? $this->price((string) $item['hash'], $budget) : null;
            $items[$i]['price'] = $price;
            if ($price !== null) {
                $total += $price * (int) $item['count'];
                $priced++;
            }
        }
        usort($items, fn (array $a, array $b) => [$b['price'] ?? -1, $b['rarity_rank']] <=> [$a['price'] ?? -1, $a['rarity_rank']]);

        $shown = [];
        foreach (array_slice($items, 0, $top) as $item) {
            unset($item['hash'], $item['marketable'], $item['rarity_rank']);
            $shown[] = $item;
        }

        return [
            'items' => $shown,
            'count' => (int) array_sum(array_column($items, 'count')),
            'total' => $priced > 0 ? round($total, 2) : null,
            'priced' => $priced,
            'currency' => 'UAH',
        ];
    }

    /**
     * Предмети інвентарю, згруповані за назвою (однакові скіни — один рядок з кількістю).
     *
     * @return list<array<string, mixed>>|null
     */
    private function fetch(string $steamId): ?array
    {
        try {
            $r = Http::acceptJson()->timeout(10)->get('https://steamcommunity.com/inventory/'.rawurlencode($steamId).'/'.self::APP.'/2', ['l' => 'ukrainian', 'count' => 2000]);
        } catch (Throwable) {
            return null;
        }
        if (! $r->ok() || ! is_array($r->json('descriptions'))) {
            return null;
        }
        $counts = [];
        foreach ((array) $r->json('assets', []) as $asset) {
            if (is_array($asset)) {
                $k = ($asset['classid'] ?? '').'_'.($asset['instanceid'] ?? '');
                $counts[$k] = ($counts[$k] ?? 0) + max(1, (int) ($asset['amount'] ?? 1));
            }
        }
        $grouped = [];
        foreach ((array) $r->json('descriptions') as $d) {
            if (! is_array($d) || ! isset($d['market_hash_name'])) {
                continue;
            }
            $hash = (string) $d['market_hash_name'];
            $count = $counts[($d['classid'] ?? '').'_'.($d['instanceid'] ?? '')] ?? 1;
            if (isset($grouped[$hash])) {
                $grouped[$hash]['count'] += $count;

                continue;
            }
            $rarity = $this->tag($d, 'Rarity');
            $grouped[$hash] = [
                'name' => (string) ($d['name'] ?? $hash),
                'hash' => $hash,
                'type' => isset($d['type']) ? (string) $d['type'] : null,
                'rarity' => $rarity['name'] ?? null,
                'color' => isset($rarity['color']) ? '#'.$rarity['color'] : (isset($d['name_color']) ? '#'.$d['name_color'] : null),
                'rarity_rank' => $this->rank($rarity['internal'] ?? ''),
                'image' => isset($d['icon_url']) ? 'https://community.akamai.steamstatic.com/economy/image/'.$d['icon_url'].'/256fx256f' : null,
                'marketable' => (bool) ($d['marketable'] ?? false),
                'count' => $count,
                'url' => 'https://steamcommunity.com/market/listings/'.self::APP.'/'.rawurlencode($hash),
            ];
        }

        return array_values($grouped);
    }

    /** Ціна з кешу або (поки є бюджет) — зі Steam Market. */
    private function price(string $hash, int &$budget): ?float
    {
        $key = 'cs2.price.'.md5($hash);
        $cached = Cache::get($key);
        if ($cached !== null) {
            return $cached === false ? null : (float) $cached;
        }
        if ($budget <= 0) {
            return null;
        }
        $budget--;
        try {
            $r = Http::acceptJson()->timeout(6)->get('https://steamcommunity.com/market/priceoverview/', ['appid' => self::APP, 'currency' => self::CURRENCY, 'market_hash_name' => $hash]);
            $raw = $r->ok() ? ($r->json('lowest_price') ?? $r->json('median_price')) : null;
        } catch (Throwable) {
            $raw = null;
        }
        $value = is_string($raw) ? self::parsePrice($raw) : null;
        Cache::put($key, $value ?? false, now()->addDay());

        return $value;
    }

    /** «1 234,56₴» → 1234.56 */
    public static function parsePrice(string $raw): ?float
    {
        $clean = preg_replace('/[^\d,.]/u', '', $raw) ?? '';
        if ($clean === '') {
            return null;
        }
        if (str_contains($clean, ',')) {
            $clean = str_replace(['.', ','], ['', '.'], $clean);
        }

        return is_numeric($clean) ? (float) $clean : null;
    }

    /**
     * @param  array<mixed>  $d
     * @return array{name: string|null, color: string|null, internal: string}|null
     */
    private function tag(array $d, string $category): ?array
    {
        foreach ((array) ($d['tags'] ?? []) as $tag) {
            if (is_array($tag) && ($tag['category'] ?? null) === $category) {
                return [
                    'name' => isset($tag['localized_tag_name']) ? (string) $tag['localized_tag_name'] : null,
                    'color' => isset($tag['color']) ? (string) $tag['color'] : null,
                    'internal' => (string) ($tag['internal_name'] ?? ''),
                ];
            }
        }

        return null;
    }

    private function rank(string $internal): int
    {
        foreach (['Contraband' => 8, 'Ancient' => 7, 'Legendary' => 6, 'Mythical' => 5, 'Rare' => 4, 'Uncommon' => 3, 'Common' => 2] as $needle => $rank) {
            if (str_contains($internal, $needle)) {
                return $rank;
            }
        }

        return 1;
    }
}
