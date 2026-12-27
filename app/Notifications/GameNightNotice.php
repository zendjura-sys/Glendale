<?php

namespace App\Notifications;

use App\Models\GameNight;
use App\Models\User;
use App\Notifications\Concerns\QuietHours;
use App\Support\UserTime;
use Illuminate\Notifications\Notification;

/** Ігровий вечір: запрошення (invite), остаточні час і гра (set) або нагадування перед початком (soon). */
class GameNightNotice extends Notification
{
    public function __construct(
        public readonly User $actor,
        public readonly GameNight $night,
        public readonly string $type,
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return QuietHours::channels($notifiable, $this->kind());
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        $when = $this->night->starts_at === null ? null : UserTime::format($this->night->starts_at, $notifiable instanceof User ? $notifiable : null, 'd.m H:i');

        return [
            'kind' => $this->kind(),
            'actor_id' => $this->actor->id,
            'text' => match (true) {
                $this->type === 'soon' => 'Скоро ігровий вечір'.($when ? ' — о '.mb_substr($when, -5) : ''),
                $this->type === 'set' => $this->actor->name.' призначає ігровий вечір'.($when ? ' на '.$when : ''),
                // «Пограти разом»: гра й час уже відомі — лишилося сказати «Буду».
                $when !== null => $this->actor->name.' кличе на ігровий вечір '.$when,
                default => $this->actor->name.' кличе на ігровий вечір — проголосуйте за час і гру',
            },
            'excerpt' => $this->night->title,
            'url' => $this->type !== 'invite' && $this->night->party_post_id !== null ? '/party/'.$this->night->party_post_id : '/game-nights/'.$this->night->id,
        ];
    }

    /** Нагадування — той самий вид, що й призначення: ті самі звук і вимикач. */
    private function kind(): string
    {
        return $this->type === 'invite' ? 'game_night_invite' : 'game_night_set';
    }
}
