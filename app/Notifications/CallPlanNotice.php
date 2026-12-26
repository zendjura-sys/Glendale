<?php

namespace App\Notifications;

use App\Support\NotifyPrefs;
use Illuminate\Notifications\Notification;

/** Запланований дзвінок: скоро почнеться, перенесли або скасували. */
class CallPlanNotice extends Notification
{
    public function __construct(public readonly string $text, public readonly string $url) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return NotifyPrefs::channels($notifiable, 'call_plan');
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return ['kind' => 'call_plan', 'text' => $this->text, 'url' => $this->url];
    }
}
