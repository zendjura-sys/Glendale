<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Версія статуту сім’ї: знімок тексту після кожного збереження.
 *
 * @property int $id
 * @property int $family_id
 * @property int|null $user_id
 * @property string|null $text
 * @property string|null $note
 * @property Carbon|null $created_at
 */
#[Fillable(['family_id', 'user_id', 'text', 'note'])]
class FamilyCharterVersion extends Model
{
    public const UPDATED_AT = null;

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
