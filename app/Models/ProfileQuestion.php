<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Анонімне питання в профілі: власник бачить лише текст, відповідь іде карткою в стрічку.
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $asker_id
 * @property string $body
 * @property string|null $answer
 * @property string $status pending | answered | rejected
 * @property int|null $post_id
 * @property Carbon|null $answered_at
 * @property Carbon|null $created_at
 */
#[Fillable(['user_id', 'asker_id', 'body', 'answer', 'status', 'post_id', 'answered_at'])]
class ProfileQuestion extends Model
{
    public const PENDING = 'pending';

    public const ANSWERED = 'answered';

    public const REJECTED = 'rejected';

    protected function casts(): array
    {
        return ['answered_at' => 'datetime'];
    }
}
