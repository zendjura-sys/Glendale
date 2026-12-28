<?php

namespace App\Services\Status;

use App\Http\Controllers\StatusPageController;
use App\Services\Voice\LiveKit;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * «Перевірка зв’язку»: що сервер знає про себе. Решту міряє пристрій людини.
 * Нічого про людину не зберігаємо й не записуємо.
 */
class ConnectionInfo
{
    /** Складники, без яких гальмує все; бот-API й вебхуки розробників сюди не входять. */
    private const VITAL = ['database', 'cache', 'queue', 'storage'];

    public function __construct(private readonly HealthChecks $health, private readonly LiveKit $livekit) {}

    /**
     * @return array{took: int, trouble: bool, incident: string|null, socket: array{url: string, ok: bool}|null, voice: array{url: string, ok: bool}|null, support: bool}
     */
    public function forCheck(Request $request): array
    {
        $incident = StatusPageController::banner();
        $broken = array_filter($this->health->components(), fn (array $c) => in_array($c['key'], self::VITAL, true) && $c['status'] !== 'operational');
        $socket = $this->socketUrl();
        $voice = $this->livekit->configured() ? $this->livekit->url() : null;
        $data = [
            'trouble' => $incident !== null || $broken !== [],
            'incident' => $incident['title'] ?? null,
            'socket' => $socket === null ? null : ['url' => $socket.'/app/'.config('broadcasting.connections.reverb.key').'?protocol=7&client=check&version=1.0', 'ok' => $this->alive('socket', $socket)],
            'voice' => $voice === null ? null : ['url' => self::http($voice), 'ok' => $this->alive('voice', $voice)],
            'support' => app(Plugins::class)->on('support_tickets'),
        ];
        $started = (float) $request->server('REQUEST_TIME_FLOAT', (string) microtime(true));

        return ['took' => max(0, (int) round((microtime(true) - $started) * 1000)), ...$data];
    }

    /** Адреса постійного з’єднання без шляху або null, коли його не налаштовано. */
    private function socketUrl(): ?string
    {
        if (config('broadcasting.default') !== 'reverb' || blank(config('broadcasting.connections.reverb.key'))) {
            return null;
        }
        $options = (array) config('broadcasting.connections.reverb.options');
        $scheme = ($options['scheme'] ?? 'https') === 'https' ? 'wss' : 'ws';
        $host = (string) ($options['host'] ?: parse_url((string) config('app.url'), PHP_URL_HOST));
        $port = (int) ($options['port'] ?? 443);

        return $scheme.'://'.$host.($port === ($scheme === 'wss' ? 443 : 80) ? '' : ':'.$port);
    }

    private static function http(string $url): string
    {
        return (string) preg_replace('#\Aws#i', 'http', $url);
    }

    /** Чи відповідає наш сервер нам самим (кеш на хвилину). 5xx — проксі живий, а служба за ним ні. */
    private function alive(string $key, string $url): bool
    {
        return (bool) Cache::remember('status:alive:'.$key.':'.md5($url), 60, function () use ($url): int {
            try {
                return Http::connectTimeout(2)->timeout(2)->withoutRedirecting()->get(self::http($url))->status() < 500 ? 1 : 0;
            } catch (Throwable) {
                return 0;
            }
        });
    }
}
