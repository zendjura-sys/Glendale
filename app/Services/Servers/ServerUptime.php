<?php

namespace App\Services\Servers;

use App\Models\Follow;
use App\Models\GtaServer;
use App\Models\User;
use App\Notifications\ServerBackOnline;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;

/**
 * Аптайм сервера: опитування каталогу (кожні 10 хв) і синхронізація з самого сервера
 * пишуть «впав / піднявся». Падіння фіксується після двох невдалих опитувань поспіль,
 * щоб збій майстер-листа не виглядав як падіння. Підписники отримують «сервер знову онлайн».
 */
class ServerUptime
{
    /** Сповіщати, лише якщо сервер лежав хоча б стільки хвилин. */
    public const NOTIFY_AFTER = 5;

    public const FAILS_TO_DOWN = 2;

    /** Опитування дало відповідь (або ні). */
    public function polled(GtaServer $server, bool $ok): void
    {
        $key = 'server-uptime-fails:'.$server->id;
        if ($ok) {
            Cache::forget($key);
            $this->mark($server, true, 'poll');

            return;
        }
        $fails = (int) Cache::increment($key);
        Cache::put($key, $fails, now()->addHour());
        if ($fails >= self::FAILS_TO_DOWN) {
            $this->mark($server, false, 'poll');
        }
    }

    public function mark(GtaServer $server, bool $up, string $source): void
    {
        if ($server->is_up === $up) {
            return;
        }
        $was = $server->is_up;
        $since = $server->up_changed_at;
        $server->forceFill(['is_up' => $up, 'up_changed_at' => now()])->saveQuietly();
        DB::table('server_uptime_events')->insert(['gta_server_id' => $server->id, 'up' => $up, 'source' => $source, 'at' => now()]);

        if ($up && $was === false && $since !== null && app(Plugins::class)->on('server_uptime')) {
            $minutes = (int) $since->diffInMinutes(now(), true);
            if ($minutes >= self::NOTIFY_AFTER) {
                $ids = Follow::query()->where('kind', Follow::SERVER)->where('subject_id', $server->id)->pluck('user_id');
                Notification::send(User::query()->whereIn('id', $ids)->get(), new ServerBackOnline($server, $minutes));
            }
        }
    }

    /**
     * Аптайм за період і останні падіння.
     *
     * @return array{known: bool, is_up: bool|null, since: string|null, percent: float|null, downs_7d: int, events: list<array{up: bool, at: string, minutes: int}>}
     */
    public function history(GtaServer $server, int $days = 30): array
    {
        $from = now()->subDays($days);
        $events = DB::table('server_uptime_events')->where('gta_server_id', $server->id)->where('at', '>=', $from)->orderBy('at')->get(['up', 'at']);
        $before = DB::table('server_uptime_events')->where('gta_server_id', $server->id)->where('at', '<', $from)->orderByDesc('at')->value('up');

        $percent = null;
        if ($events->isNotEmpty() || $before !== null) {
            $state = $before !== null ? (bool) $before : ! (bool) $events->first()?->up;
            $cursor = $before !== null ? $from->copy() : Carbon::parse($events->first()->at);
            $total = (float) $cursor->diffInSeconds(now(), true);
            $down = 0.0;
            foreach ($events as $e) {
                $at = Carbon::parse($e->at);
                if (! $state) {
                    $down += $cursor->diffInSeconds($at, true);
                }
                $state = (bool) $e->up;
                $cursor = $at;
            }
            if (! $state) {
                $down += $cursor->diffInSeconds(now(), true);
            }
            $percent = $total > 0 ? round(100 * (1 - $down / $total), 2) : 100.0;
        }

        $list = [];
        $rows = $events->values();
        foreach ($rows as $i => $e) {
            $next = $rows->get($i + 1);
            $end = $next !== null ? Carbon::parse($next->at) : now();
            $list[] = ['up' => (bool) $e->up, 'at' => Carbon::parse($e->at)->toIso8601String(), 'minutes' => (int) Carbon::parse($e->at)->diffInMinutes($end, true)];
        }

        return [
            'known' => $server->is_up !== null,
            'is_up' => $server->is_up,
            'since' => $server->up_changed_at?->toIso8601String(),
            'percent' => $percent,
            'downs_7d' => $events->filter(fn ($e) => ! $e->up && Carbon::parse($e->at)->gt(now()->subDays(7)))->count(),
            'events' => array_slice(array_reverse($list), 0, 15),
        ];
    }
}
