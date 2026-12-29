<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Партнерська програма людини: заявка → рішення адміністратора (програму й строк можна змінити).
 *
 * @property int $id
 * @property int $user_id
 * @property string $program
 * @property string $status
 * @property string|null $note
 * @property string|null $link
 * @property Carbon|null $until
 * @property int|null $reviewed_by
 * @property string|null $review_note
 * @property Carbon|null $reviewed_at
 * @property Carbon|null $created_at
 * @property-read User|null $user
 * @property-read User|null $reviewer
 */
class PartnerGrant extends Model
{
    public const PENDING = 'pending';

    public const ACTIVE = 'active';

    public const REJECTED = 'rejected';

    public const REVOKED = 'revoked';

    public const STATUSES = [self::PENDING, self::ACTIVE, self::REJECTED, self::REVOKED];

    protected $fillable = ['user_id', 'program', 'status', 'note', 'link', 'until', 'reviewed_by', 'review_note', 'reviewed_at'];

    protected function casts(): array
    {
        return ['until' => 'datetime', 'reviewed_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<User, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /**
     * @param  Builder<PartnerGrant>  $query
     * @return Builder<PartnerGrant>
     */
    public function scopeWorking(Builder $query): Builder
    {
        return $query->where('status', self::ACTIVE)->where(fn (Builder $q) => $q->whereNull('until')->orWhere('until', '>', now()));
    }

    public function isWorking(): bool
    {
        return $this->status === self::ACTIVE && ($this->until === null || $this->until->isFuture());
    }
}
