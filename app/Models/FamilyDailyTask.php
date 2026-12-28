<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Щоденне завдання сім’ї, закріплене на день.
 *
 * @property int $id
 * @property int $family_id
 * @property string $day
 * @property string $task
 * @property int $target
 * @property Carbon|null $completed_at
 */
#[Fillable(['family_id', 'day', 'task', 'target', 'completed_at'])]
class FamilyDailyTask extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['target' => 'integer', 'completed_at' => 'datetime'];
    }
}
