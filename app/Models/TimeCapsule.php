<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Капсула часу: лист собі, другу чи сім’ї; текст видно лише після дня відкриття.
 *
 * @property int $id
 * @property int $author_id
 * @property string $to_type
 * @property int|null $to_id
 * @property string $body
 * @property CarbonImmutable $open_at
 * @property CarbonImmutable|null $delivered_at
 * @property CarbonImmutable $created_at
 * @property-read User $author
 */
class TimeCapsule extends Model
{
    public const TO = ['self', 'user', 'family'];

    protected $fillable = ['author_id', 'to_type', 'to_id', 'body', 'open_at', 'delivered_at'];

    protected function casts(): array
    {
        return ['open_at' => 'immutable_datetime', 'delivered_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }

    /**
     * Капсули, адресовані людині (собі, їй особисто чи її сім’ї).
     *
     * @param  Builder<TimeCapsule>  $query
     * @return Builder<TimeCapsule>
     */
    public function scopeFor(Builder $query, User $user): Builder
    {
        $families = FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->pluck('family_id');

        return $query->where(function (Builder $q) use ($user, $families) {
            $q->where(fn (Builder $s) => $s->where('to_type', 'self')->where('author_id', $user->id))
                ->orWhere(fn (Builder $s) => $s->where('to_type', 'user')->where('to_id', $user->id))
                ->orWhere(fn (Builder $s) => $s->where('to_type', 'family')->whereIn('to_id', $families));
        });
    }

    /**
     * Хто отримує сповіщення про відкриття.
     *
     * @return list<int>
     */
    public function recipientIds(): array
    {
        return array_values(match ($this->to_type) {
            'self' => [$this->author_id],
            'user' => [(int) $this->to_id],
            default => FamilyMember::query()->where('family_id', $this->to_id)->where('status', FamilyMember::STATUS_ACTIVE)
                ->pluck('user_id')->map(fn ($id) => (int) $id)->all(),
        });
    }
}
