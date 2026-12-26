<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

/**
 * Звук панелі голосової кімнати: власний або набір сім’ї / клану / сервера / спільноти.
 *
 * @property int $id
 * @property int|null $user_id
 * @property string|null $owner_type
 * @property int|null $owner_id
 * @property string $name
 * @property string|null $emoji
 * @property string $path
 */
#[Fillable(['user_id', 'owner_type', 'owner_id', 'name', 'emoji', 'path'])]
class VoiceSound extends Model
{
    /** Скільки своїх звуків у людини і в наборі групи. */
    public const MAX_OWN = 12;

    public const MAX_GROUP = 30;

    /** @return array{id: int, name: string, emoji: string|null, url: string, mine: bool} */
    public function toCard(?User $viewer = null): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'emoji' => $this->emoji,
            'url' => Storage::disk('public')->url($this->path),
            'mine' => $viewer !== null && $this->user_id === $viewer->id && $this->owner_type === null,
        ];
    }
}
