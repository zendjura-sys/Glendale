<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Один виклик вебхука застосунку розробника.
 *
 * @property int $id
 * @property int $developer_app_id
 * @property string $event
 * @property array<string, mixed> $payload
 * @property string $status pending|ok|failed
 * @property int|null $response_code
 * @property string|null $response_body уривок відповіді сервера розробника
 * @property int|null $duration_ms
 * @property int $attempts
 * @property string|null $error
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 * @property-read DeveloperApp $app
 */
class DeveloperWebhookDelivery extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_OK = 'ok';

    public const STATUS_FAILED = 'failed';

    protected $fillable = ['developer_app_id', 'event', 'payload', 'status', 'response_code', 'response_body', 'duration_ms', 'attempts', 'error'];

    protected function casts(): array
    {
        return ['payload' => 'array', 'response_code' => 'integer', 'duration_ms' => 'integer', 'attempts' => 'integer'];
    }

    /** @return array<string, mixed> */
    public function toLog(): array
    {
        return [
            'id' => $this->id,
            'event' => $this->event,
            'status' => $this->status,
            'code' => $this->response_code,
            'attempts' => $this->attempts,
            'error' => $this->error,
            'duration_ms' => $this->duration_ms,
            'response' => $this->response_body,
            'payload' => $this->payload,
            'at' => $this->created_at?->toIso8601String(),
        ];
    }

    /** @return BelongsTo<DeveloperApp, $this> */
    public function app(): BelongsTo
    {
        return $this->belongsTo(DeveloperApp::class, 'developer_app_id');
    }
}
