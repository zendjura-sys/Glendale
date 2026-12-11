<?php

namespace App\Notifications;

use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/**
 * Підсумкові сповіщення групи «Повернення»: денне зведення, «Що пропустили», «Цього дня», «Мій тиждень»,
 * капсула часу. Пуш і лист ідуть слідом за записом у дзвіночку.
 */
class RecapNotice extends Notification
{
    /**
     * @param  array<string, mixed>  $extra
     */
    public function __construct(
        public readonly string $kind,
        public readonly string $text,
        public readonly string $url,
        public readonly ?string $excerpt = null,
        public readonly array $extra = [],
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
        return [
            'kind' => $this->kind,
            'actor_id' => $this->extra['actor_id'] ?? null,
            'text' => $this->text,
            'excerpt' => $this->excerpt,
            'url' => $this->url,
            ...array_diff_key($this->extra, ['actor_id' => 1]),
        ];
    }
}
