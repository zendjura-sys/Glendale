<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Серія спілкування з другом: дні поспіль, коли писали обоє.
 *
 * @property int $id
 * @property int $conversation_id
 * @property int $count
 * @property int $best
 * @property Carbon|null $last_day останній день, що зарахувався в серію
 * @property Carbon|null $day поточний день, у якому збираємо обох
 * @property list<int>|null $day_users хто вже написав сьогодні
 * @property Carbon|null $reminded_on
 * @property-read Conversation $conversation
 */
#[Fillable(['conversation_id', 'count', 'best', 'last_day', 'day', 'day_users', 'reminded_on'])]
class ChatStreak extends Model
{
    protected function casts(): array
    {
        return ['last_day' => 'date', 'day' => 'date', 'reminded_on' => 'date', 'day_users' => 'array', 'count' => 'integer', 'best' => 'integer'];
    }

    /** @return BelongsTo<Conversation, $this> */
    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }
}
