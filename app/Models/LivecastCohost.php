<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Співведучий спільного ефіру: ведучий запрошує стримера, той приймає й виходить у той самий ефір
 * (своя трансляція з застосунку чи ПК-студії) — глядачі бачать усіх сіткою чи у фокусі, чат один.
 *
 * @property int $id
 * @property int $livecast_id
 * @property int $user_id
 * @property string $status invited | live | left
 * @property Carbon $created_at
 * @property-read User $user
 * @property-read Livecast $livecast
 */
#[Fillable(['livecast_id', 'user_id', 'status'])]
class LivecastCohost extends Model
{
    public const INVITED = 'invited';

    public const LIVE = 'live';

    public const LEFT = 'left';

    /** Співведучих у ефірі, крім ведучого (разом — до 4 стримерів). */
    public const MAX = 3;

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Livecast, $this> */
    public function livecast(): BelongsTo
    {
        return $this->belongsTo(Livecast::class);
    }
}
