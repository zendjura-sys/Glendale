<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * «Нагадати про це повідомлення»: бачить лише той, хто поставив.
 *
 * @property int $id
 * @property int $user_id
 * @property int $message_id
 * @property Carbon $remind_at
 */
#[Fillable(['user_id', 'message_id', 'remind_at'])]
class MessageReminder extends Model
{
    protected function casts(): array
    {
        return ['remind_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Message, $this> */
    public function message(): BelongsTo
    {
        return $this->belongsTo(Message::class)->withTrashed();
    }
}
