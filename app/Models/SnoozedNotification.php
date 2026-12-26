<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Відкладене сповіщення: зі списку зникло, у вказаний час повернеться новим.
 *
 * @property string $id
 * @property int $user_id
 * @property string $type
 * @property array<string, mixed> $data
 * @property Carbon $remind_at
 */
#[Fillable(['id', 'user_id', 'type', 'data', 'remind_at'])]
class SnoozedNotification extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected function casts(): array
    {
        return ['data' => 'array', 'remind_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
