<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Автор покликав друга в співавтори; рядок зникає, коли той погодився чи відмовився.
 *
 * @property int $post_id
 * @property int $user_id
 */
#[Fillable(['post_id', 'user_id'])]
class PostCoauthorInvite extends Model
{
    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
