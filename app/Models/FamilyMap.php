<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Мапа сервера, яку керівництво сім’ї завантажило саме (чужих мап гри GameCon не дає).
 *
 * @property int $id
 * @property int $family_id
 * @property string $name
 * @property string $image_path закритий диск: бачать лише учасники
 * @property int $width
 * @property int $height
 * @property int|null $created_by
 * @property-read Family $family
 * @property-read Collection<int, FamilyMapMark> $marks
 */
#[Fillable(['family_id', 'name', 'image_path', 'width', 'height', 'created_by'])]
class FamilyMap extends Model
{
    public const MAX = 6;

    protected function casts(): array
    {
        return ['width' => 'integer', 'height' => 'integer'];
    }

    /** @return BelongsTo<Family, $this> */
    public function family(): BelongsTo
    {
        return $this->belongsTo(Family::class);
    }

    /** @return HasMany<FamilyMapMark, $this> */
    public function marks(): HasMany
    {
        return $this->hasMany(FamilyMapMark::class, 'map_id');
    }
}
