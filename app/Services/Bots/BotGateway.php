<?php

namespace App\Services\Bots;

use App\Events\BotGatewayDispatch;
use App\Models\DeveloperApp;
use Illuminate\Broadcasting\Broadcasters\PusherBroadcaster;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Шлюз реального часу: бот підключається WebSocket до Reverb (протокол Pusher),
 * підписується на приватний канал «private-bot.{id}» з підписом від GET/POST /api/bot/v10/gateway/…
 * і отримує кадри {op: 0, t, s, d}. Пропущене після обриву — GET /gateway/events?after=s.
 */
class BotGateway
{
    /** Скільки годин тримаємо події для дочитування. */
    public const RETAIN_HOURS = 24;

    /** Бот вважається клієнтом шлюзу 7 днів після останнього підключення. */
    public const ACTIVE_DAYS = 7;

    /** Більший кадр не пролізе в повідомлення Reverb — відправляємо без даних, бот дочитує через REST. */
    public const MAX_FRAME = 8000;

    public static function channel(DeveloperApp $app): string
    {
        return 'private-bot.'.$app->id;
    }

    public function active(DeveloperApp $app): bool
    {
        return $app->bot_gateway_at !== null && $app->bot_gateway_at->gt(now()->subDays(self::ACTIVE_DAYS));
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function dispatch(DeveloperApp $app, string $event, array $data): void
    {
        if (! $this->active($app)) {
            return;
        }
        $seq = (int) DB::table('bot_gateway_events')->insertGetId([
            'developer_app_id' => $app->id,
            'event' => $event,
            'payload' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'created_at' => now(),
        ]);
        $frame = ['op' => 0, 't' => $event, 's' => $seq, 'd' => $data];
        if (strlen((string) json_encode($frame, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) > self::MAX_FRAME) {
            $frame = ['op' => 0, 't' => $event, 's' => $seq, 'd' => null, 'partial' => true];
        }
        rescue(fn () => broadcast(new BotGatewayDispatch($app->id, $frame)), report: false);
        if (random_int(1, 200) === 1) {
            $this->prune();
        }
    }

    /**
     * Адреса й налаштування підключення (GET /gateway/bot). Позначає бота клієнтом шлюзу.
     *
     * @return array<string, mixed>
     */
    public function info(DeveloperApp $app): array
    {
        $this->touch($app);
        $options = (array) config('broadcasting.connections.reverb.options');
        $scheme = ($options['scheme'] ?? 'https') === 'https' ? 'wss' : 'ws';
        $host = (string) ($options['host'] ?: parse_url((string) config('app.url'), PHP_URL_HOST));
        $port = (int) ($options['port'] ?? 443);
        $default = ($scheme === 'wss' && $port === 443) || ($scheme === 'ws' && $port === 80);
        $url = config('bots.gateway_url') ?: $scheme.'://'.$host.($default ? '' : ':'.$port);

        return [
            // Поля: url, shards, session_start_limit.
            'url' => rtrim((string) $url, '/').'/app/'.config('broadcasting.connections.reverb.key').'?protocol=7&client=gamecon.js&version=1.0',
            'shards' => 1,
            'session_start_limit' => ['total' => 1000, 'remaining' => 1000, 'reset_after' => 86_400_000, 'max_concurrency' => 1],
            'channel' => self::channel($app),
            'auth_url' => url('/api/bot/v10/gateway/auth'),
            'events_url' => url('/api/bot/v10/gateway/events'),
            'seq' => (int) DB::table('bot_gateway_events')->where('developer_app_id', $app->id)->max('id'),
            'retain_hours' => self::RETAIN_HOURS,
        ];
    }

    /**
     * Підпис підписки на канал (протокол Pusher): "ключ:HMAC-SHA256(секрет, socket_id:канал)".
     *
     * @return array{auth: string}|null
     */
    public function authorize(DeveloperApp $app, string $socketId, string $channel): ?array
    {
        if ($channel !== self::channel($app) || ! preg_match('/^\d{1,20}\.\d{1,20}$/', $socketId)) {
            return null;
        }
        $key = (string) config('broadcasting.connections.reverb.key');
        $secret = (string) config('broadcasting.connections.reverb.secret');
        if ($key === '' || $secret === '') {
            return null;
        }
        $this->touch($app);
        Log::info('bots: gateway connected', ['app' => $app->id]);

        return ['auth' => $key.':'.hash_hmac('sha256', $socketId.':'.$channel, $secret)];
    }

    /**
     * Події після номера after (RESUME і дочитування великих кадрів).
     *
     * @return array{events: list<array<string, mixed>>, more: bool}
     */
    public function since(DeveloperApp $app, int $after, int $limit = 100): array
    {
        $limit = max(1, min(100, $limit));
        $rows = DB::table('bot_gateway_events')
            ->where('developer_app_id', $app->id)
            ->where('id', '>', $after)
            ->where('created_at', '>=', now()->subHours(self::RETAIN_HOURS))
            ->orderBy('id')
            ->limit($limit + 1)
            ->get();
        $events = [];
        foreach ($rows->take($limit) as $row) {
            $events[] = ['op' => 0, 't' => (string) $row->event, 's' => (int) $row->id, 'd' => json_decode((string) $row->payload, true)];
        }

        return ['events' => $events, 'more' => $rows->count() > $limit];
    }

    /**
     * Застосунки, чиї боти зараз під’єднані (за каналами Reverb). null — Reverb не відповів.
     *
     * @return array<int, true>|null
     */
    public function connected(): ?array
    {
        $driver = Broadcast::connection('reverb');
        if (! $driver instanceof PusherBroadcaster) {
            return null;
        }
        $result = rescue(fn () => $driver->getPusher()->getChannels(['filter_by_prefix' => 'private-bot.']), report: false);
        if (! is_object($result) || ! isset($result->channels)) {
            return null;
        }
        $out = [];
        foreach (array_keys((array) $result->channels) as $name) {
            $out[(int) substr((string) $name, strlen('private-bot.'))] = true;
        }

        return $out;
    }

    public function prune(): int
    {
        return DB::table('bot_gateway_events')->where('created_at', '<', now()->subHours(self::RETAIN_HOURS))->delete();
    }

    private function touch(DeveloperApp $app): void
    {
        if ($app->bot_gateway_at === null || $app->bot_gateway_at->lt(now()->subMinute())) {
            $app->forceFill(['bot_gateway_at' => now()])->save();
        }
    }
}
