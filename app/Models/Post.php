<?php

namespace App\Models;

use App\Services\Developer\DeveloperWebhooks;
use App\Services\Feed\PostCoauthors;
use App\Services\Feed\Topics;
use App\Services\Games\GameTags;
use App\Support\PinnedHere;
use App\Support\Plugins\Plugins;
use Database\Factories\PostFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * @property string|null $carousel_poster_path
 * @property int $id
 * @property int $author_id
 * @property int|null $coauthor_id Другий автор — лише після його згоди
 * @property string $wall_type
 * @property int $wall_id
 * @property bool $as_community
 * @property string|null $body
 * @property array<string, mixed>|null $music
 * @property int|null $movie_id
 * @property array{url: string, title: string, thumbnail: string|null, author: string|null, site?: string}|null $link
 * @property array{kind: string, id: int, title: string, hint: string, href: string, image: string|null}|null $card
 * @property string $visibility
 * @property int|null $series_id
 * @property int|null $series_position
 * @property bool $is_pinned
 * @property bool $is_draft
 * @property bool $spoiler
 * @property bool $subscribers_only Лише для платних підписників автора
 * @property Carbon|null $edited_at
 * @property Carbon|null $publish_at
 * @property Carbon|null $archived_at
 * @property bool $is_pending
 * @property string|null $tag
 * @property string|null $lang Мова тексту (вгадана за текстом)
 * @property int|null $shared_post_id
 * @property int|null $quoted_post_id
 * @property string|null $sticker
 * @property bool $comments_enabled
 * @property int $likes_count
 * @property int $comments_count
 * @property int $views_count
 * @property Carbon $created_at
 * @property Carbon $updated_at
 * @property int|null $slow_mode_seconds
 * @property Carbon|null $slow_mode_until
 * @property bool $slow_mode_auto
 */
#[Fillable(['carousel_poster_path', 'author_id', 'wall_type', 'wall_id', 'as_community', 'body', 'music', 'movie_id', 'link', 'card', 'visibility', 'audience', 'is_pinned', 'is_draft', 'comments_enabled', 'spoiler', 'edited_at', 'publish_at', 'archived_at', 'shared_post_id', 'quoted_post_id', 'sticker', 'is_pending', 'tag', 'lang', 'subscribers_only', 'series_id', 'series_position', 'slow_mode_seconds', 'slow_mode_until', 'slow_mode_auto'])]
class Post extends Model
{
    /** @use HasFactory<PostFactory> */
    use HasFactory, SoftDeletes;

    protected static function booted(): void
    {
        static::forceDeleted(static function (Post $post) {
            if ($post->carousel_poster_path) {
                Storage::disk('public')->delete($post->carousel_poster_path);
            }
        });
        // #Згадки ігор: запис з’являється на сторінці гри.
        static::saved(function (Post $post) {
            if ($post->wasChanged('body') || $post->wasRecentlyCreated) {
                app(GameTags::class)->sync($post);
                app(Topics::class)->sync($post);
            }
        });
        // Вебхук post.created підключеним застосункам: лише опубліковані публічні дописи на своїй стіні.
        static::created(function (Post $post) {
            if ($post->visibility === self::VISIBILITY_PUBLIC && ! $post->is_draft && ! $post->is_pending && $post->publish_at === null && $post->wall_type === (new User)->getMorphClass() && (int) $post->wall_id === (int) $post->author_id && ($author = User::query()->find($post->author_id))) {
                app(DeveloperWebhooks::class)->forUser($author, 'post.created', [
                    'post' => ['id' => $post->id, 'body' => Str::limit((string) $post->body, 2000), 'url' => url('/posts/'.$post->id), 'created_at' => $post->created_at?->toIso8601String()],
                    'user' => ['id' => $author->id, 'username' => $author->username],
                ], 'posts:read');
            }
        });
    }

    public const VISIBILITY_PUBLIC = 'public';

    public const VISIBILITY_FRIENDS = 'friends';

    public const VISIBILITY_PRIVATE = 'private';

    /** Лише друзям з одного списку автора (FriendMark::LISTS) — поле audience. */
    public const VISIBILITY_LIST = 'list';

    public const VISIBILITIES = [self::VISIBILITY_PUBLIC, self::VISIBILITY_FRIENDS, self::VISIBILITY_PRIVATE, self::VISIBILITY_LIST];

    /** Скільки хвилин після публікації автор ще може змінити текст. */
    public const EDIT_MINUTES = 15;

    /** Попередній текст могли прибрати навмисно, тож іншим видно лише позначку «змінено». */
    public function historyFor(?User $viewer): bool
    {
        return $viewer !== null && $this->edited_at !== null && ($viewer->id === $this->author_id || $viewer->isStaff()) && app(Plugins::class)->on('post_history');
    }

    protected function casts(): array
    {
        return [
            'slow_mode_until' => 'datetime',
            'slow_mode_auto' => 'boolean',
            'is_pinned' => 'boolean',
            'is_draft' => 'boolean',
            'is_pending' => 'boolean',
            'comments_enabled' => 'boolean',
            'spoiler' => 'boolean',
            'subscribers_only' => 'boolean',
            'as_community' => 'boolean',
            'music' => 'array',
            'link' => 'array',
            'card' => 'array',
            'edited_at' => 'datetime',
            'publish_at' => 'datetime',
            'archived_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function coauthor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'coauthor_id');
    }

    /**
     * @return BelongsTo<PostSeries, $this>
     */
    public function series(): BelongsTo
    {
        return $this->belongsTo(PostSeries::class, 'series_id');
    }

    /**
     * Оригінал, якщо цей запис — поширення чужого поста.
     *
     * @return BelongsTo<Post, $this>
     */
    public function sharedPost(): BelongsTo
    {
        return $this->belongsTo(self::class, 'shared_post_id');
    }

    /**
     * Запис, який процитовано в цьому пості.
     *
     * @return BelongsTo<Post, $this>
     */
    public function quotedPost(): BelongsTo
    {
        return $this->belongsTo(self::class, 'quoted_post_id');
    }

    /**
     * @return BelongsTo<Movie, $this>
     */
    public function movie(): BelongsTo
    {
        return $this->belongsTo(Movie::class);
    }

    /**
     * @return HasOne<Poll, $this>
     */
    public function poll(): HasOne
    {
        return $this->hasOne(Poll::class);
    }

    /**
     * @return MorphTo<Model, $this>
     */
    public function wall(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * @return HasMany<PostAttachment, $this>
     */
    public function attachments(): HasMany
    {
        return $this->hasMany(PostAttachment::class)->orderBy('position');
    }

    /**
     * Версії тексту до кожної правки, найдавніша перша.
     *
     * @return HasMany<PostEdit, $this>
     */
    public function edits(): HasMany
    {
        return $this->hasMany(PostEdit::class)->orderBy('id');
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
     * Записи на сторінці людини: її стіна й спільні пости, де вона співавтор.
     * Закріплення автора на сторінці співавтора не діє — стовпець pinned_here замість is_pinned.
     *
     * @param  Builder<Post>  $query
     */
    public function scopeOnPageOf(Builder $query, User $user): void
    {
        $query->where(fn (Builder $q) => $q
            ->where(fn (Builder $w) => $w->where('wall_type', $user->getMorphClass())->where('wall_id', $user->id))
            ->when(app(Plugins::class)->on(PostCoauthors::PLUGIN), fn (Builder $w) => $w->orWhere('coauthor_id', $user->id)))
            ->select(['posts.*', new PinnedHere($user->id)])
            ->orderByDesc('pinned_here')
            ->orderByDesc('id');
    }

    /**
     * Записи, які може бачити користувач (null — гість).
     *
     * @param  Builder<Post>  $query
     * @param  list<int>  $friendIds
     */
    public function scopeVisibleTo(Builder $query, ?User $viewer, array $friendIds = []): void
    {
        $query->where('is_draft', false)->where('is_pending', false)->whereNull('archived_at');
        $query->where(fn (Builder $query) => $query->whereNull('publish_at')->orWhere('publish_at', '<=', now()));
        if ($viewer && ! $viewer->isStaff()) {
            $blockers = UserBlock::query()->where('blocked_id', $viewer->id)->select('user_id');
            $query->whereNotIn('author_id', $blockers)->where(fn (Builder $q) => $q->whereNull('coauthor_id')->orWhereNotIn('coauthor_id', $blockers));
        }

        $query->where(function (Builder $query) use ($viewer, $friendIds) {
            $query->where('visibility', self::VISIBILITY_PUBLIC);

            if ($viewer) {
                $query->orWhere('author_id', $viewer->id)
                    ->orWhere('coauthor_id', $viewer->id)
                    ->orWhere(fn (Builder $query) => $query
                        ->where('wall_type', $viewer->getMorphClass())
                        ->where('wall_id', $viewer->id))
                    ->orWhere(fn (Builder $query) => $query
                        ->where('visibility', self::VISIBILITY_FRIENDS)
                        ->where(fn (Builder $q) => $q->whereIn('author_id', $friendIds)->orWhereIn('coauthor_id', $friendIds)))
                    ->orWhere(fn (Builder $query) => $query
                        ->where('visibility', self::VISIBILITY_LIST)
                        ->whereIn('author_id', $friendIds)
                        ->whereExists(fn ($q) => $q->selectRaw('1')->from('friend_marks')
                            ->whereColumn('friend_marks.user_id', 'posts.author_id')
                            ->whereColumn('friend_marks.list', 'posts.audience')
                            ->where('friend_marks.friend_id', $viewer->id)));
            }
        });

        // Записи закритих спільнот бачать лише учасники.
        $query->where(function (Builder $query) use ($viewer) {
            $query->where('wall_type', '!=', 'community')
                ->orWhereIn('wall_id', fn ($q) => $q->select('id')->from('communities')->where('privacy', Community::PRIVACY_OPEN));

            if ($viewer) {
                $query->orWhereIn('wall_id', fn ($q) => $q->select('community_id')->from('community_members')
                    ->where('user_id', $viewer->id)
                    ->where('status', CommunityMember::STATUS_ACTIVE));
            }
        });
    }
}
