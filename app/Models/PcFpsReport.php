<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Середній FPS у грі за день з ПК-програми разом із залізом людини.
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $game_id
 * @property string $title
 * @property string|null $cpu
 * @property string|null $gpu
 * @property int|null $cpu_score
 * @property int|null $gpu_score
 * @property int|null $ram
 * @property int $avg_fps
 * @property int|null $low_fps
 * @property int $minutes
 * @property Carbon $day
 */
#[Fillable(['user_id', 'game_id', 'title', 'cpu', 'gpu', 'cpu_score', 'gpu_score', 'ram', 'avg_fps', 'low_fps', 'minutes', 'day'])]
class PcFpsReport extends Model
{
    protected function casts(): array
    {
        return ['day' => 'date'];
    }
}
