<?php

namespace App\Notifications;

use App\Support\NotifyPrefs;
use Illuminate\Notifications\Notification;

/**
 * Нагадування про подію сім’ї, клану чи сервера за пів години до початку (у базі й push).
 */
class EventReminder extends Notification
{
    public function __construct(
        public readonly string $text,
        public readonly string $url,
        public readonly ?int $familyId = null,
        /** Шлях «Піду» (подія сім’ї) — кнопка в сповіщенні. */
        public readonly ?string $rsvp = null,
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return NotifyPrefs::channels($notifiable, 'event_reminder', honorQuiet: false);
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'event_reminder',
            'family_id' => $this->familyId,
            'text' => $this->text,
            'url' => $this->url,
            'rsvp' => $this->rsvp,
        ];
    }
}
