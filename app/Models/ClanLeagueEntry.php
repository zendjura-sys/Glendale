<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Клан у сезоні ліги: рейтинг ELO й підсумки матчів.
 *
 * @property int $id
 * @property int $season_id
 * @property int $clan_id
 * @property int $rating
 * @property int $played
 * @property int $wins
 * @property int $draws
 * @property int $losses
 * @property int|null $place
 * @property int|null $joined_by
 */
#[Fillable(['season_id', 'clan_id', 'rating', 'played', 'wins', 'draws', 'losses', 'place', 'joined_by'])]
class ClanLeagueEntry extends Model
{
    /** Стартовий рейтинг ELO. */
    public const START_RATING = 1000;

    /**
     * @return BelongsTo<ClanLeagueSeason, $this>
     */
    public function season(): BelongsTo
    {
        return $this->belongsTo(ClanLeagueSeason::class, 'season_id');
    }

    /**
     * @return BelongsTo<Clan, $this>
     */
    public function clan(): BelongsTo
    {
        return $this->belongsTo(Clan::class);
    }

    /**
     * @return array<string, mixed>
     */
    public function toRow(int $place): array
    {
        return [
            'place' => $this->place ?? $place,
            'clan' => $this->clan->toCard(),
            'rating' => $this->rating,
            'played' => $this->played,
            'wins' => $this->wins,
            'draws' => $this->draws,
            'losses' => $this->losses,
        ];
    }
}
