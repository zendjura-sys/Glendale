<?php

namespace App\Models;

use App\Services\FriendshipService;
use App\Services\Moments\MomentFiles;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * Момент — кліп гравця з YouTube, Twitch чи Medal.
 *
 * @property int $id
 * @property int $user_id
 * @property int|null $game_id
 * @property int|null $gta_server_id
 * @property int|null $tournament_id
 * @property string $provider youtube | twitch | medal | upload
 * @property string|null $video_path Власний кліп (відкритий — диск public, прихований — local)
 * @property int|null $duration_ms
 * @property string $status ready | processing | failed
 * @property string|null $vertical_path Вертикальна версія 9:16 (відкритий — диск public, прихований — local)
 * @property string|null $vertical_status processing | ready | failed
 * @property string $external_id
 * @property string $url
 * @property string|null $embed_url
 * @property string $title
 * @property string|null $thumbnail
 * @property int $likes_count
 * @property string $visibility all | friends | me
 * @property Carbon $created_at
 * @property-read User $user
 * @property-read Game|null $game
 * @property-read GtaServer|null $server
 */
#[Fillable(['user_id', 'game_id', 'gta_server_id', 'tournament_id', 'provider', 'external_id', 'url', 'embed_url', 'title', 'thumbnail', 'likes_count', 'video_path', 'duration_ms', 'status', 'vertical_path', 'vertical_status', 'visibility'])]
class Moment extends Model
{
    public const PROVIDERS = ['youtube' => 'YouTube', 'twitch' => 'Twitch', 'medal' => 'Medal', 'upload' => 'GameCon'];

    public const VISIBLE_ALL = 'all';

    public const VISIBLE_FRIENDS = 'friends';

    public const VISIBLE_ME = 'me';

    /** Хто бачить кліп: обирає автор. */
    public const VISIBILITY = [self::VISIBLE_ALL => 'Усі', self::VISIBLE_FRIENDS => 'Друзі', self::VISIBLE_ME => 'Лише я'];

    /** Типові значення (щойно створений запис має видимість без перечитування з бази). */
    protected $attributes = ['visibility' => self::VISIBLE_ALL];

    /** Найдовший власний кліп, секунд. */
    public const MAX_CLIP_SECONDS = 90;

    /**
     * Адреса файлу: у прихованого кліпу вона особиста й тимчасова (MomentFiles).
     *
     * @return Attribute<string, string>
     */
    protected function url(): Attribute
    {
        return Attribute::get(fn (?string $value) => $this->guarded('video') ? (string) app(MomentFiles::class)->url($this, 'video') : (string) $value);
    }

    /**
     * @return Attribute<string|null, string|null>
     */
    protected function thumbnail(): Attribute
    {
        return Attribute::get(fn (?string $value) => $this->guarded('poster') ? app(MomentFiles::class)->url($this, 'poster') : $value);
    }

    private function guarded(string $kind): bool
    {
        return $this->provider === 'upload' && MomentFiles::hidden($this) && app(MomentFiles::class)->path($this, $kind) !== null;
    }

    /**
     * Кліпи, які бачить глядач: свої завжди, для друзів лише друзі автора, гість лише відкриті.
     *
     * @param  Builder<Moment>  $query
     */
    public function scopeVisibleTo(Builder $query, ?User $viewer): void
    {
        $query->where(function (Builder $q) use ($viewer) {
            $q->where('visibility', self::VISIBLE_ALL);
            if ($viewer === null) {
                return;
            }
            $q->orWhere('user_id', $viewer->id);
            $friends = app(FriendshipService::class)->friendIds($viewer);
            if ($friends !== []) {
                $q->orWhere(fn (Builder $f) => $f->where('visibility', self::VISIBLE_FRIENDS)->whereIn('user_id', $friends));
            }
        });
    }

    /**
     * Лише відкриті для всіх: спільні рейтинги, турніри й сторінки без глядача.
     *
     * @param  Builder<Moment>  $query
     */
    public function scopeOpen(Builder $query): void
    {
        $query->where('visibility', self::VISIBLE_ALL);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @return BelongsTo<Game, $this>
     */
    public function game(): BelongsTo
    {
        return $this->belongsTo(Game::class);
    }

    /**
     * @return BelongsTo<GtaServer, $this>
     */
    public function server(): BelongsTo
    {
        return $this->belongsTo(GtaServer::class, 'gta_server_id');
    }

    /**
     * @return HasMany<MomentLike, $this>
     */
    public function likes(): HasMany
    {
        return $this->hasMany(MomentLike::class);
    }
}
