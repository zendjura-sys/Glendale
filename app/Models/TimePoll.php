<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * «Коли всім зручно»: опитування часу в груповому чаті. Тема — текст повідомлення-картки.
 *
 * @property int $id
 * @property int $message_id
 * @property int $conversation_id
 * @property CarbonInterface|null $closed_at
 * @property string|null $outcome
 * @property int|null $chosen_id
 * @property-read Collection<int, TimePollOption> $options
 */
#[Fillable(['message_id', 'conversation_id', 'closed_at', 'outcome', 'chosen_id'])]
class TimePoll extends Model
{
    public const CALL = 'call';

    public const EVENT = 'event';

    protected function casts(): array
    {
        return ['closed_at' => 'datetime'];
    }

    /** @return HasMany<TimePollOption, $this> */
    public function options(): HasMany
    {
        return $this->hasMany(TimePollOption::class)->orderBy('starts_at');
    }

    /** @return BelongsTo<Message, $this> */
    public function message(): BelongsTo
    {
        return $this->belongsTo(Message::class)->withTrashed();
    }

    /** @return BelongsTo<Conversation, $this> */
    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }
}
