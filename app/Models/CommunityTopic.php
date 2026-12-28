<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;

/**
 * Тема у форум-каналі спільноти.
 *
 * @property int $id
 * @property int $community_id
 * @property int $channel_id
 * @property int $user_id
 * @property string $title
 * @property string|null $body
 * @property bool $is_pinned
 * @property bool $is_locked
 * @property int $replies_count
 * @property Carbon $active_at
 * @property Carbon $created_at
 * @property-read User|null $user
 */
#[Fillable(['community_id', 'channel_id', 'user_id', 'title', 'body', 'is_pinned', 'is_locked', 'replies_count', 'active_at'])]
class CommunityTopic extends Model
{
    use SoftDeletes;

    protected function casts(): array
    {
        return ['is_pinned' => 'boolean', 'is_locked' => 'boolean', 'active_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<CommunityTopicReply, $this> */
    public function replies(): HasMany
    {
        return $this->hasMany(CommunityTopicReply::class, 'topic_id');
    }
}
