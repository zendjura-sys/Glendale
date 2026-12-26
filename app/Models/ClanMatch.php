<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Скрім — тренувальний матч двох кланів: пропозиція → згода → рахунок → підтвердження.
 *
 * @property int $id
 * @property int $clan_id
 * @property int $opponent_id
 * @property Carbon $starts_at
 * @property int|null $score_home
 * @property int|null $score_away
 * @property string|null $note
 * @property string $status
 * @property int|null $proposed_by_clan_id
 * @property int|null $reported_by_clan_id
 * @property int|null $created_by
 * @property Carbon|null $reported_at
 * @property Carbon|null $reminded_at
 * @property-read Clan $clan
 * @property-read Clan $opponent
 */
#[Fillable(['clan_id', 'opponent_id', 'starts_at', 'score_home', 'score_away', 'note', 'status', 'proposed_by_clan_id', 'reported_by_clan_id', 'created_by', 'reported_at', 'reminded_at'])]
class ClanMatch extends Model
{
    public const PENDING = 'pending';

    public const ACCEPTED = 'accepted';

    public const DECLINED = 'declined';

    public const CANCELLED = 'cancelled';

    public const REPORTED = 'reported';

    public const FINISHED = 'finished';

    /** Ще не завершені. */
    public const OPEN = [self::PENDING, self::ACCEPTED, self::REPORTED];

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'reported_at' => 'datetime', 'reminded_at' => 'datetime', 'score_home' => 'integer', 'score_away' => 'integer'];
    }

    /**
     * @return BelongsTo<Clan, $this>
     */
    public function clan(): BelongsTo
    {
        return $this->belongsTo(Clan::class, 'clan_id');
    }

    /**
     * @return BelongsTo<Clan, $this>
     */
    public function opponent(): BelongsTo
    {
        return $this->belongsTo(Clan::class, 'opponent_id');
    }

    public function involves(Clan $clan): bool
    {
        return in_array($clan->id, [$this->clan_id, $this->opponent_id], true);
    }

    public function other(Clan $clan): Clan
    {
        return $this->clan_id === $clan->id ? $this->opponent : $this->clan;
    }
}
