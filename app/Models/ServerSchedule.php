<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Запланований рестарт чи вайп сервера. Порожній next_at — разовий захід уже минув.
 *
 * @property int $id
 * @property int $gta_server_id
 * @property int $user_id
 * @property string $kind
 * @property string $repeats
 * @property string|null $note
 * @property string $timezone
 * @property CarbonInterface|null $next_at
 * @property CarbonInterface|null $reminded_for
 * @property-read GtaServer $server
 */
#[Fillable(['gta_server_id', 'user_id', 'kind', 'repeats', 'note', 'timezone', 'next_at', 'reminded_for'])]
class ServerSchedule extends Model
{
    public const RESTART = 'restart';

    public const WIPE = 'wipe';

    public const KINDS = [self::RESTART, self::WIPE];

    public const REPEATS = ['once', 'daily', 'weekly'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['next_at' => 'datetime', 'reminded_for' => 'datetime'];
    }

    /**
     * @return BelongsTo<GtaServer, $this>
     */
    public function server(): BelongsTo
    {
        return $this->belongsTo(GtaServer::class, 'gta_server_id');
    }
}
