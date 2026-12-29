<?php

namespace App\Notifications;

use App\Models\GtaServer;
use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Вайп обраного сервера: скоро, перенесено або скасовано. */
class ServerWipeNotice extends Notification
{
    public function __construct(public readonly GtaServer $server, public readonly string $text, public readonly string $excerpt) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'server_wipe');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'server_wipe',
            'text' => $this->text,
            'excerpt' => $this->excerpt,
            'url' => '/servers/'.$this->server->slug,
        ];
    }
}
