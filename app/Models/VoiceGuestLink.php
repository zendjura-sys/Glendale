<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Посилання для гостей без акаунта в одну голосову кімнату (T118).
 *
 * @property int $id
 * @property int $voice_room_id
 * @property int $user_id господар, що створив
 * @property string $token
 * @property Carbon $expires_at
 * @property Carbon|null $closed_at
 */
#[Fillable(['voice_room_id', 'user_id', 'token', 'expires_at', 'closed_at'])]
class VoiceGuestLink extends Model
{
    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'closed_at' => 'datetime'];
    }

    public function isOpen(): bool
    {
        return $this->closed_at === null && $this->expires_at->isFuture();
    }

    /** @param Builder<self> $query */
    public function scopeOpen(Builder $query): void
    {
        $query->whereNull('closed_at')->where('expires_at', '>', now());
    }

    /** @return BelongsTo<VoiceRoom, $this> */
    public function room(): BelongsTo
    {
        return $this->belongsTo(VoiceRoom::class, 'voice_room_id');
    }

    /** @return BelongsTo<User, $this> */
    public function host(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
