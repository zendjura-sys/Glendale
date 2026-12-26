<?php

namespace App\Notifications;

use App\Models\Post;
use App\Models\User;
use App\Notifications\Concerns\QuietHours;
use App\Support\MutedWords;
use Illuminate\Notifications\Notification;

class PostInteraction extends Notification
{
    public const LIKE = 'post_like';

    public const COMMENT = 'post_comment';

    public const REPLY = 'comment_reply';

    public const WALL = 'wall_post';

    public const SHARE = 'post_share';

    public const QUOTE = 'post_quote';

    public const COAUTHOR = 'post_coauthor';

    public const COAUTHOR_YES = 'post_coauthor_yes';

    public function __construct(
        public readonly string $kind,
        public readonly User $actor,
        public readonly Post $post,
        public readonly ?string $excerpt = null,
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        if ($notifiable instanceof User && MutedWords::blocks($notifiable, $this->post->body, $this->excerpt)) {
            return [];
        }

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
            'post_id' => $this->post->id,
            'text' => match ($this->kind) {
                self::LIKE => $this->actor->genderForm('оцінив ваш запис', 'оцінила ваш запис', '— нова оцінка вашого запису'),
                self::COMMENT => $this->actor->genderForm('прокоментував ваш запис', 'прокоментувала ваш запис', '— новий коментар до вашого запису'),
                self::REPLY => $this->actor->genderForm('відповів на ваш коментар', 'відповіла на ваш коментар', '— відповідь на ваш коментар'),
                self::SHARE => $this->actor->genderForm('поділився вашим записом', 'поділилася вашим записом', '— поширення вашого запису'),
                self::QUOTE => $this->actor->genderForm('процитував ваш запис', 'процитувала ваш запис', '— цитата з вашого запису'),
                self::COAUTHOR => $this->actor->genderForm('кличе вас у співавтори запису', 'кличе вас у співавтори запису', '— запрошення в співавтори запису'),
                self::COAUTHOR_YES => $this->actor->genderForm('тепер співавтор вашого запису', 'тепер співавторка вашого запису', '— співавтор вашого запису'),
                default => $this->actor->genderForm('залишив запис на вашій стіні', 'залишила запис на вашій стіні', '— новий запис на вашій стіні'),
            },
            'excerpt' => $this->excerpt,
            'url' => route('posts.show', $this->post, absolute: false),
        ];
    }
}
