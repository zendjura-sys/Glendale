<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Матч турніру: етап (upper / lower / final / swiss / group), раунд від 1, слот — місце в раунді.
 * Переможець іде в next_match_id (бік next_side), переможений — у loser_match_id (нижня сітка).
 *
 * @property int $id
 * @property int $tournament_id
 * @property string $stage
 * @property int|null $group_no
 * @property int|null $next_match_id
 * @property string|null $next_side
 * @property int|null $loser_match_id
 * @property string|null $loser_side
 * @property bool $done
 * @property Carbon|null $live_at
 * @property string|null $live_score
 * @property string|null $faceit_match_id
 * @property string|null $absent
 * @property int|null $disputed_by
 * @property string|null $dispute_reason
 * @property Carbon|null $disputed_at
 * @property int $round
 * @property int $slot
 * @property int|null $a_entry_id
 * @property int|null $b_entry_id
 * @property int|null $winner_entry_id
 * @property string|null $score
 */
#[Fillable(['tournament_id', 'stage', 'group_no', 'round', 'slot', 'a_entry_id', 'b_entry_id', 'winner_entry_id', 'score', 'next_match_id', 'next_side', 'loser_match_id', 'loser_side', 'done', 'live_at', 'live_score', 'faceit_match_id', 'absent', 'disputed_by', 'dispute_reason', 'disputed_at'])]
class TournamentMatch extends Model
{
    public const UPPER = 'upper';

    public const LOWER = 'lower';

    public const FINAL = 'final';

    public const SWISS = 'swiss';

    public const GROUP = 'group';

    protected $attributes = ['stage' => self::UPPER, 'done' => false];

    protected function casts(): array
    {
        return ['round' => 'integer', 'slot' => 'integer', 'group_no' => 'integer', 'done' => 'boolean', 'live_at' => 'datetime', 'disputed_at' => 'datetime'];
    }

    /** Матч справді відбувся (або зафіксовано неявку), а не закрився сам через вільний прохід. */
    public function played(): bool
    {
        return $this->done && $this->a_entry_id !== null && $this->b_entry_id !== null;
    }

    /** Переможений у зіграному матчі. */
    public function loserId(): ?int
    {
        if ($this->winner_entry_id === null || $this->a_entry_id === null || $this->b_entry_id === null) {
            return null;
        }

        return $this->winner_entry_id === $this->a_entry_id ? $this->b_entry_id : $this->a_entry_id;
    }
}
