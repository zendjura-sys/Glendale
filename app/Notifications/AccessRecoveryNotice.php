<?php

namespace App\Notifications;

use App\Support\Mail\AccountMail;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Листи про повернення доступу: власникові — з кнопкою «це не я», тому, хто просить, — рішення й посилання. */
class AccessRecoveryNotice extends Notification
{
    use Queueable;

    /** @param 'owner'|'approved'|'link'|'rejected' $step */
    public function __construct(public readonly string $step, public readonly string $url, public readonly string $date = '') {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return match ($this->step) {
            'owner' => AccountMail::message('Хтось просить доступ до вашого акаунта', 'Нам написали, що втратили доступ до цього акаунта. Якщо це не ви, натисніть кнопку — і запит буде скасовано.', 'Це не я, скасувати', $this->url, 'Якщо це ви, нічого робити не потрібно.'),
            'approved' => AccountMail::message('Запит на доступ схвалено', 'Посилання для нового пароля надійде '.$this->date.'. Ми чекаємо 72 години, щоб власник акаунта міг заперечити.', 'Відкрити GameCon', $this->url, 'Нікому не пересилайте наступний лист.'),
            'link' => AccountMail::message('Задайте новий пароль', 'Термін очікування минув. Відкрийте посилання й задайте новий пароль.', 'Задати новий пароль', $this->url, 'Посилання діє 3 дні. Після входу одразу змініть пошту акаунта на свою.'),
            default => AccountMail::message('Запит на доступ відхилено', 'Ми не змогли переконатися, що цей акаунт ваш.', 'Спробувати інший спосіб', $this->url, 'Можна надіслати новий запит і докладніше описати акаунт.'),
        };
    }
}
