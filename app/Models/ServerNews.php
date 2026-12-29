<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $gta_server_id
 * @property int $user_id
 * @property string|null $title
 * @property string $body
 * @property bool $is_official
 * @property-read User $user
 */
#[Fillable(['gta_server_id', 'user_id', 'title', 'body', 'is_official'])]
class ServerNews extends Model
{
    protected function casts(): array
    {
        return ['is_official' => 'boolean'];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
