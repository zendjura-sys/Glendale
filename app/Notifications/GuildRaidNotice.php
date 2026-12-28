<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Рейди гільдії: новий рейд, нагадування перед стартом, DKP за участь і здобич. */
class GuildRaidNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $excerpt, public readonly string $url, public readonly ?int $actorId = null) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'guild_raid');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'guild_raid',
            'actor_id' => $this->actorId,
            'text' => $this->text,
            'excerpt' => $this->excerpt,
            'url' => $this->url,
        ];
    }
}
