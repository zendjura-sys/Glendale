<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Ліга кланів: виклик на матч, результат на підтвердження, спір, підсумки сезону. */
class ClanLeagueNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $excerpt, public readonly string $url, public readonly ?int $actorId = null) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'clan_league');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'clan_league',
            'actor_id' => $this->actorId,
            'text' => $this->text,
            'excerpt' => $this->excerpt,
            'url' => $this->url,
        ];
    }
}
