<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $experiment_id
 * @property int $user_id
 * @property string $variant
 * @property Carbon|null $created_at
 */
class ExperimentAssignment extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['experiment_id', 'user_id', 'variant'];
}
