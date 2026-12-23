<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Заявка власника сервера на партнерство. Партнерство безкоштовне й не пов’язане з платним просуванням.
 *
 * @property int $id
 * @property int $gta_server_id
 * @property int $user_id
 * @property string $status
 * @property string $message
 * @property string|null $review_note
 * @property int|null $reviewed_by
 * @property Carbon|null $reviewed_at
 * @property list<array{at: string, action: string, by: string, note: string|null}>|null $history
 * @property Carbon $created_at
 * @property-read GtaServer|null $server
 * @property-read User|null $user
 */
#[Fillable(['gta_server_id', 'user_id', 'status', 'message', 'review_note', 'reviewed_by', 'reviewed_at', 'history'])]
class ServerPartnership extends Model
{
    public const PENDING = 'pending';

    public const ACTIVE = 'active';

    public const REJECTED = 'rejected';

    public const REVOKED = 'revoked';

    /** Власник сам відкликав заявку чи вийшов із партнерства. */
    public const WITHDRAWN = 'withdrawn';

    public const STATUSES = [self::PENDING, self::ACTIVE, self::REJECTED, self::REVOKED, self::WITHDRAWN];

    protected function casts(): array
    {
        return ['reviewed_at' => 'datetime', 'history' => 'array'];
    }

    /**
     * @return BelongsTo<GtaServer, $this>
     */
    public function server(): BelongsTo
    {
        return $this->belongsTo(GtaServer::class, 'gta_server_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
