<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Рейд гільдії: розклад зі слотами за ролями, запис, DKP за участь.
 *
 * @property int $id
 * @property int $clan_id
 * @property string $title
 * @property string|null $note
 * @property Carbon $starts_at
 * @property int $tanks
 * @property int $healers
 * @property int $dps
 * @property int $dkp
 * @property string $status
 * @property int|null $created_by
 * @property Carbon|null $reminded_at
 * @property Carbon $created_at
 * @property-read Clan $clan
 */
#[Fillable(['clan_id', 'title', 'note', 'starts_at', 'tanks', 'healers', 'dps', 'dkp', 'status', 'created_by', 'reminded_at'])]
class GuildRaid extends Model
{
    public const OPEN = 'open';

    public const DONE = 'done';

    public const CANCELLED = 'cancelled';

    /** Ролі рейду: ключ — у базі, назва — для людей. */
    public const ROLES = ['tank' => 'Танк', 'heal' => 'Хіл', 'dps' => 'ДД'];

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'reminded_at' => 'datetime'];
    }

    /** Скільки слотів для ролі. */
    public function slots(string $role): int
    {
        return match ($role) {
            'tank' => $this->tanks,
            'heal' => $this->healers,
            default => $this->dps,
        };
    }

    /**
     * @return BelongsTo<Clan, $this>
     */
    public function clan(): BelongsTo
    {
        return $this->belongsTo(Clan::class);
    }

    /**
     * @return HasMany<GuildRaidSignup, $this>
     */
    public function signups(): HasMany
    {
        return $this->hasMany(GuildRaidSignup::class, 'raid_id');
    }
}
