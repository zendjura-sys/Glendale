<?php

namespace App\Services\Servers;

use App\Models\GtaServer;
use App\Models\User;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Пінг до сервера від гравців: ПК-програма міряє TCP-з’єднання до адреси сервера й шле
 * результат (не частіше раза на годину від людини). На сторінці сервера — загальна картина,
 * власнику — звіт по днях.
 */
class ServerPings
{
    public function report(GtaServer $server, User $user, int $ping, int $loss): void
    {
        app(Plugins::class)->ensure('server_ping');
        DB::table('server_pings')->updateOrInsert(
            ['gta_server_id' => $server->id, 'user_id' => $user->id, 'hour' => now()->format('Y-m-d H')],
            ['ping_ms' => max(1, min(5000, $ping)), 'loss_pct' => max(0, min(100, $loss)), 'updated_at' => now(), 'created_at' => now()],
        );
    }

    /**
     * Картина за 7 днів для сторінки сервера.
     *
     * @return array{players: int, reports: int, median: int|null, p90: int|null, loss: float|null, mine: array{ping: int, loss: int, at: string}|null}
     */
    public function summary(GtaServer $server, ?User $viewer): array
    {
        $rows = DB::table('server_pings')->where('gta_server_id', $server->id)->where('created_at', '>=', now()->subDays(7))->limit(5000)->get(['user_id', 'ping_ms', 'loss_pct']);
        $pings = $rows->pluck('ping_ms')->map(fn ($p) => (int) $p)->sort()->values();
        $mine = $viewer !== null ? DB::table('server_pings')->where('gta_server_id', $server->id)->where('user_id', $viewer->id)->latest('updated_at')->first() : null;

        return [
            'players' => $rows->pluck('user_id')->unique()->count(),
            'reports' => $rows->count(),
            'median' => $pings->isEmpty() ? null : $pings[intdiv($pings->count() - 1, 2)],
            'p90' => $pings->isEmpty() ? null : $pings[(int) floor(($pings->count() - 1) * 0.9)],
            'loss' => $rows->isEmpty() ? null : round((float) $rows->avg('loss_pct'), 1),
            'mine' => $mine !== null ? ['ping' => (int) $mine->ping_ms, 'loss' => (int) $mine->loss_pct, 'at' => Carbon::parse($mine->updated_at)->toIso8601String()] : null,
        ];
    }

    /**
     * Звіт власнику: середній пінг і втрати по днях за 14 днів.
     *
     * @return list<array{date: string, ping: int|null, loss: float|null, players: int}>
     */
    public function daily(GtaServer $server, int $days = 14): array
    {
        $rows = DB::table('server_pings')->where('gta_server_id', $server->id)->where('created_at', '>=', Carbon::today()->subDays($days - 1))->get(['user_id', 'ping_ms', 'loss_pct', 'created_at'])
            ->groupBy(fn ($r) => Carbon::parse($r->created_at)->toDateString());
        $out = [];
        for ($day = Carbon::today()->subDays($days - 1); $day->lte(Carbon::today()); $day->addDay()) {
            $set = $rows->get($day->toDateString());
            $out[] = [
                'date' => $day->toDateString(),
                'ping' => $set ? (int) round((float) $set->avg('ping_ms')) : null,
                'loss' => $set ? round((float) $set->avg('loss_pct'), 1) : null,
                'players' => $set ? $set->pluck('user_id')->unique()->count() : 0,
            ];
        }

        return $out;
    }
}
