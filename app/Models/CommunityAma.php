<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * AMA спільноти (група 15): гість чи керівник відповідає на питання учасників.
 *
 * @property int $id
 * @property int $community_id
 * @property int $host_id
 * @property int|null $created_by
 * @property string $title
 * @property Carbon|null $starts_at
 * @property string $status open | live | done
 * @property Carbon $created_at
 * @property-read Community $community
 * @property-read User $host
 */
#[Fillable(['community_id', 'host_id', 'created_by', 'title', 'starts_at', 'status'])]
class CommunityAma extends Model
{
    public const OPEN = 'open';

    public const LIVE = 'live';

    public const DONE = 'done';

    protected function casts(): array
    {
        return ['starts_at' => 'datetime'];
    }

    /** @return BelongsTo<Community, $this> */
    public function community(): BelongsTo
    {
        return $this->belongsTo(Community::class);
    }

    /** @return BelongsTo<User, $this> */
    public function host(): BelongsTo
    {
        return $this->belongsTo(User::class, 'host_id');
    }

    /** @return HasMany<CommunityAmaQuestion, $this> */
    public function questions(): HasMany
    {
        return $this->hasMany(CommunityAmaQuestion::class);
    }
}
