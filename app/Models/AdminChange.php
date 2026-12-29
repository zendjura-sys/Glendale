<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Зміна в адмінці: що було й що стало (App\Services\Admin\AdminChanges).
 *
 * @property int $id
 * @property int|null $user_id
 * @property string $kind
 * @property string $key
 * @property mixed $old
 * @property mixed $new
 * @property int|null $reverts_id
 * @property Carbon $created_at
 * @property-read User|null $user
 */
#[Fillable(['user_id', 'kind', 'key', 'old', 'new', 'reverts_id', 'created_at'])]
class AdminChange extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['old' => 'json', 'new' => 'json', 'created_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
