<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Тренування з друзями: «аім щовівторка о 20:00», спільна серія тижнів і відмітка «був».
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $game_id
 * @property string $title
 * @property int $weekday 0 — понеділок
 * @property string $time HH:MM
 * @property int $streak
 * @property int $best_streak
 * @property Carbon|null $last_counted_on
 * @property-read User $user
 * @property-read Game|null $game
 */
#[Fillable(['user_id', 'game_id', 'title', 'weekday', 'time', 'streak', 'best_streak', 'last_counted_on'])]
class PartyTraining extends Model
{
    protected function casts(): array
    {
        return ['weekday' => 'integer', 'streak' => 'integer', 'best_streak' => 'integer', 'last_counted_on' => 'date'];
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

    /** @return BelongsToMany<User, $this> */
    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'party_training_members');
    }

    /** @return HasMany<PartyTrainingCheckin, $this> */
    public function checkins(): HasMany
    {
        return $this->hasMany(PartyTrainingCheckin::class);
    }
}
