<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Запланований дзвінок у чаті. Тема — текст повідомлення-картки.
 *
 * @property int $id
 * @property int $message_id
 * @property int $conversation_id
 * @property CarbonInterface $starts_at
 * @property string|null $event_kind
 * @property int|null $event_id
 * @property CarbonInterface|null $reminded_at
 * @property CarbonInterface|null $cancelled_at
 */
#[Fillable(['message_id', 'conversation_id', 'starts_at', 'event_kind', 'event_id', 'reminded_at', 'cancelled_at'])]
class CallPlan extends Model
{
    /** За скільки хвилин нагадуємо й відкриваємо вхід. */
    public const LEAD_MINUTES = 10;

    /** Скільки годин після початку картка ще пускає в дзвінок. */
    public const OPEN_HOURS = 3;

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'reminded_at' => 'datetime', 'cancelled_at' => 'datetime'];
    }

    public function opensAt(): CarbonInterface
    {
        return $this->starts_at->copy()->subMinutes(self::LEAD_MINUTES);
    }

    public function endsAt(): CarbonInterface
    {
        return $this->starts_at->copy()->addHours(self::OPEN_HOURS);
    }

    public function isOpen(): bool
    {
        return $this->cancelled_at === null && $this->opensAt()->lessThanOrEqualTo(now()) && $this->endsAt()->isFuture();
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

    /** @return BelongsToMany<User, $this> */
    public function answers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'call_plan_answers')->withPivot('going');
    }
}
