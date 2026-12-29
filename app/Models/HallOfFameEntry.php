<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Знімок рейтингу за місяць для залу слави.
 *
 * @property int $id
 * @property string $kind
 * @property string $period
 * @property list<array{place: int, id: int, score: int, name: string, tag: string}> $rows
 */
#[Fillable(['kind', 'period', 'rows'])]
class HallOfFameEntry extends Model
{
    public const UPDATED_AT = null;

    protected $table = 'hall_of_fame';

    protected function casts(): array
    {
        return ['rows' => 'array'];
    }
}
