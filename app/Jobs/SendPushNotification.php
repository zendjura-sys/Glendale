<?php

namespace App\Jobs;

use App\Models\ConversationParticipant;
use App\Models\PushDevice;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Services\Events\LiveEvents;
use App\Services\Notify\NotifySounds;
use App\Services\Push\FcmClient;
use App\Services\Push\PushNotifier;
use App\Services\Push\PushStats;
use App\Services\Push\WebPush;
use App\Support\I18n\Locales;
use App\Support\I18n\Translations;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Cache;

/**
 * Надсилає одне push-сповіщення на всі пристрої користувача. Йде через чергу,
 * щоб відповідь сайту не чекала на Firebase.
 */
class SendPushNotification implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 2;

    public int $timeout = 60;

    /**
     * @param  array<string, string>  $data
     */
    public function __construct(
        public readonly int $userId,
        public readonly string $title,
        public readonly string $body,
        public readonly array $data,
        public readonly string $channel,
        public readonly ?string $tag = null,
        public readonly bool $dataOnly = false,
        /** Лише в застосунок (без push у браузери). */
        public readonly bool $appOnly = false,
        /** Скільки секунд пуш актуальний (тривоги): пізніше — не надсилається й не доставляється. */
        public readonly ?int $ttl = null,
    ) {}

    public function handle(FcmClient $fcm, ?WebPush $web = null): void
    {
        $web ??= app(WebPush::class);
        // Застаріле термінове сповіщення (тривога, відбій) не надсилаємо «заднім числом».
        $expires = $this->data['expires_at'] ?? null;
        if (is_string($expires) && is_numeric($expires) && (int) $expires < now()->getTimestamp()) {
            PushStats::hit('app', 'expired', $this->kind());

            return;
        }

        if ($this->alreadyRead()) {
            return;
        }

        // Заголовок і текст — мовою отримувача.
        $user = User::query()->find($this->userId);
        $locale = $user instanceof User ? app(Locales::class)->forUser($user) : app(Locales::class)->fallback();
        $translations = app(Translations::class);
        $title = $translations->line($this->title, $locale);
        $body = $translations->line($this->body, $locale);

        if (! $this->appOnly) {
            $this->toBrowsers($web, $title, $body);
        }
        if (! $fcm->configured()) {
            return;
        }

        PushDevice::query()->where('user_id', $this->userId)->latest('id')->limit(10)->get()
            ->each(function (PushDevice $device) use ($fcm, $title, $body) {
                // «Прибрати зі шторки» розуміє лише застосунок, що сам малює сповіщення.
                if ($this->kind() === 'read' && ! ($device->local_render && $device->platform === 'android')) {
                    return;
                }
                // Тривогу data-повідомленням — лише застосунку, що вміє її малювати (alert_render), іншим — звичайний пуш.
                $alert = str_starts_with((string) ($this->data['kind'] ?? ''), 'air_alert');
                $actions = isset($this->data['actions']);
                $local = $this->dataOnly && $device->local_render && $device->platform === 'android'
                    && (! $alert || $device->alert_render) && (! $actions || $device->action_render);
                // Живий відлік до події вміє лише новий застосунок; він же сам складає звичайні сповіщення в групи.
                $groups = $device->group_render && $device->platform === 'android';
                if ($this->kind() === LiveEvents::TYPE && ! $groups) {
                    return;
                }
                $local = $local || ($groups && ! $alert && ($this->data['type'] ?? null) === 'notification');
                // Канали звуків за категоріями є лише в новому застосунку; старому — загальний канал.
                $channel = in_array($this->channel, NotifySounds::CHANNELS, true) && ! $device->action_render ? PushNotifier::CHANNEL_ACTIVITY : $this->channel;
                $result = $fcm->send($device->token, $title, $body, $this->data, $channel, $this->tag, $local, $this->ttl);
                if ($result === FcmClient::SENT && $this->tag !== null && $this->kind() !== LiveEvents::TYPE) {
                    Cache::put(PushNotifier::shownKey($this->userId, $this->tag), true, now()->addDays(2));
                }
                match ($result) {
                    FcmClient::GONE => $device->delete(),
                    FcmClient::SENT => $device->forceFill(['last_used_at' => now()])->saveQuietly(),
                    default => null,
                };
                if (in_array($this->kind(), ['read', LiveEvents::TYPE], true)) {
                    return;
                }
                PushStats::hit('app', match ($result) {
                    FcmClient::SENT => 'sent',
                    FcmClient::GONE => 'gone',
                    default => 'failed',
                }, $this->kind());
            });
    }

    /** Те саме сповіщення в браузери, де людина ввімкнула сповіщення сайту. */
    private function toBrowsers(WebPush $web, string $title, string $body): void
    {
        // Програма для ПК уже показує нові повідомлення — браузер на комп’ютері не повторює.
        $pc = ($this->data['type'] ?? null) === 'message' && Cache::has(PushNotifier::pcKey($this->userId));
        WebPushSubscription::query()->where('user_id', $this->userId)->latest('id')->limit(10)->get()
            ->reject(fn (WebPushSubscription $s) => $pc && $s->user_agent !== null && preg_match('/Android|iPhone|iPad|Mobile/i', $s->user_agent) !== 1)
            ->each(function (WebPushSubscription $subscription) use ($web, $title, $body) {
                $result = $web->send($subscription, [
                    'title' => $title,
                    'body' => $body,
                    'url' => $this->data['url'] ?? '/notifications',
                    'tag' => $this->tag,
                    'type' => $this->data['type'] ?? null,
                    ...(isset($this->data['quiet']) ? ['quiet' => true] : []),
                ], $this->tag);
                match ($result) {
                    WebPush::GONE => $subscription->delete(),
                    WebPush::SENT => $subscription->forceFill(['last_used_at' => now()])->saveQuietly(),
                    default => null,
                };
                PushStats::hit('web', match ($result) {
                    WebPush::SENT => 'sent',
                    WebPush::GONE => 'gone',
                    default => 'failed',
                }, $this->kind());
            });
    }

    /** Людина вже прочитала це на сайті чи в програмі, поки сповіщення чекало. */
    private function alreadyRead(): bool
    {
        $id = $this->data['id'] ?? null;

        return match ($this->data['type'] ?? null) {
            'notification' => is_string($id) && DatabaseNotification::query()->whereKey($id)->whereNotNull('read_at')->exists(),
            'message' => ConversationParticipant::query()
                ->where('conversation_id', (int) ($this->data['conversation_id'] ?? 0))->where('user_id', $this->userId)
                ->where('last_read_message_id', '>=', (int) ($this->data['message_id'] ?? 0))->exists(),
            default => false,
        };
    }

    private function kind(): string
    {
        return (string) ($this->data['kind'] ?? $this->data['type'] ?? 'other');
    }
}
