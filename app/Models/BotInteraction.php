<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Взаємодія з ботом: команда через «/» чи натиск кнопки. Токен відповіді діє 15 хвилин (як у Discord).
 *
 * @property int $id
 * @property int $developer_app_id
 * @property int|null $bot_install_id
 * @property int $conversation_id
 * @property int|null $user_id
 * @property int $type 2 — команда, 3 — компонент
 * @property array<string, mixed> $data
 * @property string $token_hash
 * @property int|null $message_id
 * @property int|null $response_message_id
 * @property Carbon|null $responded_at
 * @property Carbon $expires_at
 * @property-read DeveloperApp $app
 * @property-read Conversation $conversation
 * @property-read User|null $user
 */
#[Fillable(['developer_app_id', 'bot_install_id', 'conversation_id', 'user_id', 'type', 'data', 'token_hash', 'message_id', 'response_message_id', 'responded_at', 'expires_at'])]
class BotInteraction extends Model
{
    public const APPLICATION_COMMAND = 2;

    public const MESSAGE_COMPONENT = 3;

    public const TTL_MINUTES = 15;

    protected function casts(): array
    {
        return ['data' => 'array', 'responded_at' => 'datetime', 'expires_at' => 'datetime', 'type' => 'integer'];
    }

    /** @return BelongsTo<DeveloperApp, $this> */
    public function app(): BelongsTo
    {
        return $this->belongsTo(DeveloperApp::class, 'developer_app_id');
    }

    /** @return BelongsTo<Conversation, $this> */
    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function expired(): bool
    {
        return $this->expires_at->isPast();
    }
}
