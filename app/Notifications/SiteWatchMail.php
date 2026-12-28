<?php

namespace App\Notifications;

use App\Support\Mail\AccountMail;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Лист адміністратору про термінову проблему сервера (SiteWatch): іде й у тихі години. */
class SiteWatchMail extends Notification
{
    public function __construct(public readonly string $title, public readonly string $text) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return AccountMail::message($this->title, $this->text, 'Здоров’я сайту', url('/admin/health'), 'Поки проблема є, ми нагадуватимемо. Коли зникне — напишемо, що все гаразд.');
    }
}
