<?php

namespace App\Http\Controllers;

use App\Models\GtaServer;
use App\Services\Servers\ServerPings;
use App\Services\Servers\ServerUptime;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** Стан сервера: пінг від ПК-програми і публічна картка (JSON і віджет) для сайтів та Discord-ботів. */
class ServerStatusController extends Controller
{
    public function ping(Request $request, GtaServer $server, ServerPings $pings): JsonResponse
    {
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED, 404);
        $data = $request->validate(['ping_ms' => ['required', 'integer', 'between:1,5000'], 'loss_pct' => ['nullable', 'integer', 'between:0,100']]);
        $user = $request->user();
        abort_if($user === null, 401);
        $pings->report($server, $user, (int) $data['ping_ms'], (int) ($data['loss_pct'] ?? 0));

        return response()->json(['ok' => true, 'summary' => $pings->summary($server, $user)]);
    }

    /** Публічна картка: онлайн, черга, аптайм. Без входу, з CORS — для сайтів серверів і Discord-ботів. */
    public function card(GtaServer $server): JsonResponse
    {
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED && app(Plugins::class)->on('server_card'), 404);

        return response()->json($this->cardData($server))
            ->header('Access-Control-Allow-Origin', '*')
            ->header('Cache-Control', 'public, max-age=60');
    }

    public function embed(Request $request, GtaServer $server): Response
    {
        abort_unless($server->status === GtaServer::STATUS_PUBLISHED && app(Plugins::class)->on('server_card'), 404);

        return response()->view('servers.card', ['card' => $this->cardData($server), 'light' => $request->query('theme') === 'light'])
            ->header('Content-Security-Policy', 'frame-ancestors *')
            ->header('Cache-Control', 'public, max-age=60');
    }

    /**
     * @return array<string, mixed>
     */
    private function cardData(GtaServer $server): array
    {
        $uptime = app(ServerUptime::class)->history($server);

        return [
            'name' => $server->name,
            'slug' => $server->slug,
            'url' => url('/servers/'.$server->slug),
            'icon_url' => $server->icon_url,
            'connect' => $server->connect,
            'status' => $server->is_up === null ? 'unknown' : ($server->is_up ? 'online' : 'offline'),
            'online' => $server->players_online,
            'max' => $server->players_max,
            'queue' => $server->players_queue,
            'peak' => $server->players_peak,
            'uptime_30d' => $uptime['percent'],
            'downs_7d' => $uptime['downs_7d'],
            'discord_online' => $server->discord_online,
            'updated_at' => $server->stats_updated_at?->toIso8601String(),
        ];
    }
}
