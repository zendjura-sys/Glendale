<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * «Чекаю» для кіно: фільм, серіал чи новий сезон (label — «Сезон 3»), дата виходу, якщо відома.
 *
 * @property int $id
 * @property int $user_id
 * @property int $movie_id
 * @property string|null $label
 * @property Carbon|null $release_on
 * @property Carbon|null $notified_at
 * @property Carbon $created_at
 * @property-read User $user
 * @property-read Movie $movie
 */
#[Fillable(['user_id', 'movie_id', 'label', 'release_on', 'notified_at'])]
class MovieAnticipation extends Model
{
    protected function casts(): array
    {
        return ['release_on' => 'date', 'notified_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Movie, $this> */
    public function movie(): BelongsTo
    {
        return $this->belongsTo(Movie::class);
    }
}
