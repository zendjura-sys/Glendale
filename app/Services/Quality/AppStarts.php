<?php

namespace App\Services\Quality;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Швидкість запуску застосунку в реальних людей: час до першого екрана й до свіжих даних.
 * Лише платформа, версія, клас телефона (слабкий/середній/потужний) і два числа.
 */
class AppStarts
{
    public const PLATFORMS = ['android', 'pc'];

    public const DEVICES = ['low', 'mid', 'high'];

    public const KEEP_DAYS = 90;

    /** Довше — застосунок просто лежав згорнутим, це не запуск. */
    public const MAX_MS = 60000;

    /** Менше замірів — p75 ще випадковий, версії не порівнюємо. */
    public const ENOUGH = 20;

    /** Повільніше щонайменше на стільки відсотків і мілісекунд — червоне. */
    private const SLOWER_PERCENT = 15;

    private const SLOWER_MS = 150;

    /**
     * @param  array{platform: string, version: string, device: string, first_ms: int, fresh_ms?: int|null}  $start
     */
    public function record(array $start): void
    {
        DB::table('app_starts')->insert([
            'platform' => $start['platform'],
            'version' => $start['version'],
            'device' => $start['device'],
            'first_ms' => $start['first_ms'],
            'fresh_ms' => $start['fresh_ms'] ?? null,
            'created_at' => now(),
        ]);
    }

    /**
     * Рядок — версія на одному класі пристроїв: p75 і наскільки повільніше за попередню версію.
     *
     * @return list<array{platform: string, version: string, device: string, count: int, first: int, fresh: int|null, first_slower: int|null, fresh_slower: int|null}>
     */
    public function report(int $days): array
    {
        $groups = DB::table('app_starts')->where('created_at', '>=', now()->subDays($days))
            ->orderByDesc('id')->limit(50000)->get(['platform', 'version', 'device', 'first_ms', 'fresh_ms'])
            ->groupBy(fn (object $r) => $r->platform.' '.$r->device);
        $out = [];
        foreach ($groups as $rows) {
            $previous = null;
            $lines = [];
            $versions = $rows->groupBy('version')->sortKeysUsing(fn ($a, $b) => version_compare((string) $a, (string) $b));
            foreach ($versions as $version => $items) {
                $line = [
                    'platform' => (string) $items->first()->platform,
                    'version' => (string) $version,
                    'device' => (string) $items->first()->device,
                    'count' => $items->count(),
                    'first' => (int) $this->p75($items->pluck('first_ms')),
                    'fresh' => $this->p75($items->pluck('fresh_ms')->filter(fn ($v) => $v !== null)),
                    'first_slower' => null,
                    'fresh_slower' => null,
                ];
                if ($line['count'] >= self::ENOUGH) {
                    if ($previous !== null) {
                        $line['first_slower'] = $this->slower($previous['first'], $line['first']);
                        $line['fresh_slower'] = $this->slower($previous['fresh'], $line['fresh']);
                    }
                    $previous = $line;
                }
                $lines[] = $line;
            }
            // Нові версії — вгорі; давніх досить кількох для порівняння.
            array_push($out, ...array_slice(array_reverse($lines), 0, 6));
        }
        $order = array_flip(['android low', 'android mid', 'android high', 'pc low', 'pc mid', 'pc high']);
        usort($out, fn (array $a, array $b) => $order[$a['platform'].' '.$a['device']] <=> $order[$b['platform'].' '.$b['device']]
            ?: version_compare($b['version'], $a['version']));

        return $out;
    }

    public function prune(): int
    {
        return DB::table('app_starts')->where('created_at', '<', now()->subDays(self::KEEP_DAYS))->delete();
    }

    /** На скільки відсотків повільніше, якщо різниця помітна; інакше null. */
    private function slower(?int $was, ?int $now): ?int
    {
        if ($was === null || $now === null || $was <= 0 || $now - $was < self::SLOWER_MS) {
            return null;
        }
        $percent = (int) round(($now - $was) * 100 / $was);

        return $percent >= self::SLOWER_PERCENT ? $percent : null;
    }

    /** @param Collection<int, mixed> $values */
    private function p75(Collection $values): ?int
    {
        if ($values->isEmpty()) {
            return null;
        }
        $sorted = $values->map(fn ($v) => (int) $v)->sort()->values();

        return $sorted[(int) floor(0.75 * ($sorted->count() - 1))];
    }
}
