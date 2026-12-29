<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Оголошення на дошці «Шукаємо сервер / бізнес» від сім’ї чи клану. Лише оголошення, без оплати.
 *
 * @property int $id
 * @property int $user_id
 * @property string $owner_type
 * @property int $owner_id
 * @property string $kind
 * @property string $title
 * @property string $body
 * @property string|null $platform
 * @property string $status
 * @property Carbon $created_at
 * @property-read User $user
 */
#[Fillable(['user_id', 'owner_type', 'owner_id', 'kind', 'title', 'body', 'platform', 'status'])]
class ServerSeekPost extends Model
{
    public const KINDS = ['server' => 'Шукаємо сервер', 'business' => 'Шукаємо бізнес'];

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
