<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Варіант часу в «Коли всім зручно».
 *
 * @property int $id
 * @property int $time_poll_id
 * @property CarbonInterface $starts_at
 */
#[Fillable(['time_poll_id', 'starts_at'])]
class TimePollOption extends Model
{
    public const ANSWERS = ['yes', 'maybe', 'no'];

    public $timestamps = false;

    protected function casts(): array
    {
        return ['starts_at' => 'datetime'];
    }

    /** @return BelongsToMany<User, $this> */
    public function answers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'time_poll_answers', 'option_id', 'user_id')->withPivot('answer');
    }
}
