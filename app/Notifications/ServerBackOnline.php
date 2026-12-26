<?php

namespace App\Notifications;

use App\Models\GtaServer;
use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Сервер, на який людина підписана, знову онлайн після падіння. */
class ServerBackOnline extends Notification
{
    public function __construct(public readonly GtaServer $server, public readonly int $downMinutes) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'server_up');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'server_up',
            'text' => "Сервер {$this->server->name} знову онлайн",
            'excerpt' => $this->downMinutes >= 60 ? 'Не працював '.intdiv($this->downMinutes, 60).' год '.($this->downMinutes % 60).' хв' : "Не працював {$this->downMinutes} хв",
            'url' => '/servers/'.$this->server->slug,
        ];
    }
}
