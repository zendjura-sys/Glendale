<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Один період у сім’ї чи клані: назва й ранг на той час. Причин виходу тут немає навмисно.
 *
 * @property int $id
 * @property int $user_id
 * @property string $kind
 * @property int $group_id
 * @property string $name
 * @property int $rank
 * @property string|null $rank_title
 * @property CarbonInterface|null $joined_at
 * @property CarbonInterface|null $left_at
 * @property bool $hidden
 */
#[Fillable(['user_id', 'kind', 'group_id', 'name', 'rank', 'rank_title', 'joined_at', 'left_at', 'hidden'])]
class PlayerPath extends Model
{
    public const FAMILY = 'family';

    public const CLAN = 'clan';

    public $timestamps = false;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['joined_at' => 'datetime', 'left_at' => 'datetime', 'hidden' => 'boolean', 'rank' => 'integer', 'group_id' => 'integer'];
    }
}
