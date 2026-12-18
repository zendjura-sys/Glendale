<?php

namespace App\Services\Bots;

use App\Models\BotInstall;
use App\Models\DeveloperApp;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Статистика бота для розробника (як Developer Portal → Analytics у Discord):
 * лічильники по днях, найпопулярніші команди, де встановлено, надійність доставки подій.
 * Без Dev Pro — 7 днів, з Dev Pro — 30 і 90 днів та розбивка по командах.
 */
class BotStats
{
    public const METRICS = ['installs', 'uninstalls', 'commands', 'components', 'messages', 'auto_replies', 'events_ok', 'events_failed', 'errors'];

    public const FREE_DAYS = 7;

    public const PRO_DAYS = [30, 90];

    /** Додати до лічильника за сьогодні. Статистика ніколи не ламає основну дію. */
    public static function hit(int $appId, string $metric, string $key = ''): void
    {
        rescue(function () use ($appId, $metric, $key) {
            DB::table('bot_daily_stats')->upsert(
                [['developer_app_id' => $appId, 'day' => now()->toDateString(), 'metric' => $metric, 'key' => mb_substr($key, 0, 32), 'hits' => 1]],
                ['developer_app_id', 'day', 'metric', 'key'],
                ['hits' => DB::raw('hits + 1')],
            );
        }, report: false);
    }

    /** @return list<int> */
    public function periods(DeveloperApp $app): array
    {
        return app(BotBuilder::class)->pro($app) ? [self::FREE_DAYS, ...self::PRO_DAYS] : [self::FREE_DAYS];
    }

    /**
     * @return array<string, mixed>
     */
    public function report(DeveloperApp $app, int $days): array
    {
        $pro = app(BotBuilder::class)->pro($app);
        $days = in_array($days, $this->periods($app), true) ? $days : self::FREE_DAYS;
        $from = Carbon::today()->subDays($days - 1);

        $rows = DB::table('bot_daily_stats')
            ->where('developer_app_id', $app->id)
            ->where('day', '>=', $from->toDateString())
            ->selectRaw('day, metric, SUM(hits) as total')
            ->groupBy('day', 'metric')
            ->get();

        $series = [];
        for ($i = 0; $i < $days; $i++) {
            $date = $from->copy()->addDays($i)->toDateString();
            $series[$date] = ['date' => $date] + array_fill_keys(self::METRICS, 0);
        }
        $totals = array_fill_keys(self::METRICS, 0);
        foreach ($rows as $row) {
            $date = Carbon::parse((string) $row->day)->toDateString();
            if (! isset($series[$date]) || ! in_array($row->metric, self::METRICS, true)) {
                continue;
            }
            $series[$date][$row->metric] = (int) $row->total;
            $totals[$row->metric] += (int) $row->total;
        }

        $previous = (int) DB::table('bot_daily_stats')
            ->where('developer_app_id', $app->id)
            ->whereIn('metric', ['commands', 'components', 'messages'])
            ->whereBetween('day', [$from->copy()->subDays($days)->toDateString(), $from->copy()->subDay()->toDateString()])
            ->sum('hits');

        $commands = $pro ? DB::table('bot_daily_stats')
            ->where('developer_app_id', $app->id)
            ->where('metric', 'commands')
            ->where('day', '>=', $from->toDateString())
            ->selectRaw('`key` as name, SUM(hits) as total')
            ->groupBy('key')
            ->orderByDesc('total')
            ->limit(10)
            ->get()
            ->map(fn ($row) => ['name' => (string) $row->name, 'count' => (int) $row->total])
            ->all() : [];

        $places = BotInstall::query()->where('developer_app_id', $app->id)
            ->selectRaw('target_type, COUNT(*) as total')
            ->groupBy('target_type')
            ->pluck('total', 'target_type')
            ->map(fn ($v) => (int) $v)
            ->all();

        $delivered = $totals['events_ok'] + $totals['events_failed'];

        return [
            'days' => $days,
            'periods' => [self::FREE_DAYS, ...self::PRO_DAYS],
            'pro' => $pro,
            'series' => array_values($series),
            'totals' => $totals,
            'activity' => $totals['commands'] + $totals['components'] + $totals['messages'],
            'previous_activity' => $previous,
            'installs_now' => array_sum($places),
            'places' => $places,
            'commands' => $commands,
            'reliability' => $delivered > 0 ? round($totals['events_ok'] / $delivered * 100, 1) : null,
        ];
    }
}
