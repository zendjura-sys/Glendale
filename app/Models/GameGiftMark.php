<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * «Подарую я» (T113). Власник списку не має бачити цього ніде: ні в API, ні в експорті, ні в лічильниках.
 *
 * @property int $id
 * @property int $game_wishlist_id
 * @property int $user_id
 * @property Carbon $created_at
 * @property-read User $user
 */
#[Fillable(['game_wishlist_id', 'user_id', 'created_at'])]
class GameGiftMark extends Model
{
    public const UPDATED_AT = null;

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
