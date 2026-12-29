<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Скарга людини на бота (каталог / сторінка встановлення). Одна відкрита на людину й бота.
 *
 * @property int $id
 * @property int $developer_app_id
 * @property int $user_id
 * @property string $reason
 * @property string|null $note
 * @property string $status open | resolved
 * @property int|null $resolved_by
 * @property Carbon|null $resolved_at
 * @property Carbon|null $created_at
 */
class BotReport extends Model
{
    public const REASONS = [
        'spam' => 'Спам або реклама',
        'abuse' => 'Образи чи цькування',
        'scam' => 'Шахрайство, крадіжка даних',
        'nsfw' => 'Неприйнятний вміст',
        'broken' => 'Не працює як описано',
        'other' => 'Інше',
    ];

    protected $fillable = ['developer_app_id', 'user_id', 'reason', 'note', 'status', 'resolved_by', 'resolved_at'];

    protected function casts(): array
    {
        return ['resolved_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<DeveloperApp, $this> */
    public function app(): BelongsTo
    {
        return $this->belongsTo(DeveloperApp::class, 'developer_app_id');
    }
}
