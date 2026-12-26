<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A/B-тест в адмінці.
 *
 * @property int $id
 * @property string $slot
 * @property string $name
 * @property string $status
 * @property list<array{key: string, label: string, value?: string|null, weight?: int}> $variants
 * @property string|null $winner
 * @property Carbon|null $started_at
 * @property Carbon|null $ended_at
 * @property int|null $created_by
 */
class Experiment extends Model
{
    public const DRAFT = 'draft';

    public const RUNNING = 'running';

    public const FINISHED = 'finished';

    protected $fillable = ['slot', 'name', 'status', 'variants', 'winner', 'started_at', 'ended_at', 'created_by'];

    protected function casts(): array
    {
        return ['variants' => 'array', 'started_at' => 'datetime', 'ended_at' => 'datetime'];
    }

    /** @return HasMany<ExperimentAssignment, $this> */
    public function assignments(): HasMany
    {
        return $this->hasMany(ExperimentAssignment::class);
    }
}
