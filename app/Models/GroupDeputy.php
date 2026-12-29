<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Заступник на час у сім’ї чи клані (App\Services\Leadership\Deputies).
 *
 * @property int $id
 * @property string $group_kind
 * @property int $group_id
 * @property int $user_id
 * @property int $leader_id
 * @property list<string> $permissions
 * @property Carbon $ends_at
 * @property Carbon|null $closed_at
 * @property-read User|null $user
 */
#[Fillable(['group_kind', 'group_id', 'user_id', 'leader_id', 'permissions', 'ends_at', 'closed_at'])]
class GroupDeputy extends Model
{
    protected function casts(): array
    {
        return ['permissions' => 'array', 'ends_at' => 'datetime', 'closed_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
