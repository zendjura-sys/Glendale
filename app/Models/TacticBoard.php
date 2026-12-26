<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Тактична дошка паті, дзвінка чи голосової кімнати: мапа й штрихи (стрілки, точки, гранати), які малюють усі.
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $party_post_id
 * @property string|null $room_key дошка розмови: room-{id} чи call-{id}
 * @property string|null $image_path своє тло (скріншот), диск local
 * @property string $title
 * @property string $map
 * @property list<array<string, mixed>>|null $strokes
 * @property bool $saved Збережена розстановка
 * @property int $version
 * @property Carbon $updated_at
 * @property-read User $user
 * @property-read PartyPost|null $party
 */
#[Fillable(['user_id', 'party_post_id', 'title', 'map', 'strokes', 'saved', 'version', 'room_key', 'image_path'])]
class TacticBoard extends Model
{
    protected function casts(): array
    {
        return ['strokes' => 'array', 'saved' => 'boolean', 'version' => 'integer'];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<PartyPost, $this> */
    public function party(): BelongsTo
    {
        return $this->belongsTo(PartyPost::class, 'party_post_id');
    }
}
