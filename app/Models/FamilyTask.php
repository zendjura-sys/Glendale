<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Справа сім’ї: що зробити, кому й до коли (App\Services\Families\FamilyTasks).
 *
 * @property int $id
 * @property int $family_id
 * @property int|null $created_by
 * @property int|null $assignee_id
 * @property string $title
 * @property string|null $note
 * @property CarbonImmutable|null $due_on
 * @property string $status
 * @property Carbon|null $done_at
 * @property int|null $done_by
 * @property CarbonImmutable|null $reminded_on
 * @property-read Family|null $family
 * @property-read FamilyMember|null $creator
 * @property-read FamilyMember|null $assignee
 */
#[Fillable(['family_id', 'created_by', 'assignee_id', 'title', 'note', 'due_on', 'status', 'done_at', 'done_by', 'reminded_on'])]
class FamilyTask extends Model
{
    public const WAITING = 'waiting';

    public const TAKEN = 'taken';

    public const DONE = 'done';

    protected function casts(): array
    {
        return ['due_on' => 'immutable_date:Y-m-d', 'reminded_on' => 'immutable_date:Y-m-d', 'done_at' => 'datetime'];
    }

    /** @return BelongsTo<Family, $this> */
    public function family(): BelongsTo
    {
        return $this->belongsTo(Family::class);
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'created_by');
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function assignee(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'assignee_id');
    }
}
