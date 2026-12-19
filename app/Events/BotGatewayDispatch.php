<?php

namespace App\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

/** Подія шлюзу бота (op 0, як DISPATCH у Discord) — у приватний канал бота через Reverb. */
class BotGatewayDispatch implements ShouldBroadcastNow
{
    /**
     * @param  array<string, mixed>  $frame
     */
    public function __construct(public int $appId, public array $frame) {}

    public function broadcastOn(): PrivateChannel
    {
        return new PrivateChannel("bot.{$this->appId}");
    }

    public function broadcastAs(): string
    {
        return 'dispatch';
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return $this->frame;
    }
}
