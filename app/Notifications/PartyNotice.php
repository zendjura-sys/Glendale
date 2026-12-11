<?php

namespace App\Notifications;

use App\Models\User;
use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

/**
 * Сповіщення групи «Паті й гра з друзями»: підбір «Хочу грати зараз», тренування, виклики, повтор паті.
 * kind: party_quick | party_training | party_challenge | party_repeat | party_board
 */
class PartyNotice extends Notification
{
    public function __construct(
        public readonly string $kind,
        public readonly string $text,
        public readonly string $url,
        public readonly ?string $excerpt = null,
        public readonly ?User $actor = null,
    ) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, $this->kind);
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return ['kind' => $this->kind, 'actor_id' => $this->actor?->id, 'text' => $this->text, 'excerpt' => $this->excerpt, 'url' => $this->url];
    }
}
