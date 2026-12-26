<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Історія мітки: хто поставив, пересунув, змінив, прибрав чи повернув.
 *
 * @property int $id
 * @property int $mark_id
 * @property int|null $member_id
 * @property string $action
 * @property string|null $note
 * @property CarbonInterface|null $created_at
 * @property-read FamilyMember|null $member
 */
#[Fillable(['mark_id', 'member_id', 'action', 'note', 'created_at'])]
class FamilyMapMarkLog extends Model
{
    public const UPDATED_AT = null;

    public const ACTIONS = ['create' => 'Поставлено', 'move' => 'Пересунуто', 'update' => 'Змінено', 'event' => 'Прикріплено до події', 'remove' => 'Прибрано', 'restore' => 'Повернуто'];

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function member(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'member_id');
    }
}
