<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Обмін картками гравців: from віддає give_card, хоче want_card від to.
 *
 * @property int $id
 * @property int $from_id
 * @property int $to_id
 * @property int $give_card_id
 * @property int $want_card_id
 * @property string $status pending | done | declined
 * @property-read PlayerCard $give
 * @property-read PlayerCard $want
 * @property-read User $from
 */
#[Fillable(['from_id', 'to_id', 'give_card_id', 'want_card_id', 'status'])]
class PlayerCardTrade extends Model
{
    /** @return BelongsTo<PlayerCard, $this> */
    public function give(): BelongsTo
    {
        return $this->belongsTo(PlayerCard::class, 'give_card_id');
    }

    /** @return BelongsTo<PlayerCard, $this> */
    public function want(): BelongsTo
    {
        return $this->belongsTo(PlayerCard::class, 'want_card_id');
    }

    /** @return BelongsTo<User, $this> */
    public function from(): BelongsTo
    {
        return $this->belongsTo(User::class, 'from_id');
    }
}
