<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Гість у голосовій кімнаті: ім’я й відбитки для заборони повторного входу. Живе тиждень.
 *
 * @property int $id
 * @property int $voice_guest_link_id
 * @property int $voice_room_id
 * @property string $name
 * @property string $ip_hash
 * @property string $browser
 * @property Carbon|null $joined_at
 * @property Carbon|null $left_at
 * @property Carbon|null $kicked_at
 * @property Carbon $created_at
 */
#[Fillable(['voice_guest_link_id', 'voice_room_id', 'name', 'ip_hash', 'browser', 'joined_at', 'left_at', 'kicked_at'])]
class VoiceGuest extends Model
{
    protected function casts(): array
    {
        return ['joined_at' => 'datetime', 'left_at' => 'datetime', 'kicked_at' => 'datetime'];
    }

    public function identity(): string
    {
        return 'g'.$this->id;
    }

    /**
     * Займає місце: уже в кімнаті або щойно отримав доступ і під’єднується.
     *
     * @param  Builder<self>  $query
     */
    public function scopeHere(Builder $query): void
    {
        $query->whereNull('left_at')->whereNull('kicked_at')
            ->where(fn (Builder $q) => $q->whereNotNull('joined_at')->orWhere('created_at', '>', now()->subMinutes(2)));
    }

    /** @return BelongsTo<VoiceGuestLink, $this> */
    public function link(): BelongsTo
    {
        return $this->belongsTo(VoiceGuestLink::class, 'voice_guest_link_id');
    }
}
