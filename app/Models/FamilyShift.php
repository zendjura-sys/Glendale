<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Зміна чи чергування в сім’ї. Без учасника — вільна: будь-хто може її взяти.
 * Хто взяв зміну — бригадир; інші можуть проситися в напарники, бригадир їх схвалює.
 *
 * @property int $id
 * @property int $family_id
 * @property string $title
 * @property string|null $note
 * @property Carbon $starts_at
 * @property Carbon $ends_at
 * @property int|null $member_id
 * @property int|null $created_by
 * @property array{type: string, tier: string|null, count: int}|null $goal
 * @property int $progress
 * @property Carbon|null $completed_at
 * @property Carbon|null $reminded_at
 * @property Carbon|null $swap_requested_at
 * @property string|null $swap_note
 * @property int|null $swap_member_id
 * @property Carbon|null $reminded_soon_at
 * @property Carbon|null $summarized_at
 * @property Carbon|null $checked_in_at
 * @property Carbon|null $checked_out_at
 * @property Carbon|null $reminded_end_at
 * @property-read FamilyMember|null $swapMember
 * @property-read FamilyMember|null $member
 * @property-read Collection<int, FamilyShiftPartner> $partners
 */
#[Fillable(['family_id', 'title', 'note', 'goal', 'progress', 'completed_at', 'starts_at', 'ends_at', 'member_id', 'created_by', 'swap_requested_at', 'swap_note', 'swap_member_id'])]
class FamilyShift extends Model
{
    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime', 'goal' => 'array', 'completed_at' => 'datetime', 'reminded_at' => 'datetime', 'swap_requested_at' => 'datetime', 'reminded_soon_at' => 'datetime', 'summarized_at' => 'datetime', 'checked_in_at' => 'datetime', 'checked_out_at' => 'datetime', 'reminded_end_at' => 'datetime'];
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function member(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'member_id');
    }

    /**
     * Хто запропонував підмінити, поки бригадир шукає заміну.
     *
     * @return BelongsTo<FamilyMember, $this>
     */
    public function swapMember(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'swap_member_id');
    }

    /** @return HasMany<FamilyShiftPartner, $this> */
    public function partners(): HasMany
    {
        return $this->hasMany(FamilyShiftPartner::class, 'shift_id')->orderBy('id');
    }

    /** Скільки хвилин бригадир відпрацював за відмітками «почав / закінчив» (0 — не відмічався). */
    public function workedMinutes(): int
    {
        if ($this->checked_in_at === null) {
            return 0;
        }

        return max(0, (int) $this->checked_in_at->diffInMinutes($this->checked_out_at ?? now()));
    }
}
