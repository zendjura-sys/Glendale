<?php

namespace App\Services\Status;

use App\Models\DeveloperWebhookDelivery;
use Illuminate\Support\Facades\Cache;

/**
 * Лічильники публічного API розробників для сторінки статусу: запити, збої (5xx) і середній час
 * по хвилинах за останню годину. Лише числа — без шляхів, ключів і людей.
 */
class ApiMetrics
{
    /** Менше запитів за годину — замало, щоб судити про збій. */
    public const MIN_SAMPLE = 20;

    public function record(int $status, int $ms): void
    {
        $bucket = 'api:m:'.now()->format('YmdHi');
        foreach (['n' => 1, 'e' => $status >= 500 ? 1 : 0, 'ms' => max(0, $ms)] as $k => $add) {
            Cache::add("{$bucket}:{$k}", 0, 7200);
            if ($add > 0) {
                Cache::increment("{$bucket}:{$k}", $add);
            }
        }
    }

    /** @return array{requests: int, errors: int, error_rate: float, avg_ms: int|null} */
    public function lastHour(): array
    {
        $n = $e = $ms = 0;
        for ($i = 0; $i < 60; $i++) {
            $bucket = 'api:m:'.now()->subMinutes($i)->format('YmdHi');
            $n += (int) Cache::get("{$bucket}:n", 0);
            $e += (int) Cache::get("{$bucket}:e", 0);
            $ms += (int) Cache::get("{$bucket}:ms", 0);
        }

        return ['requests' => $n, 'errors' => $e, 'error_rate' => $n > 0 ? round($e / $n, 4) : 0.0, 'avg_ms' => $n > 0 ? intdiv($ms, $n) : null];
    }

    /** @return array{key: string, status: string, latency_ms: int|null, detail: string|null} */
    public function apiComponent(): array
    {
        $h = $this->lastHour();
        $status = match (true) {
            $h['requests'] >= self::MIN_SAMPLE && $h['error_rate'] >= 0.25 => 'down',
            $h['requests'] >= self::MIN_SAMPLE && ($h['error_rate'] >= 0.05 || ($h['avg_ms'] ?? 0) > 2000) => 'degraded',
            default => 'operational',
        };

        return ['key' => 'api', 'status' => $status, 'latency_ms' => $h['avg_ms'],
            'detail' => $h['requests'] > 0 ? round((1 - $h['error_rate']) * 100, 2).'% успішних за годину' : null];
    }

    /**
     * Вебхуки за добу: частка доставлених серед завершених.
     *
     * @return array{key: string, status: string, latency_ms: int|null, detail: string|null}
     */
    public function webhooksComponent(): array
    {
        $rows = DeveloperWebhookDelivery::query()->where('created_at', '>=', now()->subDay())
            ->whereIn('status', [DeveloperWebhookDelivery::STATUS_OK, DeveloperWebhookDelivery::STATUS_FAILED])
            ->selectRaw('status, count(*) as c, avg(duration_ms) as ms')->groupBy('status')->get()->keyBy('status');
        $ok = (int) ($rows[DeveloperWebhookDelivery::STATUS_OK]->c ?? 0);
        $failed = (int) ($rows[DeveloperWebhookDelivery::STATUS_FAILED]->c ?? 0);
        $total = $ok + $failed;
        $rate = $total > 0 ? $ok / $total : 1.0;
        // Збій чужого сервера — не наш збій, тож «не працює» не ставимо: лише «із затримками».
        $status = $total >= self::MIN_SAMPLE && $rate < 0.5 ? 'degraded' : 'operational';
        $ms = $rows[DeveloperWebhookDelivery::STATUS_OK]->ms ?? null;

        return ['key' => 'webhooks', 'status' => $status, 'latency_ms' => $ms === null ? null : (int) $ms,
            'detail' => $total > 0 ? round($rate * 100, 1).'% доставлено за добу' : null];
    }
}
