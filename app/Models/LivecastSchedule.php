<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Запланований ефір: за годину до старту — автоанонс у стрічці, Discord і Telegram (кросптинг) і друзям.
 *
 * @property int $id
 * @property int $host_id
 * @property string $title
 * @property string|null $category
 * @property Carbon $starts_at
 * @property Carbon|null $announced_at
 * @property int|null $livecast_id
 * @property-read User $host
 */
#[Fillable(['host_id', 'title', 'category', 'starts_at', 'announced_at', 'livecast_id'])]
class LivecastSchedule extends Model
{
    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['starts_at' => 'datetime', 'announced_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function host(): BelongsTo
    {
        return $this->belongsTo(User::class, 'host_id');
    }
}
