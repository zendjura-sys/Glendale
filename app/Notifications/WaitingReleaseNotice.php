<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/** «Чекаю»: сьогодні виходить фільм, серіал чи сезон, на який людина чекала. */
class WaitingReleaseNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $url, public readonly ?string $excerpt = null) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, 'waiting_release');
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return ['kind' => 'waiting_release', 'actor_id' => null, 'text' => $this->text, 'excerpt' => $this->excerpt, 'url' => $this->url];
    }
}
