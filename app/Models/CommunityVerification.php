<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Заявка на значок верифікації сім’ї, клану чи гільдії. Спільнота працює й без нього.
 *
 * @property int $id
 * @property string $subject_type
 * @property int $subject_id
 * @property int $user_id
 * @property string $kind
 * @property string|null $note
 * @property string|null $link
 * @property string $status
 * @property int|null $reviewed_by
 * @property string|null $review_note
 * @property Carbon|null $reviewed_at
 * @property Carbon|null $created_at
 * @property-read User|null $user
 */
#[Fillable(['subject_type', 'subject_id', 'user_id', 'kind', 'note', 'link', 'status', 'reviewed_by', 'review_note', 'reviewed_at'])]
class CommunityVerification extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_APPROVED = 'approved';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_REVOKED = 'revoked';

    protected function casts(): array
    {
        return ['reviewed_at' => 'datetime'];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
