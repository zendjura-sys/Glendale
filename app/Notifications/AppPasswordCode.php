<?php

namespace App\Notifications;

use App\Support\Mail\AccountMail;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

final class AppPasswordCode extends Notification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public function __construct(public readonly string $code) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return AccountMail::message(
            'Відновлення пароля GameCon', 'Введіть у застосунку код '.$this->code.'. Він діє 10 хвилин.', null, null,
            'Нікому не повідомляйте код. Якщо ви не надсилали запит, нічого робити не потрібно.',
        );
    }
}
