<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * «Хто поруч»: людина сама ввімкнула й вказала місто, район (не точне місце) і сервер.
 *
 * @property int $id
 * @property int $user_id
 * @property string $city
 * @property string|null $district
 * @property string|null $server
 * @property bool $meetups Не проти зустрічей наживо
 * @property-read User $user
 */
#[Fillable(['user_id', 'city', 'district', 'server', 'meetups'])]
class NearbyProfile extends Model
{
    protected function casts(): array
    {
        return ['meetups' => 'boolean'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
