<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Запис чи фото, які людина видалила сама (App\Services\Account\Trash).
 *
 * @property int $id
 * @property int $user_id
 * @property string $kind
 * @property int $item_id
 * @property Carbon $created_at
 */
#[Fillable(['user_id', 'kind', 'item_id', 'created_at'])]
class TrashItem extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }
}
