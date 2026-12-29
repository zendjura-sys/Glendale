<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Сервер: відповідь на петицію, статус баг-репорту, запис у хроніці, відгук на оголошення. */
class ServerCommunityNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $excerpt, public readonly string $url, public readonly ?int $actorId = null) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'server_community');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'server_community',
            'actor_id' => $this->actorId,
            'text' => $this->text,
            'excerpt' => $this->excerpt,
            'url' => $this->url,
        ];
    }
}
