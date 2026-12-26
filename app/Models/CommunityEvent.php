<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Подія в календарі спільноти.
 *
 * @property int $id
 * @property int $community_id
 * @property int|null $user_id
 * @property string $title
 * @property string $kind online | meetup (офлайн-зустріч, група 15)
 * @property string|null $address
 * @property int|null $capacity
 * @property int|null $photo_album_id
 * @property string|null $description
 * @property string|null $place
 * @property Carbon $starts_at
 * @property Carbon|null $ends_at
 * @property int $going_count
 * @property int $ticket_price ціна квитка в сотих частках GC (0 — вхід вільний)
 * @property int $tickets_fee частка платформи після розрахунку
 * @property Carbon|null $tickets_settled_at коли гроші за квитки нараховано або повернено
 */
#[Fillable(['community_id', 'user_id', 'title', 'kind', 'description', 'place', 'address', 'capacity', 'photo_album_id', 'starts_at', 'ends_at', 'going_count', 'ticket_price', 'tickets_fee', 'tickets_settled_at'])]
class CommunityEvent extends Model
{
    public const MEETUP = 'meetup';

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime', 'capacity' => 'integer', 'ticket_price' => 'integer', 'tickets_settled_at' => 'datetime'];
    }

    /** @return BelongsTo<Community, $this> */
    public function community(): BelongsTo
    {
        return $this->belongsTo(Community::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
