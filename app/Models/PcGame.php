<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Гра, встановлена на ПК людини (з ПК-програми): лаунчер, його ключ гри й назва.
 *
 * @property int $id
 * @property int $user_id
 * @property string $device номер комп’ютера; порожньо — програма старої версії
 * @property string $launcher
 * @property string $key
 * @property string $title
 * @property int|null $game_id
 * @property Carbon|null $last_played_at
 * @property int $minutes
 * @property-read Game|null $game
 */
#[Fillable(['user_id', 'device', 'launcher', 'key', 'title', 'game_id', 'last_played_at', 'minutes'])]
class PcGame extends Model
{
    public const LAUNCHERS = ['steam' => 'Steam', 'epic' => 'Epic Games', 'battlenet' => 'Battle.net', 'riot' => 'Riot', 'ubisoft' => 'Ubisoft Connect', 'ea' => 'EA app', 'gog' => 'GOG', 'rockstar' => 'Rockstar Games', 'xbox' => 'Xbox', 'lutris' => 'Lutris', 'apps' => 'Програми системи', 'custom' => 'Своя гра', 'other' => 'Інше'];

    protected function casts(): array
    {
        return ['last_played_at' => 'datetime', 'minutes' => 'integer'];
    }

    /** @return BelongsTo<Game, $this> */
    public function game(): BelongsTo
    {
        return $this->belongsTo(Game::class);
    }
}
