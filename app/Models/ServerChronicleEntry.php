<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Подія в історії сервера: відкриття, вайп, велика подія, сезон (з топом сімей), оновлення.
 * Запис учасника чекає схвалення власника чи модератора.
 *
 * @property int $id
 * @property int $gta_server_id
 * @property int|null $user_id
 * @property string $kind
 * @property string $title
 * @property string|null $body
 * @property Carbon $happened_on
 * @property array<string, mixed>|null $meta
 * @property string $status
 * @property int|null $decided_by
 * @property Carbon $created_at
 * @property-read User|null $user
 */
#[Fillable(['gta_server_id', 'user_id', 'kind', 'title', 'body', 'happened_on', 'meta', 'status', 'decided_by'])]
class ServerChronicleEntry extends Model
{
    protected $table = 'server_chronicle';

    public const KINDS = ['opening' => 'Відкриття', 'wipe' => 'Вайп', 'event' => 'Подія', 'season' => 'Сезон', 'update' => 'Оновлення'];

    protected function casts(): array
    {
        return ['happened_on' => 'date', 'meta' => 'array'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
