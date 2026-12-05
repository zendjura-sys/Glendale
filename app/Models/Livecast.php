<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * LiveCast: нативний відеострім LiveKit «livecast-{id}» — окремо від GameCast і Twitch/YouTube.
 *
 * @property int $id
 * @property int $host_id
 * @property string $title
 * @property string|null $category
 * @property array<int, array{provider: string, name: string, url: string}>|null $donations
 * @property string $status live | ended
 * @property int $viewers
 * @property int $peak_viewers
 * @property int $likes_count
 * @property Carbon|null $started_at
 * @property Carbon|null $ended_at
 * @property list<array{kind: string, target: int}>|null $goals Цілі ефіру на екрані
 * @property int|null $raid_to_id Куди ведучий повів глядачів після ефіру
 * @property int|null $raid_viewers
 * @property list<array{at: int, label: string, score: int}>|null $highlights ШІ-таймкоди після ефіру
 * @property string|null $cover_path Обкладинка ефіру (диск public)
 * @property string $co_layout Спільний ефір: grid | focus
 * @property int|null $co_focus Хто у фокусі (user id)
 * @property list<string>|null $restream Платформи рестріму з ПК-студії
 */
#[Fillable(['host_id', 'title', 'category', 'donations', 'status', 'viewers', 'peak_viewers', 'likes_count', 'started_at', 'ended_at', 'goals', 'raid_to_id', 'raid_viewers', 'highlights', 'cover_path', 'co_layout', 'co_focus', 'restream'])]
class Livecast extends Model
{
    public const LIVE = 'live';

    public const ENDED = 'ended';

    protected $table = 'livecasts';

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'donations' => 'array',
            'goals' => 'array',
            'highlights' => 'array',
            'restream' => 'array',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function host(): BelongsTo
    {
        return $this->belongsTo(User::class, 'host_id');
    }

    /** @return HasMany<LivecastMessage, $this> */
    public function messages(): HasMany
    {
        return $this->hasMany(LivecastMessage::class);
    }

    public function livekitName(): string
    {
        return 'livecast-'.$this->id;
    }

    public function isLive(): bool
    {
        return $this->status === self::LIVE;
    }
}
