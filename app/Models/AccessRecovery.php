<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Прохання повернути доступ через підтримку (людина не має ні пошти, ні друзів-помічників).
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $ticket_id
 * @property string $contact_email
 * @property string $status
 * @property int|null $decided_by
 * @property Carbon|null $release_at
 * @property Carbon $created_at
 * @property-read User $user
 */
#[Fillable(['user_id', 'ticket_id', 'contact_email', 'status', 'decided_by', 'release_at'])]
class AccessRecovery extends Model
{
    public const PENDING = 'pending';

    public const APPROVED = 'approved';

    public const SENT = 'sent';

    public const DONE = 'done';

    public const REJECTED = 'rejected';

    public const CANCELLED = 'cancelled';

    /** Стани, коли власник ще може все зупинити. */
    public const OPEN = [self::PENDING, self::APPROVED, self::SENT];

    protected function casts(): array
    {
        return ['release_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
