<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Роль спільноти (група 15C): учасник обирає її сам при вступі або її видає керівник.
 *
 * @property int $id
 * @property int $community_id
 * @property string $name
 * @property string|null $color
 * @property string|null $discord_role_id
 * @property bool $self_assign
 * @property bool $mentionable Згадувати @роль можуть усі учасники
 * @property int $position
 * @property int $permissions Права ролі (бітова маска CommunityPermissions)
 */
#[Fillable(['community_id', 'name', 'color', 'discord_role_id', 'self_assign', 'mentionable', 'permissions', 'position'])]
class CommunityRole extends Model
{
    public const MAX = 30;

    protected function casts(): array
    {
        return ['self_assign' => 'boolean', 'mentionable' => 'boolean', 'permissions' => 'integer'];
    }

    /** @return BelongsToMany<User, $this> */
    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'community_role_user')->withPivot('created_at');
    }
}
