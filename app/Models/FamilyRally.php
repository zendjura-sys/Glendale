<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Терміновий збір сім’ї: «потрібна допомога, їдьте сюди». Живе 15 хвилин.
 *
 * @property int $id
 * @property int $family_id
 * @property int $member_id
 * @property int|null $mark_id
 * @property string $place
 * @property string|null $note
 * @property CarbonInterface $expires_at
 * @property CarbonInterface $created_at
 * @property-read Family $family
 * @property-read FamilyMember $member
 * @property-read FamilyMapMark|null $mark
 * @property-read Collection<int, FamilyMember> $replies
 */
#[Fillable(['family_id', 'member_id', 'mark_id', 'place', 'note', 'expires_at'])]
class FamilyRally extends Model
{
    /** Через скільки хвилин збір закривається сам. */
    public const MINUTES = 15;

    /** Пауза між зборами однієї сім’ї. */
    public const PAUSE_MINUTES = 5;

    protected function casts(): array
    {
        return ['expires_at' => 'datetime'];
    }

    /** @return BelongsTo<Family, $this> */
    public function family(): BelongsTo
    {
        return $this->belongsTo(Family::class);
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function member(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'member_id');
    }

    /** @return BelongsTo<FamilyMapMark, $this> */
    public function mark(): BelongsTo
    {
        return $this->belongsTo(FamilyMapMark::class, 'mark_id');
    }

    /** @return BelongsToMany<FamilyMember, $this> */
    public function replies(): BelongsToMany
    {
        return $this->belongsToMany(FamilyMember::class, 'family_rally_replies', 'rally_id', 'member_id')->withPivot('going');
    }
}
