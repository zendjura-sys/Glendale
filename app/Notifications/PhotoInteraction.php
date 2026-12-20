<?php

namespace App\Notifications;

use App\Models\Photo;
use App\Models\User;
use App\Notifications\Concerns\QuietHours;
use Illuminate\Notifications\Notification;

class PhotoInteraction extends Notification
{
    public const LIKE = 'photo_like';

    public const COMMENT = 'photo_comment';

    public const TAG = 'photo_tag';

    public function __construct(
        public readonly string $kind,
        public readonly User $actor,
        public readonly Photo $photo,
        public readonly ?string $excerpt = null,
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
            'actor_id' => $this->actor->id,
            'photo_id' => $this->photo->id,
            'text' => match ($this->kind) {
                self::LIKE => $this->actor->genderForm('оцінив ваше фото', 'оцінила ваше фото', '— нова оцінка вашого фото'),
                self::TAG => $this->actor->genderForm('позначив вас на фото', 'позначила вас на фото', '— вас позначено на фото'),
                default => $this->actor->genderForm('прокоментував ваше фото', 'прокоментувала ваше фото', '— новий коментар до вашого фото'),
            },
            'excerpt' => $this->excerpt,
            'url' => route('albums.show', ['album' => $this->photo->album_id, 'photo' => $this->photo->id], absolute: false),
        ];
    }
}
