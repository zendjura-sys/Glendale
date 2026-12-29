<?php

namespace App\Models;

use App\Services\Media\ImageTint;
use App\Support\TeenMode;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;

/**
 * @property int $id
 * @property int $album_id
 * @property int|null $user_id
 * @property string $path
 * @property int|null $width
 * @property int|null $height
 * @property int|null $size
 * @property string|null $tint Колірна пляма (App\Services\Media\ImageTint)
 * @property string|null $caption
 * @property string|null $alt
 * @property bool $is_sensitive
 * @property int $likes_count
 * @property int $comments_count
 * @property int $views_count
 * @property int|null $game_id Гра скриншота
 * @property string|null $ai_category Категорія від ШІ-сортування (кеш)
 * @property string|null $phash dHash для пошуку схожих фото
 * @property Carbon|null $taken_at Коли знято (EXIF)
 * @property float|null $lat Широта з EXIF (лише для автора)
 * @property float|null $lng Довгота з EXIF (лише для автора)
 * @property Carbon $created_at
 * @property-read string $url
 * @property-read PhotoAlbum $album
 * @property-read User|null $user
 */
#[Fillable(['user_id', 'path', 'width', 'height', 'size', 'tint', 'caption', 'alt', 'is_sensitive', 'game_id', 'ai_category'])]
class Photo extends Model
{
    use SoftDeletes;

    protected $appends = ['url'];

    protected function casts(): array
    {
        return ['is_sensitive' => 'boolean', 'taken_at' => 'datetime', 'lat' => 'float', 'lng' => 'float'];
    }

    /**
     * @return BelongsTo<PhotoAlbum, $this>
     */
    public function album(): BelongsTo
    {
        return $this->belongsTo(PhotoAlbum::class, 'album_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return HasMany<Comment, $this>
     */
    public function comments(): HasMany
    {
        return $this->hasMany(Comment::class);
    }

    /**
     * @return MorphMany<Like, $this>
     */
    public function likes(): MorphMany
    {
        return $this->morphMany(Like::class, 'likeable');
    }

    /**
     * Друзі, позначені на цьому фото.
     *
     * @return BelongsToMany<User, $this>
     */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'photo_tags', 'photo_id', 'user_id')->withTimestamps();
    }

    /**
     * @return Attribute<string, never>
     */
    protected function url(): Attribute
    {
        return Attribute::get(function () {
            // Безпечний режим: фото 18+ чужих людей підлітку не віддаємо навіть розмитими.
            $viewer = auth()->user();
            if ($this->is_sensitive && $viewer instanceof User && $viewer->id !== $this->user_id && TeenMode::on($viewer)) {
                return asset('images/hidden-18.png');
            }

            return Storage::disk('public')->url($this->path);
        });
    }

    /**
     * @return array{id: int, url: string, tint?: string, width: int|null, height: int|null, likes_count: int, comments_count: int, alt: string|null, is_sensitive: bool}
     */
    public function toThumb(): array
    {
        return [
            'id' => $this->id,
            'url' => $this->url,
            'width' => $this->width,
            'height' => $this->height,
            'likes_count' => $this->likes_count,
            'comments_count' => $this->comments_count,
            'alt' => $this->alt,
            'is_sensitive' => $this->is_sensitive,
            'game_id' => $this->game_id,
            ...$this->tintData(),
        ];
    }

    /**
     * Колірна пляма для місця фото; чутливе фото її не має — кольори теж щось розповідають.
     *
     * @return array{tint?: string}
     */
    public function tintData(): array
    {
        $tint = $this->is_sensitive ? null : ImageTint::shown($this->tint);

        return $tint === null ? [] : ['tint' => $tint];
    }

    /**
     * @return BelongsTo<Game, $this>
     */
    public function game(): BelongsTo
    {
        return $this->belongsTo(Game::class);
    }
}
