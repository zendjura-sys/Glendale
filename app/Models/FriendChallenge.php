<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Carbon;

/**
 * Виклик між друзями: «хто більше перемог у CS2 за тиждень».
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $game_id
 * @property string $title
 * @property string $source manual|faceit
 * @property Carbon $ends_at
 * @property int|null $winner_id
 * @property int|null $post_id
 * @property Carbon|null $closed_at
 * @property-read User $user
 * @property-read Game|null $game
 * @property-read User|null $winner
 */
#[Fillable(['user_id', 'game_id', 'title', 'source', 'ends_at', 'winner_id', 'post_id', 'closed_at'])]
class FriendChallenge extends Model
{
    public const SOURCES = ['manual', 'faceit'];

    protected function casts(): array
    {
        return ['ends_at' => 'datetime', 'closed_at' => 'datetime'];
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

    /** @return BelongsTo<User, $this> */
    public function winner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'winner_id');
    }

    /** @return BelongsToMany<User, $this> */
    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'friend_challenge_members')->withPivot('score');
    }
}
