<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Квест від власника сервера: «N днів поспіль», «знайди пасхалку» (код) або завдання, яке підтверджує сам сервер.
 *
 * @property int $id
 * @property int $gta_server_id
 * @property string $title
 * @property string|null $description
 * @property string $kind
 * @property int $target
 * @property string|null $code_hash
 * @property int $xp
 * @property string|null $reward
 * @property bool $active
 * @property Carbon|null $ends_at
 * @property Carbon $created_at
 * @property-read GtaServer $server
 */
#[Fillable(['gta_server_id', 'title', 'description', 'kind', 'target', 'code_hash', 'xp', 'reward', 'active', 'ends_at'])]
class ServerQuest extends Model
{
    public const KINDS = ['streak' => 'Днів поспіль у грі', 'code' => 'Знайди пасхалку (код)', 'server' => 'Підтверджує сервер'];

    protected $hidden = ['code_hash'];

    protected function casts(): array
    {
        return ['active' => 'boolean', 'ends_at' => 'datetime'];
    }

    /** @return BelongsTo<GtaServer, $this> */
    public function server(): BelongsTo
    {
        return $this->belongsTo(GtaServer::class, 'gta_server_id');
    }

    public function isLive(): bool
    {
        return $this->active && ($this->ends_at === null || $this->ends_at->isFuture());
    }
}
