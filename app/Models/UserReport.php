<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Скарга на людину або її запис, коментар, фото, кліп, спільноту. Повідомлення чатів — MessageReport.
 *
 * @property int $id
 * @property int $user_id
 * @property int $reporter_id
 * @property string $subject_type user | post | comment | photo | moment | community
 * @property int $subject_id 0 — скарга на саму людину
 * @property string|null $excerpt
 * @property string $reason
 * @property string|null $comment
 * @property string $status
 * @property int|null $resolved_by
 * @property string|null $resolution
 * @property array{severity: string, reason: string}|null $ai_verdict Оцінка ШІ для модераторів
 * @property Carbon $created_at
 * @property Carbon|null $updated_at
 * @property-read User|null $user
 * @property-read User|null $reporter
 */
#[Fillable(['user_id', 'reporter_id', 'subject_type', 'subject_id', 'excerpt', 'reason', 'comment', 'status', 'resolved_by', 'resolution'])]
class UserReport extends Model
{
    protected function casts(): array
    {
        return ['ai_verdict' => 'array'];
    }

    public const REASONS = [
        'spam' => 'Спам або реклама',
        'abuse' => 'Образи, цькування',
        'impersonation' => 'Видає себе за іншого',
        'fake' => 'Фейкова сторінка',
        'scam' => 'Шахрайство',
        'cheat' => 'Читерство',
        // Сексуальне насильство над дітьми чи їх експлуатація (CSAE) — першочергово, див. /child-safety.
        'child_safety' => 'Загроза дитині, сексуальна експлуатація',
        'other' => 'Інше',
    ];

    public const PENDING = 'pending';

    public const RESOLVED = 'resolved';

    public const DISMISSED = 'dismissed';

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function reporter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reporter_id');
    }
}
