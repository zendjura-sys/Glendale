<?php

namespace App\Notifications;

use App\Support\Mail\AccountMail;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Лист про видалення акаунта: код підтвердження або дата, коли все зникне. */
class AccountDeletionNotice extends Notification
{
    use Queueable;

    /** @param 'code'|'scheduled' $step */
    public function __construct(public readonly string $step, public readonly string $value) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return $this->step === 'code'
            ? AccountMail::message('Код для видалення акаунта', 'Код: '.$this->value.'. Він діє 15 хвилин.', 'Налаштування акаунта', url('/settings/account'), 'Це не ви? Нікому не кажіть код і змініть пароль.')
            : AccountMail::message('Акаунт буде видалено '.$this->value, 'Сторінку вже сховано. '.$this->value.' ми назавжди видалимо ваші записи, фото й коментарі.', 'Передумав — повернути акаунт', url('/login'), 'Щоб скасувати видалення, просто увійдіть до цієї дати.');
    }
}
