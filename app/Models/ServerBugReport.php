<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Баг-репорт гравця власнику сервера: скрін і координати, черга зі статусами.
 *
 * @property int $id
 * @property int $gta_server_id
 * @property int $user_id
 * @property string $title
 * @property string $body
 * @property string|null $coords
 * @property string|null $image_path
 * @property string $status
 * @property string|null $owner_note
 * @property Carbon|null $decided_at
 * @property Carbon $created_at
 * @property-read User $user
 * @property-read GtaServer $server
 */
#[Fillable(['gta_server_id', 'user_id', 'title', 'body', 'coords', 'image_path', 'status', 'owner_note', 'decided_at'])]
class ServerBugReport extends Model
{
    public const STATUSES = ['new' => 'Новий', 'accepted' => 'Прийнято', 'fixed' => 'Виправлено', 'rejected' => 'Не баг'];

    protected function casts(): array
    {
        return ['decided_at' => 'datetime'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<GtaServer, $this> */
    public function server(): BelongsTo
    {
        return $this->belongsTo(GtaServer::class, 'gta_server_id');
    }
}
