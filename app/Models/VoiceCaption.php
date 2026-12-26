<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Фраза живих субтитрів кімнати, дзвінка чи ефіру.
 *
 * @property int $id
 * @property string $room_key room-1 | call-2 | show-3 | livecast-4
 * @property int $user_id
 * @property string $text
 * @property string|null $lang
 * @property Carbon|null $created_at
 * @property-read User $user
 */
#[Fillable(['room_key', 'user_id', 'text', 'lang', 'created_at'])]
class VoiceCaption extends Model
{
    public const UPDATED_AT = null;

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
