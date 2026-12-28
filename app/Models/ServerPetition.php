<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Петиція гравців власнику сервера: пропозиція правил чи змін, голоси, офіційна відповідь.
 *
 * @property int $id
 * @property int $gta_server_id
 * @property int $user_id
 * @property string $title
 * @property string $body
 * @property string $status
 * @property string|null $answer
 * @property int|null $answered_by
 * @property Carbon|null $answered_at
 * @property int $votes_count
 * @property Carbon $created_at
 * @property-read User $user
 * @property-read GtaServer $server
 */
#[Fillable(['gta_server_id', 'user_id', 'title', 'body', 'status', 'answer', 'answered_by', 'answered_at', 'votes_count'])]
class ServerPetition extends Model
{
    public const STATUSES = ['open' => 'Збір голосів', 'accepted' => 'Прийнято', 'rejected' => 'Відхилено', 'answered' => 'Є відповідь'];

    protected function casts(): array
    {
        return ['answered_at' => 'datetime'];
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
