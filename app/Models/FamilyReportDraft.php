<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Чернетка звіту сім’ї: бачить лише автор, у норми й рейтинг не йде, доки він сам не подасть звіт.
 *
 * @property int $id
 * @property int $family_id
 * @property int $member_id
 * @property string $type
 * @property Carbon $event_date
 * @property array<string, mixed>|null $data
 * @property string|null $description
 * @property string|null $game
 * @property string $source
 * @property Carbon $created_at
 * @property Carbon $updated_at
 */
#[Fillable(['family_id', 'member_id', 'type', 'event_date', 'data', 'description', 'game', 'source'])]
class FamilyReportDraft extends Model
{
    protected function casts(): array
    {
        return ['event_date' => 'date', 'data' => 'array'];
    }

    /**
     * @return BelongsTo<FamilyMember, $this>
     */
    public function member(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'member_id');
    }

    /**
     * @return HasMany<FamilyReportDraftShot, $this>
     */
    public function shots(): HasMany
    {
        return $this->hasMany(FamilyReportDraftShot::class, 'draft_id')->orderBy('id');
    }
}
