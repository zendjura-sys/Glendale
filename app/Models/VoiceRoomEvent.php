<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Подія кімнати для всіх присутніх: звук панелі, субтитри увімкнено, музика, запис.
 *
 * @property int $id
 * @property string $room_key
 * @property int|null $user_id
 * @property string $kind sound | captions | music | recording
 * @property array<string, mixed>|null $payload
 * @property Carbon|null $created_at
 * @property-read User|null $user
 */
#[Fillable(['room_key', 'user_id', 'kind', 'payload', 'created_at'])]
class VoiceRoomEvent extends Model
{
    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return ['payload' => 'array'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
