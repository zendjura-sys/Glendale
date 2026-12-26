<?php

namespace App\Services\Developer;

use App\Jobs\DeliverDeveloperWebhook;
use App\Models\DeveloperApp;
use App\Models\DeveloperToken;
use App\Models\DeveloperWebhookDelivery;
use App\Models\User;
use App\Services\Bots\BotHealth;
use App\Services\Bots\BotStats;
use App\Services\Protect\GcIdProtect;
use App\Services\Protect\Jwe;
use App\Support\Net\PublicUrl;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

/**
 * Вебхуки застосунків розробників: GameCon сам повідомляє сервер розробника про події
 * (людина підключила/відключила застосунок, новий допис). Тіло — JSON, підпис —
 * HMAC-SHA256 від «мітка часу.тіло» секретом застосунку в заголовку X-GameCon-Signature.
 */
class DeveloperWebhooks
{
    /** Подія → що означає (для кабінету розробника й документації). */
    public const EVENTS = [
        'app.authorized' => 'Людина підключила застосунок',
        'app.revoked' => 'Людина відкликала доступ',
        'post.created' => 'Новий запис людини (право posts:read)',
        // Події бота — назви як у шлюзі Discord (Gateway Events).
        'GUILD_CREATE' => 'Бота встановили в групу чи ЛС',
        'GUILD_DELETE' => 'Бота прибрали з групи чи ЛС',
        'MESSAGE_CREATE' => 'Нове повідомлення в каналі бота (згадка, ЛС або всі — з наміром MESSAGE_CONTENT)',
        'MESSAGE_UPDATE' => 'Повідомлення змінено',
        'MESSAGE_DELETE' => 'Повідомлення видалено',
        'INTERACTION_CREATE' => 'Команда чи натиск кнопки (якщо не задано Interactions Endpoint URL)',
    ];

    /** Скільки останніх доставок тримаємо на застосунок. */
    public const KEEP = 50;

    public function __construct(private readonly PublicUrl $urls) {}

    /** Чи підходить адреса: лише https на публічний хост (захист від SSRF). */
    public function validUrl(string $url): bool
    {
        return $this->urls->allowed($url, ['https']);
    }

    public function newSecret(): string
    {
        return 'whsec_'.Str::random(40);
    }

    /**
     * Подія для конкретного застосунку (якщо він на неї підписаний).
     *
     * @param  array<string, mixed>  $data
     */
    public function emit(DeveloperApp $app, string $event, array $data): ?DeveloperWebhookDelivery
    {
        $subscribed = $event === 'webhook.test' || in_array($event, $app->webhook_events ?? [], true);
        if (! $app->webhook_url || ! $app->webhook_secret || ! $subscribed || $app->blocked()) {
            return null;
        }
        $delivery = DeveloperWebhookDelivery::query()->create([
            'developer_app_id' => $app->id,
            'event' => $event,
            'payload' => ['id' => (string) Str::uuid(), 'event' => $event, 'created_at' => now()->toIso8601String(), 'data' => $data],
        ]);
        DeliverDeveloperWebhook::dispatch($delivery->id)->afterCommit();
        $this->prune($app);

        return $delivery;
    }

    /**
     * Подія людини — усім застосункам, які вона підключила (з потрібним правом).
     *
     * @param  array<string, mixed>  $data
     */
    public function forUser(User $user, string $event, array $data, ?string $scope = null): void
    {
        $tokens = DeveloperToken::query()->where('user_id', $user->id)->whereNull('revoked_at')->get(['developer_app_id', 'scopes']);
        $appIds = $tokens->filter(fn (DeveloperToken $t) => $scope === null || in_array($scope, $t->scopes ?? [], true))
            ->pluck('developer_app_id')->unique()->all();
        if ($appIds === []) {
            return;
        }
        $apps = DeveloperApp::query()->whereIn('id', $appIds)->whereNotNull('webhook_url')->whereJsonContains('webhook_events', $event)->get();
        foreach ($apps as $app) {
            $this->emit($app, $event, $data);
        }
    }

    /** Надіслати одну доставку: true — сервер відповів 2xx. */
    public function deliver(DeveloperWebhookDelivery $delivery): bool
    {
        $app = $delivery->app;
        $delivery->increment('attempts');
        $url = (string) $app->webhook_url;
        $inspected = $this->urls->inspect($url, ['https']);
        if ($inspected['reason'] !== null || ! $app->webhook_secret) {
            $delivery->forceFill(['status' => DeveloperWebhookDelivery::STATUS_FAILED, 'error' => 'Адреса вебхука недоступна.'])->save();

            return false;
        }
        $payload = $delivery->payload;
        // GC ID Protect: дані події шифруються сертифікатом застосунку (JWE), якщо розробник це ввімкнув.
        $protect = app(GcIdProtect::class);
        $cert = $app->protect_seal_webhooks ? $protect->activeFor($app) : null;
        if ($cert !== null && array_key_exists('data', $payload)) {
            $payload['sealed'] = Jwe::seal($cert->certificate, $cert->serial, (string) json_encode($payload['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
            unset($payload['data']);
        }
        $body = (string) json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $timestamp = (string) now()->timestamp;
        $headers = [
            'X-GameCon-Event' => $delivery->event,
            'X-GameCon-Delivery' => (string) ($delivery->payload['id'] ?? $delivery->id),
            'X-GameCon-Timestamp' => $timestamp,
            'X-GameCon-Signature' => 'sha256='.self::sign($app->webhook_secret, $timestamp, $body),
        ];
        // Підпис службовим сертифікатом GameCon — перевіряється ланцюгом GC ID Protect без спільного секрету.
        if (($signed = $protect->signService($timestamp.'.'.$body)) !== null) {
            $headers['X-GameCon-Protect-Certificate'] = $signed['serial'];
            $headers['X-GameCon-Protect-Signature'] = 'rsa-sha256='.$signed['signature'];
        }
        $options = ['allow_redirects' => false];
        $resolve = PublicUrl::curlResolve($inspected);
        if ($resolve !== [] && defined('CURLOPT_RESOLVE')) {
            $options['curl'] = [CURLOPT_RESOLVE => $resolve];
        }
        $started = microtime(true);
        try {
            $response = Http::connectTimeout(4)->timeout(8)->withOptions($options)
                ->withUserAgent('GameCon-Webhooks/1.0 (+https://gamecon.online/developers)')
                ->withHeaders($headers)
                ->withBody($body, 'application/json')
                ->post($url);
            $ok = $response->successful();
            $health = app(BotHealth::class);
            $ok ? $health->ok($app, BotHealth::WEBHOOK) : $health->fail($app, BotHealth::WEBHOOK, 'Сервер відповів кодом '.$response->status().'.');
            BotStats::hit($app->id, $ok ? 'events_ok' : 'events_failed');
            $delivery->forceFill([
                'status' => $ok ? DeveloperWebhookDelivery::STATUS_OK : DeveloperWebhookDelivery::STATUS_FAILED,
                'response_code' => $response->status(),
                'response_body' => Str::limit(trim($response->body()), 990, '…') ?: null,
                'duration_ms' => (int) round((microtime(true) - $started) * 1000),
                'error' => $ok ? null : 'Сервер відповів кодом '.$response->status().'.',
            ])->save();

            return $ok;
        } catch (\Throwable $e) {
            app(BotHealth::class)->fail($app, BotHealth::WEBHOOK, 'Немає з’єднання з адресою вебхука.');
            BotStats::hit($app->id, 'events_failed');
            $delivery->forceFill(['status' => DeveloperWebhookDelivery::STATUS_FAILED, 'response_code' => null, 'response_body' => null, 'duration_ms' => (int) round((microtime(true) - $started) * 1000), 'error' => Str::limit('Немає з’єднання: '.$e->getMessage(), 290)])->save();

            return false;
        }
    }

    /** Повтор уручну з журналу: та сама подія (той самий id доставки) ще раз, з новими спробами. */
    public function redeliver(DeveloperWebhookDelivery $delivery): void
    {
        $delivery->forceFill(['status' => DeveloperWebhookDelivery::STATUS_PENDING, 'error' => null])->save();
        DeliverDeveloperWebhook::dispatch($delivery->id)->afterCommit();
    }

    /** Підпис, який розробник перевіряє у себе тим самим секретом. */
    public static function sign(string $secret, string $timestamp, string $body): string
    {
        return hash_hmac('sha256', $timestamp.'.'.$body, $secret);
    }

    private function prune(DeveloperApp $app): void
    {
        $keep = DeveloperWebhookDelivery::query()->where('developer_app_id', $app->id)->latest('id')->skip(self::KEEP)->value('id');
        if ($keep !== null) {
            DeveloperWebhookDelivery::query()->where('developer_app_id', $app->id)->where('id', '<=', $keep)->delete();
        }
    }
}
