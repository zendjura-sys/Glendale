<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Відмітка «був» на тренуванні.
 *
 * @property int $id
 * @property int $party_training_id
 * @property int $user_id
 * @property Carbon $on
 */
#[Fillable(['party_training_id', 'user_id', 'on'])]
class PartyTrainingCheckin extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['on' => 'date'];
    }
}
