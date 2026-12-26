<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Спільна добірка — дошка закладок паті, клану чи сім’ї.
 *
 * @property int $id
 * @property string $scope party | clan | family
 * @property int $scope_id
 * @property string $title
 * @property int|null $created_by
 */
#[Fillable(['scope', 'scope_id', 'title', 'created_by'])]
class SharedCollection extends Model
{
    public const SCOPES = ['party', 'clan', 'family'];

    /** @return HasMany<SharedCollectionItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(SharedCollectionItem::class);
    }
}
