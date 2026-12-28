<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * «Ставка ефіру»: глядачі голосують, у що стример грає далі (2–5 варіантів, таймер).
 *
 * @property int $id
 * @property int $livecast_id
 * @property string $question
 * @property list<string> $options
 * @property Carbon|null $closes_at
 * @property Carbon|null $closed_at
 * @property Carbon $created_at
 */
#[Fillable(['livecast_id', 'question', 'options', 'closes_at', 'closed_at'])]
class LivecastPoll extends Model
{
    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['options' => 'array', 'closes_at' => 'datetime', 'closed_at' => 'datetime'];
    }

    /** @return BelongsTo<Livecast, $this> */
    public function livecast(): BelongsTo
    {
        return $this->belongsTo(Livecast::class);
    }

    public function isOpen(): bool
    {
        return $this->closed_at === null && ($this->closes_at === null || $this->closes_at->isFuture());
    }
}
