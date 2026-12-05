<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Історія майна: створено, взяв, повернув, закріпили, змінили стан.
 *
 * @property int $id
 * @property int $asset_id
 * @property int|null $member_id
 * @property int|null $target_member_id
 * @property string $action
 * @property string|null $note
 * @property Carbon|null $created_at
 */
#[Fillable(['asset_id', 'member_id', 'target_member_id', 'action', 'note', 'created_at'])]
class FamilyAssetLog extends Model
{
    public const UPDATED_AT = null;

    public const ACTIONS = ['create' => 'додав', 'take' => 'взяв', 'return' => 'повернув', 'assign' => 'закріпив', 'unassign' => 'зняв закріплення', 'condition' => 'змінив стан', 'update' => 'змінив опис', 'delete' => 'списав'];

    /** @return BelongsTo<FamilyMember, $this> */
    public function member(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'member_id');
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function target(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'target_member_id');
    }
}
