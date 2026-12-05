<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Голос учасника. Навіть у таємному голосуванні зберігаємо, хто голосував (щоб не голосували двічі),
 * але за кого — назовні не показуємо.
 *
 * @property int $id
 * @property int $poll_id
 * @property int $member_id
 * @property int $option
 */
#[Fillable(['poll_id', 'member_id', 'option', 'created_at'])]
class FamilyPollVote extends Model
{
    public const UPDATED_AT = null;

    /** @return BelongsTo<FamilyMember, $this> */
    public function member(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'member_id');
    }
}
