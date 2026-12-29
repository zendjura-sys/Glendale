<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Заявка у вайтлист RP-сервера: анкета сервера, рішення адміністрації, статус.
 *
 * @property int $id
 * @property int $gta_server_id
 * @property int $user_id
 * @property string $character_name
 * @property list<array{q: string, a: string}> $answers
 * @property string $status
 * @property string|null $note
 * @property int|null $decided_by
 * @property Carbon|null $decided_at
 * @property Carbon $created_at
 * @property Carbon $updated_at
 * @property-read User $user
 * @property-read GtaServer $server
 */
#[Fillable(['gta_server_id', 'user_id', 'character_name', 'answers', 'status', 'note', 'decided_by', 'decided_at'])]
class ServerWhitelistApp extends Model
{
    public const STATUSES = ['pending' => 'На розгляді', 'approved' => 'Схвалено', 'rejected' => 'Відхилено'];

    protected function casts(): array
    {
        return ['answers' => 'array', 'decided_at' => 'datetime'];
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
