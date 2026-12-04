<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Майно сім’ї: машина, будинок, бізнес. owner — за ким закріплено назавжди (може бути ніхто),
 * holder — у кого зараз (взяв покататись / на зміну).
 *
 * @property int $id
 * @property int $family_id
 * @property string $kind
 * @property string $name
 * @property string|null $details
 * @property string $condition
 * @property int|null $owner_member_id
 * @property int|null $holder_member_id
 * @property Carbon|null $taken_at
 * @property string|null $note
 * @property string|null $external_id
 * @property Carbon|null $synced_at
 */
#[Fillable(['family_id', 'kind', 'name', 'details', 'condition', 'owner_member_id', 'holder_member_id', 'taken_at', 'note', 'external_id', 'synced_at'])]
class FamilyAsset extends Model
{
    public const KINDS = ['car' => 'Машина', 'house' => 'Будинок', 'business' => 'Бізнес', 'other' => 'Інше'];

    public const CONDITIONS = ['good' => 'Справне', 'worn' => 'Потребує ремонту', 'broken' => 'Зламане'];

    public const MAX = 200;

    protected function casts(): array
    {
        return ['taken_at' => 'datetime', 'synced_at' => 'datetime'];
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function owner(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'owner_member_id');
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function holder(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'holder_member_id');
    }

    /** @return HasMany<FamilyAssetLog, $this> */
    public function logs(): HasMany
    {
        return $this->hasMany(FamilyAssetLog::class, 'asset_id');
    }
}
