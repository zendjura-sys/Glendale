<?php

namespace App\Jobs;

use App\Models\DeveloperWebhookDelivery;
use App\Services\Bots\BotHealth;
use App\Services\Developer\DeveloperWebhooks;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;

/** Доставка вебхука розробнику: до п’яти спроб із паузою (10 с, 1 хв, 5 хв, 30 хв) — перезапуск сервера бота не губить подій. */
class DeliverDeveloperWebhook implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 5;

    /** @var list<int> */
    public array $backoff = [10, 60, 300, 1800];

    public function __construct(public readonly int $deliveryId) {}

    public function handle(DeveloperWebhooks $webhooks): void
    {
        $delivery = DeveloperWebhookDelivery::query()->with('app')->find($this->deliveryId);
        if ($delivery === null || $delivery->status === DeveloperWebhookDelivery::STATUS_OK) {
            return;
        }
        // Сервер бота лежить: не тримаємо чергу восьмисекундними очікуваннями, пробує лише одна подія на пів хвилини.
        if (app(BotHealth::class)->shouldWait($delivery->app, BotHealth::WEBHOOK)) {
            $delivery->forceFill(['status' => DeveloperWebhookDelivery::STATUS_FAILED, 'error' => 'Сервер не відповідає. Спробуємо ще раз пізніше.'])->save();
            if ($this->attempts() < $this->tries) {
                $this->release($this->backoff[$this->attempts() - 1] ?? 1800);
            }

            return;
        }
        if (! $webhooks->deliver($delivery) && $this->attempts() < $this->tries) {
            $this->release($this->backoff[$this->attempts() - 1] ?? 1800);
        }
    }
}
