<?php

namespace App\Services\System;

use App\Support\Settings\SiteSettings;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Панель здоров'я сайту: скільки запитів, збоїв 500 і повільних сторінок за годину,
 * сплески збоїв з алертом у Telegram і звіт «що зламалося після релізу».
 *
 * Лічильники годин живуть у кеші (одна операція на запит), у базу пишуться лише збійні
 * й повільні запити та планові підсумки раз на 5 хвилин. Запис не має права зламати відповідь.
 */
class SiteHealth
{
    /** Запит довший за це — повільний. */
    public const SLOW_MS = 1000;

    /** Типовий поріг сплеску: стільки збоїв 500 за 10 хвилин. */
    public const SPIKE_DEFAULT = 20;

    public const KEEP_EVENTS_DAYS = 14;

    public const KEEP_HOURS_DAYS = 90;

    public function __construct(private readonly SiteSettings $settings) {}

    public function spikeThreshold(): int
    {
        $value = (int) $this->settings->get('health_spike_threshold', self::SPIKE_DEFAULT);

        return $value >= 3 ? $value : self::SPIKE_DEFAULT;
    }

    /** Записує один запит: лічильники години, а збійні й повільні — окремим рядком. */
    public function record(string $method, string $route, int $status, int $ms): void
    {
        rescue(function () use ($method, $route, $status, $ms) {
            $hour = now()->format('YmdH');
            $this->bump("health:{$hour}:requests", 1);
            $this->bump("health:{$hour}:ms", max(0, $ms));

            $error = $status >= 500;
            if (! $error && $ms < self::SLOW_MS) {
                return;
            }
            DB::table('health_events')->insert([
                'kind' => $error ? 'error' : 'slow',
                'method' => substr($method, 0, 8),
                'route' => mb_substr($route, 0, 190),
                'status' => $status,
                'ms' => max(0, $ms),
                'release' => (string) config('release.version'),
                'created_at' => now(),
            ]);
            if ($error) {
                $this->spike($route);
            }
        }, report: false);
    }

    /** Сплеск: рівно на порозі за 10-хвилинне вікно — один алерт, далі тиша до наступного вікна. */
    private function spike(string $route): void
    {
        $window = intdiv(time(), 600);
        $count = $this->bump("health:spike:{$window}", 1);
        if ($count !== $this->spikeThreshold()) {
            return;
        }
        $top = DB::table('health_events')->where('kind', 'error')->where('created_at', '>=', now()->subMinutes(10))
            ->select('route', DB::raw('count(*) as n'))->groupBy('route')->orderByDesc('n')->limit(3)->get()
            ->map(fn (object $r) => $r->route.' ×'.$r->n)->implode("\n");
        app(AdminAlerts::class)->send('health', '🔥 Сплеск помилок 500: '.$count.' за 10 хв',
            ($top !== '' ? $top : $route)."\nВерсія ".config('release.version'),
            dedupe: 'spike:'.$window, ttl: 1800, link: url('/admin/health'));
    }

    private function bump(string $key, int $by): int
    {
        $value = Cache::increment($key, $by);
        if ($value === false) {
            // Ключа ще немає (не всі сховища створюють його на increment).
            if (Cache::add($key, $by, now()->addDays(3))) {
                return $by;
            }
            $value = Cache::increment($key, $by);
        }

        return (int) $value;
    }

    /** Планове збирання: підсумки останніх годин у базу, момент релізу, прибирання старого. */
    public function collect(): void
    {
        if (! Schema::hasTable('health_hours')) {
            return;
        }
        foreach ([2, 1, 0] as $ago) {
            $hour = now()->subHours($ago)->startOfHour();
            $key = $hour->format('YmdH');
            $requests = (int) Cache::get("health:{$key}:requests", 0);
            $events = DB::table('health_events')->whereBetween('created_at', [$hour, $hour->copy()->endOfHour()])
                ->select('kind', DB::raw('count(*) as n'))->groupBy('kind')->pluck('n', 'kind');
            if ($requests === 0 && $events->isEmpty()) {
                continue;
            }
            DB::table('health_hours')->upsert([[
                'hour' => $hour,
                'requests' => $requests,
                'errors' => (int) ($events['error'] ?? 0),
                'slow' => (int) ($events['slow'] ?? 0),
                'total_ms' => (int) Cache::get("health:{$key}:ms", 0),
            ]], ['hour'], ['requests', 'errors', 'slow', 'total_ms']);
        }

        $version = (string) config('release.version');
        if ($version !== '' && ! DB::table('health_releases')->where('version', $version)->exists()) {
            DB::table('health_releases')->insertOrIgnore([
                'version' => $version,
                'codename' => mb_substr((string) config('release.codename'), 0, 60),
                'seen_at' => now(),
            ]);
        }

        DB::table('health_events')->where('created_at', '<', now()->subDays(self::KEEP_EVENTS_DAYS))->delete();
        DB::table('health_hours')->where('hour', '<', now()->subDays(self::KEEP_HOURS_DAYS))->delete();
    }

    /**
     * Дані панелі: 48 годин, підсумок доби, повільні сторінки, збійні адреси, черга, релізи.
     *
     * @return array<string, mixed>
     */
    public function report(): array
    {
        $this->collect();
        $from = now()->subHours(47)->startOfHour();
        $rows = DB::table('health_hours')->where('hour', '>=', $from)->get()
            ->keyBy(fn (object $r) => Carbon::parse($r->hour)->format('YmdH'));
        $hours = [];
        for ($h = $from->copy(); $h <= now(); $h = $h->addHour()) {
            $row = $rows->get($h->format('YmdH'));
            $requests = (int) ($row->requests ?? 0);
            $hours[] = [
                'hour' => $h->toIso8601String(),
                'requests' => $requests,
                'errors' => (int) ($row->errors ?? 0),
                'slow' => (int) ($row->slow ?? 0),
                'avg_ms' => $requests > 0 ? (int) round(((int) ($row->total_ms ?? 0)) / $requests) : null,
            ];
        }
        $day = array_slice($hours, -24);
        $requests = array_sum(array_column($day, 'requests'));
        $errors = array_sum(array_column($day, 'errors'));

        $slowPages = DB::table('health_events')->where('created_at', '>=', now()->subDays(7))
            ->select('method', 'route', DB::raw('count(*) as hits'), DB::raw("sum(case when kind = 'error' then 1 else 0 end) as errors"),
                DB::raw('avg(ms) as avg_ms'), DB::raw('max(ms) as max_ms'))
            ->groupBy('method', 'route')->orderByDesc('hits')->limit(15)->get()
            ->map(fn (object $r) => [
                'method' => $r->method, 'route' => $r->route, 'hits' => (int) $r->hits, 'errors' => (int) $r->errors,
                'avg_ms' => (int) round((float) $r->avg_ms), 'max_ms' => (int) $r->max_ms,
            ])->values();

        return [
            'hours' => $hours,
            'day' => [
                'requests' => $requests,
                'errors' => $errors,
                'slow' => array_sum(array_column($day, 'slow')),
                'error_rate' => $requests > 0 ? round($errors / $requests * 1000, 2) : 0,
                'open_errors' => Schema::hasTable('error_logs') ? DB::table('error_logs')->whereNull('resolved_at')->count() : 0,
            ],
            'slow_pages' => $slowPages,
            'queue' => [
                'pending' => Schema::hasTable('jobs') ? DB::table('jobs')->count() : 0,
                'oldest' => Schema::hasTable('jobs') && ($min = DB::table('jobs')->min('created_at')) ? Carbon::createFromTimestamp((int) $min)->toIso8601String() : null,
                'failed_day' => Schema::hasTable('failed_jobs') ? DB::table('failed_jobs')->where('failed_at', '>=', now()->subDay())->count() : 0,
            ],
            'releases' => $this->releases(),
            'spike_threshold' => $this->spikeThreshold(),
            'slow_ms' => self::SLOW_MS,
            'version' => (string) config('release.version'),
        ];
    }

    /**
     * «Що зламалося після релізу»: доба до й доба після кожного з останніх релізів.
     *
     * @return array<int, array<string, mixed>>
     */
    public function releases(int $limit = 6): array
    {
        $list = DB::table('health_releases')->orderByDesc('seen_at')->limit($limit)->get()->values();

        return $list->map(function (object $release, int $i) use ($list) {
            $at = Carbon::parse($release->seen_at);
            $next = $i > 0 ? Carbon::parse($list[$i - 1]->seen_at) : null;
            $end = $at->copy()->addDay();
            if ($next !== null && $next < $end) {
                $end = $next;
            }
            if ($end > now()) {
                $end = now();
            }
            $before = $this->window($at->copy()->subDay(), $at);
            $after = $this->window($at, $end);
            $new = Schema::hasTable('error_logs') ? DB::table('error_logs')->whereBetween('first_seen_at', [$at, $end])
                ->orderByDesc('count')->limit(5)->get(['id', 'class', 'message', 'count', 'resolved_at']) : collect();
            $worse = $after['errors'] >= 5 && $after['rate'] > max($before['rate'] * 1.5, 0.5);
            $better = $before['errors'] >= 5 && $after['rate'] < $before['rate'] * 0.67;

            return [
                'version' => $release->version,
                'codename' => $release->codename,
                'at' => $at->toIso8601String(),
                'hours' => round($at->diffInMinutes($end) / 60, 1),
                'before' => $before,
                'after' => $after,
                'verdict' => $worse || $new->count() >= 3 ? 'worse' : ($better ? 'better' : 'same'),
                'new_errors' => $new->map(fn (\stdClass $e) => [
                    'id' => (int) $e->id, 'class' => class_basename((string) $e->class), 'message' => mb_substr((string) $e->message, 0, 160),
                    'count' => (int) $e->count, 'resolved' => $e->resolved_at !== null,
                ])->values()->all(),
            ];
        })->values()->all();
    }

    /** @return array{requests: int, errors: int, slow: int, rate: float} */
    private function window(CarbonInterface $from, CarbonInterface $to): array
    {
        $hours = DB::table('health_hours')->where('hour', '>=', $from->copy()->startOfHour())->where('hour', '<', $to)
            ->selectRaw('coalesce(sum(requests),0) as requests')->first();
        $events = DB::table('health_events')->whereBetween('created_at', [$from, $to])
            ->select('kind', DB::raw('count(*) as n'))->groupBy('kind')->pluck('n', 'kind');
        $requests = (int) ($hours->requests ?? 0);
        $errors = (int) ($events['error'] ?? 0);

        return [
            'requests' => $requests,
            'errors' => $errors,
            'slow' => (int) ($events['slow'] ?? 0),
            // Збоїв на 1000 запитів.
            'rate' => $requests > 0 ? round($errors / $requests * 1000, 2) : (float) $errors,
        ];
    }
}
