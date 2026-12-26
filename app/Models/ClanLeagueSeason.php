<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Сезон ліги кланів.
 *
 * @property int $id
 * @property string $title
 * @property int|null $game_id
 * @property Carbon $starts_at
 * @property Carbon $ends_at
 * @property string $status
 * @property int|null $created_by
 * @property Carbon|null $finished_at
 */
#[Fillable(['title', 'game_id', 'starts_at', 'ends_at', 'status', 'created_by', 'finished_at'])]
class ClanLeagueSeason extends Model
{
    public const STATUS_OPEN = 'open';

    public const STATUS_FINISHED = 'finished';

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'ends_at' => 'datetime', 'finished_at' => 'datetime'];
    }

    /**
     * @return BelongsTo<Game, $this>
     */
    public function game(): BelongsTo
    {
        return $this->belongsTo(Game::class);
    }

    /**
     * @return HasMany<ClanLeagueEntry, $this>
     */
    public function entries(): HasMany
    {
        return $this->hasMany(ClanLeagueEntry::class, 'season_id');
    }

    /**
     * @return HasMany<ClanLeagueMatch, $this>
     */
    public function matches(): HasMany
    {
        return $this->hasMany(ClanLeagueMatch::class, 'season_id');
    }

    public function isOpen(): bool
    {
        return $this->status === self::STATUS_OPEN;
    }

    /** Чи йде сезон зараз: відкритий і в межах дат (матчі грають лише тоді). */
    public function isLive(): bool
    {
        return $this->isOpen() && $this->starts_at->lte(now()) && $this->ends_at->gte(now());
    }

    /**
     * @return array<string, mixed>
     */
    public function toCard(): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'status' => $this->status,
            'is_live' => $this->isLive(),
            'starts_at' => $this->starts_at->toIso8601String(),
            'ends_at' => $this->ends_at->toIso8601String(),
            'finished_at' => $this->finished_at?->toIso8601String(),
            'game' => $this->relationLoaded('game') ? $this->game?->toCard() : null,
        ];
    }
}
