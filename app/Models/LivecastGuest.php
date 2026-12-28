<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Гість в ефірі: глядач проситься (черга), ведучий кличе — і той говорить голосом чи з камерою.
 *
 * @property int $id
 * @property int $livecast_id
 * @property int $user_id
 * @property string $status waiting | on_air | done
 * @property bool $camera
 * @property string|null $note
 * @property Carbon $created_at
 * @property-read User $user
 */
#[Fillable(['livecast_id', 'user_id', 'status', 'camera', 'note'])]
class LivecastGuest extends Model
{
    public const WAITING = 'waiting';

    public const ON_AIR = 'on_air';

    public const DONE = 'done';

    /** Скільки гостей одночасно в ефірі. */
    public const MAX_ON_AIR = 3;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['camera' => 'boolean'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
