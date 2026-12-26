<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Кіновечір: запрошення проголосувати, нагадування й старт спільного перегляду. */
class MovieNightNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $url, public readonly ?int $actorId = null, public readonly ?string $excerpt = null) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'movie_night');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return ['kind' => 'movie_night', 'actor_id' => $this->actorId, 'text' => $this->text, 'excerpt' => $this->excerpt, 'url' => $this->url];
    }
}
