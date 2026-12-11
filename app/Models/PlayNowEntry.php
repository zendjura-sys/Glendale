<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Table;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * «Хочу грати зараз»: людина в черзі підбору на кілька хвилин.
 *
 * @property int $id
 * @property int $user_id
 * @property int $game_id
 * @property int $size Скільки людей шукає (1–4)
 * @property int|null $party_post_id Паті, у яку підібрало
 * @property Carbon $expires_at
 * @property-read User $user
 * @property-read Game $game
 */
#[Table('play_now_queue')]
#[Fillable(['user_id', 'game_id', 'size', 'party_post_id', 'expires_at'])]
class PlayNowEntry extends Model
{
    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'size' => 'integer'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Game, $this> */
    public function game(): BelongsTo
    {
        return $this->belongsTo(Game::class);
    }
}
