<?php

namespace App\Notifications;

use App\Models\GtaServer;
use App\Models\User;
use App\Notifications\Concerns\QuietHours;
use App\Support\UserTime;
use Illuminate\Notifications\Notification;

/** На повному сервері звільнилося місце — людина сама просила сказати. */
class ServerSlotFree extends Notification
{
    public function __construct(public readonly GtaServer $server, public readonly int $free) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'server_slot');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        $at = UserTime::format($this->server->stats_updated_at ?? now(), $notifiable instanceof User ? $notifiable : null, 'H:i');

        return [
            'kind' => 'server_slot',
            'text' => "На сервері {$this->server->name} звільнилося місце",
            // Місце могли вже зайняти: кажемо, коли бачили, а не що воно чекає.
            'excerpt' => "Було вільно о {$at} · місць: {$this->free}",
            'url' => '/servers/'.$this->server->slug,
        ];
    }
}
