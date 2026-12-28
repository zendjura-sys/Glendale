<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Матч ліги між двома кланами: виклик → прийняття → результат → підтвердження іншою стороною
 * (або спір, який вирішує модератор).
 *
 * @property int $id
 * @property int $season_id
 * @property int $home_clan_id
 * @property int $away_clan_id
 * @property string $status
 * @property Carbon|null $scheduled_at
 * @property int|null $home_score
 * @property int|null $away_score
 * @property int|null $reported_by_clan_id
 * @property int|null $reported_by
 * @property int|null $resolved_by
 * @property int|null $home_delta
 * @property int|null $away_delta
 * @property string|null $note
 * @property int|null $created_by
 * @property Carbon|null $confirmed_at
 * @property string|null $faceit_match_id
 * @property Carbon $created_at
 */
#[Fillable(['season_id', 'home_clan_id', 'away_clan_id', 'status', 'scheduled_at', 'home_score', 'away_score', 'reported_by_clan_id', 'reported_by', 'resolved_by', 'home_delta', 'away_delta', 'note', 'created_by', 'confirmed_at', 'faceit_match_id'])]
class ClanLeagueMatch extends Model
{
    public const CHALLENGED = 'challenged';

    public const ACCEPTED = 'accepted';

    public const DECLINED = 'declined';

    public const REPORTED = 'reported';

    public const CONFIRMED = 'confirmed';

    public const DISPUTED = 'disputed';

    public const RESOLVED = 'resolved';

    public const CANCELLED = 'cancelled';

    /** Стани, у яких матч ще не зіграно (між тими самими кланами — лише один такий). */
    public const PENDING = [self::CHALLENGED, self::ACCEPTED, self::REPORTED, self::DISPUTED];

    /** Стани із зарахованим результатом. */
    public const FINAL = [self::CONFIRMED, self::RESOLVED];

    public const LABELS = [
        self::CHALLENGED => 'Виклик',
        self::ACCEPTED => 'Прийнято',
        self::DECLINED => 'Відхилено',
        self::REPORTED => 'Чекає підтвердження',
        self::CONFIRMED => 'Зіграно',
        self::DISPUTED => 'Спір',
        self::RESOLVED => 'Вирішено модератором',
        self::CANCELLED => 'Скасовано',
    ];

    protected function casts(): array
    {
        return ['scheduled_at' => 'datetime', 'confirmed_at' => 'datetime'];
    }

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
    public function home(): BelongsTo
    {
        return $this->belongsTo(Clan::class, 'home_clan_id');
    }

    /**
     * @return BelongsTo<Clan, $this>
     */
    public function away(): BelongsTo
    {
        return $this->belongsTo(Clan::class, 'away_clan_id');
    }

    public function involves(int $clanId): bool
    {
        return $this->home_clan_id === $clanId || $this->away_clan_id === $clanId;
    }

    /**
     * @return array<string, mixed>
     */
    public function toCard(): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'status_label' => self::LABELS[$this->status] ?? $this->status,
            'home' => $this->home->toCard(),
            'away' => $this->away->toCard(),
            'scheduled_at' => $this->scheduled_at?->toIso8601String(),
            'home_score' => $this->home_score,
            'away_score' => $this->away_score,
            'home_delta' => $this->home_delta,
            'away_delta' => $this->away_delta,
            'reported_by_clan_id' => $this->reported_by_clan_id,
            'note' => $this->note,
            'faceit' => $this->faceit_match_id !== null,
            'created_at' => $this->created_at->toIso8601String(),
        ];
    }
}
