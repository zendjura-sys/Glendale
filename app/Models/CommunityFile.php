<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

/**
 * Файл спільноти. Лежить у закритій теці: віддає його лише сервер після перевірки доступу.
 *
 * @property int $id
 * @property int $community_id
 * @property int $user_id
 * @property string $title
 * @property string|null $description
 * @property string|null $version
 * @property string $path
 * @property string $name
 * @property int $size
 * @property int $downloads
 * @property bool $is_closed
 * @property Carbon $updated_at
 */
#[Fillable(['community_id', 'user_id', 'title', 'description', 'version', 'path', 'name', 'size', 'is_closed'])]
class CommunityFile extends Model
{
    public const DISK = 'local';

    /** Архіви, документи, картинки й звук. Програм тут немає навмисно. */
    public const TYPES = ['zip', 'rar', '7z', 'pdf', 'txt', 'md', 'json', 'cfg', 'ini', 'png', 'jpg', 'jpeg', 'webp', 'ogg', 'opus', 'mp3'];

    public const MAX_MB = 100;

    /** Стільки місця на всі файли однієї спільноти. */
    public const COMMUNITY_MB = 2 * 1024;

    public const MANAGERS = 'managers';

    public const MEMBERS = 'members';

    public const EVERYONE = 'everyone';

    protected static function booted(): void
    {
        static::deleted(fn (CommunityFile $file) => Storage::disk(self::DISK)->delete($file->path));
    }

    protected function casts(): array
    {
        return ['size' => 'integer', 'downloads' => 'integer', 'is_closed' => 'boolean'];
    }

    /** @return BelongsTo<Community, $this> */
    public function community(): BelongsTo
    {
        return $this->belongsTo(Community::class);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
