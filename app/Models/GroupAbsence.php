<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Відпустка в сім’ї чи клані. Дати — київські дні, обидві включно.
 *
 * @property int $id
 * @property string $group_kind
 * @property int $group_id
 * @property int $user_id
 * @property CarbonImmutable $starts_on
 * @property CarbonImmutable $ends_on
 * @property string|null $reason
 * @property CarbonImmutable|null $returned_at
 */
#[Fillable(['group_kind', 'group_id', 'user_id', 'starts_on', 'ends_on', 'reason', 'returned_at'])]
class GroupAbsence extends Model
{
    protected function casts(): array
    {
        return ['starts_on' => 'immutable_date:Y-m-d', 'ends_on' => 'immutable_date:Y-m-d', 'returned_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Відпустка вже почалася (на вказаний київський день). */
    public function started(string $day): bool
    {
        return $this->starts_on->toDateString() <= $day;
    }
}
