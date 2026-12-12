<?php

namespace App\Notifications;

use App\Models\User;
use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Серія спілкування з другом скоро згорить: сьогодні ще ніхто з вас не написав. */
class ChatStreakNotice extends Notification
{
    public function __construct(
        public readonly User $friend,
        public readonly int $days,
        public readonly int $conversationId,
    ) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable);
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'chat_streak',
            'actor_id' => $this->friend->id,
            'text' => '— серія 🔥 '.$this->days.' дн. згорить опівночі. Напишіть одне одному',
            'excerpt' => null,
            'url' => '/messages/'.$this->conversationId,
        ];
    }
}
