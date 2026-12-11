<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Закладка в спільній добірці: гайд, відео, посилання чи пост.
 *
 * @property int $id
 * @property int $shared_collection_id
 * @property int|null $user_id
 * @property string $kind guide | video | link | post
 * @property string|null $topic
 * @property string $title
 * @property string|null $url
 * @property int|null $post_id
 * @property-read User|null $user
 */
#[Fillable(['shared_collection_id', 'user_id', 'kind', 'topic', 'title', 'url', 'post_id'])]
class SharedCollectionItem extends Model
{
    public const KINDS = ['guide', 'video', 'link', 'post'];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
