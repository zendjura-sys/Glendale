<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Запис ефіру (VOD) LiveCast або GameCast. Файл лежить у S3-сховищі (ключ file_key),
 * пише його LiveKit Egress. Видаляє лише власник — автоматика нічого не прибирає.
 *
 * @property int $id
 * @property int $user_id
 * @property string $kind livecast | show
 * @property int $source_id
 * @property string $title
 * @property bool $audio_only
 * @property string|null $egress_id
 * @property string $status pending | recording | ready | failed
 * @property string|null $file_key
 * @property int|null $duration секунди
 * @property int|null $size байти
 * @property string|null $error
 * @property int $views
 * @property Carbon|null $started_at
 * @property Carbon|null $ended_at
 * @property Carbon|null $created_at
 */
#[Fillable(['user_id', 'kind', 'source_id', 'title', 'audio_only', 'egress_id', 'status', 'file_key', 'duration', 'size', 'error', 'views', 'started_at', 'ended_at'])]
class BroadcastRecording extends Model
{
    public const LIVECAST = 'livecast';

    public const SHOW = 'show';

    public const PENDING = 'pending';

    public const RECORDING = 'recording';

    public const READY = 'ready';

    public const FAILED = 'failed';

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'audio_only' => 'boolean',
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return HasMany<BroadcastRecordingMark, $this> */
    public function marks(): HasMany
    {
        return $this->hasMany(BroadcastRecordingMark::class)->orderBy('at');
    }

    public function room(): string
    {
        return ($this->kind === self::SHOW ? 'show-' : 'livecast-').$this->source_id;
    }
}
