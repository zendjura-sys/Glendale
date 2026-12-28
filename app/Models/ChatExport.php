<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Збережене листування: pending → ready (або failed); файл на приватному диску, діє добу.
 *
 * @property int $id
 * @property int $user_id
 * @property int $conversation_id
 * @property Carbon $from_day
 * @property Carbon $to_day
 * @property string $timezone
 * @property bool $photos
 * @property string $status
 * @property string|null $path
 * @property int $size
 * @property int $messages_count
 * @property Carbon|null $expires_at
 * @property Carbon $created_at
 * @property-read User|null $user
 * @property-read Conversation|null $conversation
 */
#[Fillable(['user_id', 'conversation_id', 'from_day', 'to_day', 'timezone', 'photos', 'status', 'path', 'size', 'messages_count', 'expires_at'])]
class ChatExport extends Model
{
    public const HOURS = 24;

    protected function casts(): array
    {
        return ['from_day' => 'date', 'to_day' => 'date', 'photos' => 'boolean', 'expires_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Conversation, $this> */
    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    public function downloadable(): bool
    {
        return $this->status === 'ready' && $this->path !== null && $this->expires_at?->isFuture();
    }

    public function fileName(): string
    {
        return 'gamecon-chat-'.$this->conversation_id.'-'.$this->from_day->format('Y-m-d').'_'.$this->to_day->format('Y-m-d').'.html';
    }

    /**
     * @return array<string, mixed>
     */
    public function toCard(): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'from' => $this->from_day->format('Y-m-d'),
            'to' => $this->to_day->format('Y-m-d'),
            'photos' => $this->photos,
            'size' => $this->size,
            'messages' => $this->messages_count,
            'expires_at' => $this->expires_at?->toIso8601String(),
            'name' => $this->fileName(),
        ];
    }
}
