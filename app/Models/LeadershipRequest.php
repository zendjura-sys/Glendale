<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Зміна лідера сім’ї, клану чи спільноти: пропозиція лідера або прохання замінити зниклого.
 *
 * @property int $id
 * @property string $kind
 * @property int $subject_id
 * @property string $type
 * @property int|null $leader_id
 * @property int $user_id
 * @property string $status
 * @property Carbon $due_at
 * @property Carbon|null $decided_at
 * @property Carbon $created_at
 * @property-read User $user
 */
#[Fillable(['kind', 'subject_id', 'type', 'leader_id', 'user_id', 'status', 'due_at', 'decided_at'])]
class LeadershipRequest extends Model
{
    public const OFFER = 'offer';

    public const CLAIM = 'claim';

    public const PENDING = 'pending';

    public const ACCEPTED = 'accepted';

    public const DECLINED = 'declined';

    public const CANCELLED = 'cancelled';

    public const EXPIRED = 'expired';

    protected function casts(): array
    {
        return ['due_at' => 'datetime', 'decided_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
