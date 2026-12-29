<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $user_id
 * @property int $gta_server_id
 * @property int $stars
 * @property string $body
 * @property int|null $rating_admin
 * @property int|null $rating_economy
 * @property int|null $rating_optimization
 */
#[Fillable(['user_id', 'gta_server_id', 'stars', 'body', 'rating_admin', 'rating_economy', 'rating_optimization'])]
class ServerReview extends Model
{
    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
