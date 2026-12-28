<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Мітка на мапі сім’ї. Прибрана мітка лишається в історії: її можна повернути.
 *
 * @property int $id
 * @property int $map_id
 * @property int|null $member_id
 * @property string $kind
 * @property string $title
 * @property string|null $note
 * @property float $x
 * @property float $y
 * @property CarbonInterface|null $removed_at
 * @property-read FamilyMap $map
 * @property-read FamilyMember|null $member
 * @property-read Collection<int, FamilyMapMarkLog> $logs
 * @property-read Collection<int, FamilyEvent> $events
 */
#[Fillable(['map_id', 'member_id', 'kind', 'title', 'note', 'x', 'y', 'removed_at'])]
class FamilyMapMark extends Model
{
    public const KINDS = ['meet' => 'Збір', 'asset' => 'Майно', 'territory' => 'Територія', 'work' => 'Робота', 'danger' => 'Небезпека'];

    public const MAX = 150;

    protected function casts(): array
    {
        return ['x' => 'float', 'y' => 'float', 'removed_at' => 'datetime'];
    }

    /** @return BelongsTo<FamilyMap, $this> */
    public function map(): BelongsTo
    {
        return $this->belongsTo(FamilyMap::class, 'map_id');
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function member(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'member_id');
    }

    /** @return HasMany<FamilyMapMarkLog, $this> */
    public function logs(): HasMany
    {
        return $this->hasMany(FamilyMapMarkLog::class, 'mark_id');
    }

    /** @return HasMany<FamilyEvent, $this> */
    public function events(): HasMany
    {
        return $this->hasMany(FamilyEvent::class, 'map_mark_id');
    }
}
