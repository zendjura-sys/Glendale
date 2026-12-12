<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Колекційна картка гравця в альбомі: чия (subject), якого сезону й рангу, скільки копій.
 *
 * @property int $id
 * @property int $owner_id
 * @property int $subject_id
 * @property string $season
 * @property string $rarity
 * @property int $count
 * @property-read User $subject
 */
#[Fillable(['owner_id', 'subject_id', 'season', 'rarity', 'count'])]
class PlayerCard extends Model
{
    protected function casts(): array
    {
        return ['count' => 'integer'];
    }

    /** @return BelongsTo<User, $this> */
    public function subject(): BelongsTo
    {
        return $this->belongsTo(User::class, 'subject_id');
    }
}
