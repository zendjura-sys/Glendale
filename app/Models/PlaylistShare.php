<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Плейлист, який ведуть разом сім’я, клан чи груповий чат.
 *
 * @property int $id
 * @property int $playlist_id
 * @property string $scope
 * @property int $scope_id
 * @property int|null $user_id
 * @property-read Playlist $playlist
 */
#[Fillable(['playlist_id', 'scope', 'scope_id', 'user_id'])]
class PlaylistShare extends Model
{
    public const UPDATED_AT = null;

    public const SCOPES = ['family', 'clan', 'chat'];

    /**
     * @return BelongsTo<Playlist, $this>
     */
    public function playlist(): BelongsTo
    {
        return $this->belongsTo(Playlist::class);
    }
}
