<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Партнерство спільнот (група 15C): взаємні анонси подій. Запит від community до partner.
 *
 * @property int $id
 * @property int $community_id
 * @property int $partner_id
 * @property string $status pending | accepted
 * @property int|null $created_by
 * @property-read Community $community
 * @property-read Community $partner
 */
#[Fillable(['community_id', 'partner_id', 'status', 'created_by'])]
class CommunityPartner extends Model
{
    public const PENDING = 'pending';

    public const ACCEPTED = 'accepted';

    /** @return BelongsTo<Community, $this> */
    public function community(): BelongsTo
    {
        return $this->belongsTo(Community::class);
    }

    /** @return BelongsTo<Community, $this> */
    public function partner(): BelongsTo
    {
        return $this->belongsTo(Community::class, 'partner_id');
    }
}
