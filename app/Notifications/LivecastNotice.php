<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/**
 * LiveCast: рейд («вас рейдить N глядачів»), анонс запланованого ефіру, запрошення гостем в ефір.
 * kind: livecast_raid | livecast_soon | livecast_guest | livecast_costream.
 */
class LivecastNotice extends Notification
{
    public function __construct(
        public readonly string $kind,
        public readonly string $text,
        public readonly string $url,
        public readonly ?int $actorId = null,
        public readonly ?string $excerpt = null,
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, $this->kind);
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return array_filter([
            'kind' => $this->kind,
            'actor_id' => $this->actorId,
            'text' => $this->text,
            'excerpt' => $this->excerpt,
            'url' => $this->url,
        ], fn ($v) => $v !== null);
    }
}
