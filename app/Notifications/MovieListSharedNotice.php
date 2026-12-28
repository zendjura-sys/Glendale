<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** Друг додав вас співавтором спільного списку «подивитися разом». */
class MovieListSharedNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $url, public readonly int $actorId) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'movie_list_shared');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return ['kind' => 'movie_list_shared', 'actor_id' => $this->actorId, 'text' => $this->text, 'excerpt' => null, 'url' => $this->url];
    }
}
