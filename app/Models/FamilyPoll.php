<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Голосування сім’ї: рішення («купуємо бізнес?») чи вибори (кандидати — учасники).
 * Кворум — відсоток учасників з правом голосу, які мають проголосувати, щоб підсумок був дійсним.
 *
 * @property int $id
 * @property int $family_id
 * @property int|null $author_member_id
 * @property string $kind
 * @property string $question
 * @property list<array{label: string, member_id?: int|null}> $options
 * @property bool $secret
 * @property int $quorum
 * @property int $min_rank
 * @property Carbon $ends_at
 * @property Carbon|null $closed_at
 * @property array{counts: list<int>, voted: int, eligible: int, quorum_met: bool, winner: int|null}|null $result
 * @property Carbon|null $created_at
 */
#[Fillable(['family_id', 'author_member_id', 'kind', 'question', 'options', 'secret', 'quorum', 'min_rank', 'ends_at', 'closed_at', 'result'])]
class FamilyPoll extends Model
{
    public const KINDS = ['decision' => 'Рішення', 'election' => 'Вибори'];

    public const MAX_OPTIONS = 10;

    protected function casts(): array
    {
        return [
            'options' => 'array',
            'secret' => 'boolean',
            'ends_at' => 'datetime',
            'closed_at' => 'datetime',
            'result' => 'array',
        ];
    }

    /** @return BelongsTo<FamilyMember, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(FamilyMember::class, 'author_member_id');
    }

    /** @return HasMany<FamilyPollVote, $this> */
    public function votes(): HasMany
    {
        return $this->hasMany(FamilyPollVote::class, 'poll_id');
    }

    public function isOpen(): bool
    {
        return $this->closed_at === null && $this->ends_at->isFuture();
    }
}
