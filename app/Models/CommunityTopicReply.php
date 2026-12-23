<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * Відповідь у темі форум-каналу.
 *
 * @property int $id
 * @property int $topic_id
 * @property int $user_id
 * @property int|null $parent_id
 * @property string $body
 * @property Carbon $created_at
 * @property-read User|null $user
 */
#[Fillable(['topic_id', 'user_id', 'parent_id', 'body'])]
class CommunityTopicReply extends Model
{
    use SoftDeletes;

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
