<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Кіновечір: голосування друзів за фільм і спільний перегляд у призначений час.
 *
 * @property int $id
 * @property int $host_id
 * @property string $title
 * @property CarbonImmutable $starts_at
 * @property string $status
 * @property int|null $winner_movie_id
 * @property string|null $party_code
 * @property CarbonImmutable|null $reminded_at
 */
#[Fillable(['host_id', 'title', 'starts_at', 'status', 'winner_movie_id', 'party_code', 'reminded_at'])]
class MovieNight extends Model
{
    public const VOTING = 'voting';

    public const STARTED = 'started';

    public const CANCELLED = 'cancelled';

    /** За скільки хвилин до початку нагадуємо гостям. */
    public const REMIND_MINUTES = 30;

    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'reminded_at' => 'datetime'];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function host(): BelongsTo
    {
        return $this->belongsTo(User::class, 'host_id');
    }

    /**
     * @return BelongsToMany<Movie, $this>
     */
    public function options(): BelongsToMany
    {
        return $this->belongsToMany(Movie::class, 'movie_night_options');
    }

    /**
     * @return BelongsToMany<User, $this>
     */
    public function guests(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'movie_night_guests')->withPivot('movie_id')->withTimestamps();
    }
}
