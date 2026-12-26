<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Копія налаштувань ПК-програми з одного комп’ютера (сцени, клавіші, вигляд).
 *
 * @property int $id
 * @property int $user_id
 * @property string $device
 * @property string $platform
 * @property int $format
 * @property string $data JSON дослівно: порожні об’єкти й рядки не мають перетворитися на масиви й null
 * @property Carbon|null $updated_at
 */
#[Fillable(['user_id', 'device', 'platform', 'format', 'data'])]
class PcCopy extends Model
{
    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['format' => 'integer'];
    }
}
