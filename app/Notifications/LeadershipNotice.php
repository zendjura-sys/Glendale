<?php

namespace App\Notifications;

use App\Models\User;
use App\Support\Mail\AccountMail;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Зміна лідера: завжди доходить, навіть у тихі години. Зниклому лідеру — ще й листом. */
class LeadershipNotice extends Notification
{
    public function __construct(
        public readonly string $kind,
        public readonly int $subjectId,
        public readonly ?User $actor,
        public readonly string $text,
        public readonly string $url,
        public readonly bool $mail = false,
    ) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return $this->mail && $notifiable instanceof User && filled($notifiable->email) ? ['database', 'mail'] : ['database'];
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => $this->kind.'_leader',
            'actor_id' => $this->actor?->id,
            $this->kind.'_id' => $this->subjectId,
            'text' => $this->text,
            'excerpt' => null,
            'url' => $this->url,
        ];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return AccountMail::message('Вам шукають заміну як лідеру', $this->text, 'Залишитися лідером', url($this->url), 'Досить просто зайти на GameCon — і лідерство лишиться за вами.');
    }
}
