<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $community_ama_id
 * @property int $user_id
 * @property string $body
 * @property string|null $answer
 * @property Carbon|null $answered_at
 * @property int $votes
 * @property Carbon $created_at
 * @property-read CommunityAma $ama
 * @property-read User $user
 */
#[Fillable(['community_ama_id', 'user_id', 'body', 'answer', 'answered_at', 'votes'])]
class CommunityAmaQuestion extends Model
{
    protected function casts(): array
    {
        return ['answered_at' => 'datetime', 'votes' => 'integer'];
    }

    /** @return BelongsTo<CommunityAma, $this> */
    public function ama(): BelongsTo
    {
        return $this->belongsTo(CommunityAma::class, 'community_ama_id');
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
