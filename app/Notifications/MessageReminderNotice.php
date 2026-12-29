<?php

namespace App\Notifications;

use App\Support\NotifyPrefs;
use Illuminate\Notifications\Notification;

/** «Нагадати про це повідомлення»: час вибрала сама людина. */
class MessageReminderNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $url) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return NotifyPrefs::channels($notifiable, 'message_reminder');
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return ['kind' => 'message_reminder', 'text' => $this->text, 'url' => $this->url];
    }
}
