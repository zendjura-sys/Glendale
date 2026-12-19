<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Запис на рейд: роль, слот (основа чи запас) і чи був на рейді.
 *
 * @property int $id
 * @property int $raid_id
 * @property int $user_id
 * @property string $role
 * @property string $slot
 * @property string|null $note
 * @property bool|null $attended
 * @property Carbon $created_at
 * @property-read User $user
 */
#[Fillable(['raid_id', 'user_id', 'role', 'slot', 'note', 'attended'])]
class GuildRaidSignup extends Model
{
    public const MAIN = 'main';

    public const BENCH = 'bench';

    protected function casts(): array
    {
        return ['attended' => 'boolean'];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
