<?php

namespace App\Events\Messenger;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Contracts\Broadcasting\ShouldRescue;

/**
 * Приховане повідомлення бота (flags: 64, як у Discord): бачить лише той, хто викликав команду чи натиснув кнопку.
 */
class BotEphemeral implements ShouldBroadcastNow, ShouldRescue
{
    /**
     * @param  array<string, mixed>  $message
     */
    public function __construct(public int $userId, public int $conversationId, public array $message) {}

    public function broadcastOn(): PrivateChannel
    {
        return new PrivateChannel("App.Models.User.{$this->userId}");
    }

    public function broadcastAs(): string
    {
        return 'bot.ephemeral';
    }

    /**
     * @return array<string, mixed>
     */
    public function broadcastWith(): array
    {
        return ['conversation_id' => $this->conversationId, 'message' => $this->message];
    }
}
