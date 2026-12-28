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
 * @property string|null $identity доріжка однієї людини (запис кімнати)
 * @property int|null $podcast_episode_id випуск подкасту із запису кімнати
 * @property list<array{start: float, end: float, text: string}>|null $captions субтитри запису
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
#[Fillable(['user_id', 'kind', 'source_id', 'identity', 'podcast_episode_id', 'title', 'audio_only', 'egress_id', 'status', 'file_key', 'duration', 'size', 'error', 'captions', 'views', 'started_at', 'ended_at'])]
class BroadcastRecording extends Model
{
    public const LIVECAST = 'livecast';

    public const SHOW = 'show';

    /** Запис голосової кімнати в подкаст (усі разом) і доріжка однієї людини. */
    public const VOICE = 'voice';

    public const VOICE_TRACK = 'voice_track';

    public const PENDING = 'pending';

    public const RECORDING = 'recording';

    public const READY = 'ready';

    public const FAILED = 'failed';

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'audio_only' => 'boolean',
            'captions' => 'array',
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
        return match ($this->kind) {
            self::SHOW => 'show-',
            self::VOICE, self::VOICE_TRACK => 'gc-',
            default => 'livecast-',
        }.$this->source_id;
    }
}
