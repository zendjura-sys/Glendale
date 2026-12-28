<?php

namespace App\Services\Bots;

use App\Support\Settings\SiteSettings;
use Illuminate\Support\Facades\Http;
use Throwable;

/** Клієнт Bot API Telegram — лише для алертів адміністраторам. Токен — у налаштуваннях адмінки. */
class TelegramApi
{
    public function __construct(private readonly SiteSettings $settings) {}

    public function token(): ?string
    {
        $value = $this->settings->secret('telegram_bot_token') ?? config('services.telegram.bot_token');

        return is_string($value) && $value !== '' ? $value : null;
    }

    public function configured(): bool
    {
        return $this->token() !== null && $this->username() !== null;
    }

    public function username(): ?string
    {
        $value = $this->settings->get('telegram_bot_username');

        return is_string($value) && $value !== '' ? ltrim($value, '@') : null;
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>|null result або null, якщо Telegram відмовив
     */
    public function call(string $method, array $params = []): ?array
    {
        $token = $this->token();
        if ($token === null) {
            return null;
        }
        $base = rtrim((string) config('services.telegram.api_url', 'https://api.telegram.org'), '/');

        try {
            $response = Http::timeout(10)->asJson()->post("{$base}/bot{$token}/{$method}", $params);
        } catch (Throwable) {
            return null;
        }
        $json = $response->json();

        return is_array($json) && ($json['ok'] ?? false) === true ? (is_array($json['result'] ?? null) ? $json['result'] : ['value' => $json['result'] ?? true]) : null;
    }

    /**
     * Перевіряє токен і запам’ятовує @username бота. Бот лише надсилає алерти адміністраторам,
     * тож старий вебхук (боти груп, прибрані разом з інтеграціями) вимикаємо.
     */
    public function check(): ?string
    {
        $me = $this->call('getMe');
        if (! is_array($me) || ! isset($me['username'])) {
            return null;
        }
        $this->settings->put(['telegram_bot_username' => (string) $me['username']]);
        $this->call('deleteWebhook', ['drop_pending_updates' => true]);

        return (string) $me['username'];
    }
}
