<?php

namespace App\Jobs;

use App\Models\DeveloperWebhookDelivery;
use App\Services\Developer\DeveloperWebhooks;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;

/** Доставка вебхука розробнику: до трьох спроб із паузою (10 с, 1 хв, 5 хв). */
class DeliverDeveloperWebhook implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    public int $tries = 3;

    /** @var list<int> */
    public array $backoff = [10, 60, 300];

    public function __construct(public readonly int $deliveryId) {}

    public function handle(DeveloperWebhooks $webhooks): void
    {
        $delivery = DeveloperWebhookDelivery::query()->with('app')->find($this->deliveryId);
        if ($delivery === null || $delivery->status === DeveloperWebhookDelivery::STATUS_OK) {
            return;
        }
        if (! $webhooks->deliver($delivery) && $this->attempts() < $this->tries) {
            $this->release($this->backoff[$this->attempts() - 1] ?? 300);
        }
    }
}
