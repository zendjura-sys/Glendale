<?php

namespace App\Services;

use App\Models\Comment;
use App\Models\Community;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Like;
use App\Models\Movie;
use App\Models\PollOption;
use App\Models\PollVote;
use App\Models\Post;
use App\Models\PostAttachment;
use App\Models\PostCoauthorInvite;
use App\Models\PostSeries;
use App\Models\Save;
use App\Models\Track;
use App\Models\User;
use App\Models\UserMute;
use App\Services\Billing\AuthorSubscriptions;
use App\Services\Feed\PostCoauthors;
use App\Services\Feed\SlowMode;
use App\Services\Games\GameTags;
use App\Services\Media\ImageTint;
use App\Services\Profile\Affiliations;
use App\Services\Profile\UserRoles;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\Stickers;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Storage;

class PostPresenter
{
    public const PREVIEW_COMMENTS = 2;

    /** @var array<int, array<string, mixed>> */
    private array $tracks = [];

    /** @var array<int, array<string, mixed>> */
    private array $movies = [];

    /** @var array<int, bool> */
    private array $saved = [];

    /** @var array<int, array{id: int, title: string, count: int}> серії записів */
    private array $series = [];

    /** @var array<int, int> */
    private array $votes = [];

    /** @var array<int, list<array<string, mixed>>> */
    private array $voters = [];

    /** @var array<int, true> Автори, на яких глядач має платну підписку */
    private array $subscribedTo = [];

    /** @var array<int, bool> */
    private array $muted = [];

    /** @var array<int, PostCoauthorInvite> запрошення в співавтори: id запису → кого покликано */
    private array $invites = [];

    /** @var array<string, array{title: string, color: string|null}> підписи ролей у спільнотах: "спільнота:автор" */
    private array $badges = [];

    /** @var array<int, array<string, mixed>> сім'я автора (верифікована): тег, ранг, сервер — значок «Лідер STARK» біля імені */
    private array $families = [];

    /**
     * Готує записи до показу: автор, стіна, вкладення, останні коментарі, лайки глядача.
     *
     * @param  Collection<int, Post>  $posts
     * @return list<array<string, mixed>>
     */
    public function many(Collection $posts, ?User $viewer): array
    {
        if ($posts->isEmpty()) {
            return [];
        }

        $posts->loadMissing(['author', 'coauthor', 'wall', 'attachments', 'sharedPost.author', 'sharedPost.wall', 'quotedPost.author']);
        $ids = $posts->modelKeys();
        $this->subscribedTo = $viewer && $posts->contains(fn (Post $p) => $p->subscribers_only)
            ? array_fill_keys(app(AuthorSubscriptions::class)->authorsFor($viewer), true)
            : [];

        $previewComments = Comment::query()
            ->with('user')
            ->whereIn('post_id', $ids)
            ->whereIn('id', function ($query) use ($ids) {
                $query->selectRaw('id')->from('comments as c')
                    ->whereIn('c.post_id', $ids)
                    ->whereNull('c.deleted_at')
                    ->whereRaw('(select count(*) from comments c2 where c2.post_id = c.post_id and c2.deleted_at is null and c2.id >= c.id) <= ?', [self::PREVIEW_COMMENTS]);
            })
            ->orderBy('id')
            ->get()
            ->groupBy('post_id');

        $pinned = Comment::query()->with('user')->whereIn('post_id', $ids)->where('is_pinned', true)->get();
        foreach ($pinned as $comment) {
            $group = $previewComments->get($comment->post_id, collect());
            if ($group->doesntContain(fn (Comment $item) => $item->id === $comment->id)) {
                $previewComments->put($comment->post_id, $group->prepend($comment));
            }
        }

        $reactions = $viewer ? Like::query()
            ->where('user_id', $viewer->id)
            ->where('likeable_type', (new Post)->getMorphClass())
            ->whereIn('likeable_id', $ids)
            ->pluck('reaction', 'likeable_id')
            ->all() : [];

        $localTrackIds = $posts->map(fn (Post $p) => ($p->music['source'] ?? null) === 'local' ? (int) $p->music['id'] : null)->filter()->unique();
        $tracks = $localTrackIds->isNotEmpty() ? Track::query()->whereIn('id', $localTrackIds)->get()->keyBy('id') : collect();
        $ownedTracks = $viewer && $tracks->isNotEmpty() ? app(MusicService::class)->libraryIds($viewer, $tracks->keys()) : [];
        $this->tracks = $tracks->map(fn (Track $t) => $t->toCard(isset($ownedTracks[$t->id])))->all();

        $movieIds = $posts->pluck('movie_id')->filter()->unique();
        $this->movies = $movieIds->isNotEmpty()
            ? Movie::query()->whereIn('id', $movieIds)->get()->mapWithKeys(fn (Movie $m) => [$m->id => [
                ...$m->toCard(),
                'description' => $m->description,
                'available' => $m->is_published,
            ]])->all()
            : [];

        $seriesIds = $posts->pluck('series_id')->filter()->unique();
        $this->series = $seriesIds->isNotEmpty()
            ? PostSeries::query()->whereIn('id', $seriesIds)->withCount(['posts' => fn ($q) => $q->where('is_draft', false)])->get()
                ->mapWithKeys(fn (PostSeries $s) => [$s->id => ['id' => $s->id, 'title' => $s->title, 'count' => (int) $s->posts_count]])->all()
            : [];

        $posts->loadMissing('poll.options');
        $this->saved = $viewer
            ? Save::query()->where('user_id', $viewer->id)->where('kind', Save::POST)->whereIn('subject_id', $ids)->pluck('subject_id')->mapWithKeys(fn ($id) => [(int) $id => true])->all()
            : [];
        $pollIds = $posts->map(fn (Post $post) => $post->poll?->id)->filter()->values();
        // Відкриті опитування: перші троє тих, хто обрав кожен варіант.
        $openIds = $posts->map(fn (Post $post) => $post->poll && ! $post->poll->is_anonymous ? $post->poll->id : null)->filter()->values();
        $this->voters = [];
        if ($openIds->isNotEmpty()) {
            $votes = PollVote::query()->whereIn('poll_id', $openIds)->latest('id')->limit(500)->get(['option_id', 'user_id']);
            $people = User::query()->whereIn('id', $votes->pluck('user_id')->unique())->get()->keyBy('id');
            foreach ($votes->groupBy('option_id') as $optionId => $rows) {
                $this->voters[(int) $optionId] = array_values($rows->take(3)->map(fn ($vote) => $people->get($vote->user_id)?->toCard())->filter()->all());
            }
        }
        $this->votes = $viewer && $pollIds->isNotEmpty()
            ? PollVote::query()->where('user_id', $viewer->id)->whereIn('poll_id', $pollIds)->pluck('option_id', 'poll_id')->map(fn ($id) => (int) $id)->all()
            : [];
        $this->muted = $viewer
            ? UserMute::query()->where('user_id', $viewer->id)->pluck('muted_id')->mapWithKeys(fn ($id) => [(int) $id => true])->all()
            : [];

        $this->invites = $viewer && app(Plugins::class)->on(PostCoauthors::PLUGIN)
            ? PostCoauthorInvite::query()->with('user')->whereIn('post_id', $ids)->get()->keyBy('post_id')->all()
            : [];

        $managed = $viewer && $posts->contains('wall_type', 'community')
            ? array_flip(app(CommunityService::class)->managedIds($viewer))
            : [];

        // Значки біля ніків авторів — одним заходом для всієї стрічки.
        app(Affiliations::class)->prime($posts->pluck('author'));
        app(UserRoles::class)->prime($posts->pluck('author'));
        $this->families = [];
        if (app(ModuleManager::class)->enabled('families')) {
            $members = FamilyMember::query()->with('family.server')
                ->whereIn('user_id', $posts->pluck('author_id')->unique()->all())
                ->where('status', FamilyMember::STATUS_ACTIVE)
                ->whereHas('family', fn ($q) => $q->whereIn('status', Family::WORKING))
                ->get();
            foreach ($members as $member) {
                $family = $member->family;
                if (isset($this->families[$member->user_id])) {
                    continue;
                }
                $this->families[$member->user_id] = [
                    'tag' => $family->tag,
                    'name' => $family->name,
                    'href' => '/f/'.$family->slug,
                    'rank' => $member->rank,
                    'rank_title' => $family->rankTitle($member->rank),
                    'server' => $family->server?->name,
                ];
            }
        }

        $this->badges = [];
        $communityPosts = $posts->filter(fn (Post $post) => $post->wall instanceof Community);
        if ($communityPosts->isNotEmpty()) {
            $badges = CommunityMember::query()
                ->whereIn('community_id', $communityPosts->pluck('wall_id')->unique())
                ->whereIn('user_id', $communityPosts->pluck('author_id')->unique())
                ->whereNotNull('title')
                ->get();
            foreach ($badges as $member) {
                $this->badges[$member->community_id.':'.$member->user_id] = ['title' => (string) $member->title, 'color' => $member->color];
            }
        }

        $commentIds = $previewComments->flatten()->pluck('id')->all();
        $likedCommentIds = $viewer && $commentIds ? Like::query()
            ->where('user_id', $viewer->id)
            ->where('likeable_type', (new Comment)->getMorphClass())
            ->whereIn('likeable_id', $commentIds)
            ->pluck('likeable_id')
            ->flip()
            ->all() : [];

        return array_values($posts->map(fn (Post $post) => $this->present(
            $post,
            $viewer,
            isset($reactions[$post->id]) ? (string) $reactions[$post->id] : null,
            $post->wall instanceof Community && isset($managed[$post->wall_id]),
            array_values(($previewComments[$post->id] ?? collect())->map(fn (Comment $c) => $this->comment(
                $c,
                $viewer,
                isset($likedCommentIds[$c->id]),
                $viewer !== null && ($viewer->id === $post->author_id || $viewer->isStaff()),
            ))->all()),
        ))->all());
    }

    /**
     * @return array<string, mixed>
     */
    public function one(Post $post, ?User $viewer): array
    {
        return $this->many(new Collection([$post]), $viewer)[0];
    }

    /**
     * @param  list<array<string, mixed>>  $comments
     * @return array<string, mixed>
     */
    private function present(Post $post, ?User $viewer, ?string $reaction, bool $managesWall, array $comments): array
    {
        $wall = $post->wall;
        $community = $wall instanceof Community ? $wall : null;
        $ownWall = $viewer !== null && $wall instanceof User && $wall->id === $viewer->id;
        $publisher = $community && $post->as_community ? $community : null;
        $sourceAuthorId = $post->sharedPost->author_id ?? $post->author_id;
        $shareable = $viewer !== null && $sourceAuthorId !== $viewer->id && ! $post->is_draft && ! $post->publish_at?->isFuture();

        $wallCard = match (true) {
            $publisher !== null => null,
            $community !== null => ['name' => $community->name, 'href' => '/c/'.$community->slug],
            $wall instanceof User && $wall->id !== $post->author_id => ['name' => $wall->name, 'href' => '/'.$wall->username],
            default => null,
        };

        $card = [
            'id' => $post->id,
            'body' => $post->body,
            // #Згадки ігор у тексті → посилання на сторінки ігор.
            'games' => array_values(app(GameTags::class)->resolve($post->body)),
            'spoiler' => $post->spoiler,
            'sticker' => Stickers::emoji($post->sticker),
            'visibility' => $post->visibility,
            // Список видимості бачить лише автор — іншим назва списку ні до чого.
            'audience' => $post->visibility === Post::VISIBILITY_LIST && $viewer?->id === $post->author_id ? $post->audience : null,
            'is_pinned' => $post->is_pinned && (bool) ($post->getAttributes()['pinned_here'] ?? true),
            'comments_enabled' => $post->comments_enabled,
            'slow_mode' => app(SlowMode::class)->card($post),
            'likes_count' => $post->likes_count,
            'comments_count' => $post->comments_count,
            'views_count' => $post->views_count,
            'created_at' => $post->created_at->toIso8601String(),
            'edited_at' => $post->edited_at?->toIso8601String(),
            'author' => $post->author->toCard(),
            ...$this->coauthor($post, $viewer),
            'family' => $publisher ? null : ($this->families[$post->author_id] ?? null),
            'badge' => $community && ! $publisher ? $this->badges[$community->id.':'.$post->author_id] ?? null : null,
            'tag' => $post->tag !== null && $community ? ['name' => $post->tag, 'href' => '/c/'.$community->slug.'?tag='.rawurlencode($post->tag)] : null,
            'pending' => $post->is_pending,
            'lang' => $post->lang,
            'publisher' => $publisher ? [...$publisher->toCard(), 'href' => '/c/'.$publisher->slug] : null,
            'wall' => $wallCard,
            'attachments' => $post->attachments->map(fn (PostAttachment $a) => [
                'id' => $a->id,
                'type' => $a->type,
                'url' => $a->url,
                'width' => $a->width,
                'height' => $a->height,
                ...(($tint = ImageTint::shown($a->tint)) !== null ? ['tint' => $tint] : []),
            ])->values()->all(),
            'music' => $this->music($post),
            'movie' => $post->movie_id ? $this->movies[$post->movie_id] ?? null : null,
            'link' => $post->link,
            'card' => $post->card,
            'saved' => isset($this->saved[$post->id]),
            'poll' => $this->pollCard($post),
            'shared' => $this->sharedCard($post),
            'quoted' => $this->quotedCard($post),
            // Серія: «Назва · частина 2 з 5» — посилання на сторінку серії.
            'series' => $post->series_id && isset($this->series[$post->series_id])
                ? [...$this->series[$post->series_id], 'position' => (int) $post->series_position]
                : null,
            'muted' => isset($this->muted[$post->author_id]),
            'reaction' => $reaction,
            'liked' => $reaction !== null,
            'comments' => $comments,
            'can' => [
                'delete' => $viewer !== null && ($viewer->id === $post->author_id || $ownWall || $managesWall || $viewer->isStaff()),
                'edit' => $viewer !== null && $post->author_id === $viewer->id && ($post->is_draft || $post->publish_at?->isFuture() || $post->created_at->greaterThan(now()->subMinutes(Post::EDIT_MINUTES))),
                'history' => $post->historyFor($viewer),
                'pin' => $ownWall || $managesWall,
                'comment' => $viewer !== null && $post->comments_enabled,
                'slow_mode' => $viewer !== null && ($post->author_id === $viewer->id || $viewer->isStaff()),
                'hide' => $viewer !== null && $post->author_id !== $viewer->id && ! $post->is_draft && ! $post->publish_at?->isFuture(),
                'mute' => $viewer !== null && $post->author_id !== $viewer->id && ! $post->is_draft && ! $post->publish_at?->isFuture(),
                'share' => $shareable,
                'quote' => $viewer !== null && ! $post->is_draft && ! $post->publish_at?->isFuture(),
                'invite_coauthor' => app(PostCoauthors::class)->invitable($post, $viewer) && ! isset($this->invites[$post->id]),
                'series' => $viewer !== null && $post->author_id === $viewer->id && ! $post->as_community,
                // Архів — лише свої опубліковані записи.
                'archive' => $viewer !== null && $post->author_id === $viewer->id && ! $post->as_community && ! $post->is_draft && ! $post->publish_at?->isFuture(),
            ],
            'archived' => $post->archived_at !== null,
            'subscribers_only' => $post->subscribers_only,
            'locked' => false,
        ];
        // Запис «лише для підписників»: решта бачить тільки автора й заклик підписатися.
        if ($post->subscribers_only && ! ($viewer && ($viewer->id === $post->author_id || $viewer->isStaff() || isset($this->subscribedTo[$post->author_id])))) {
            $card = [...$card, 'locked' => true, 'body' => '', 'games' => [], 'attachments' => [], 'music' => null, 'movie' => null, 'link' => null, 'card' => null, 'poll' => null, 'shared' => null, 'quoted' => null, 'comments' => [], 'can' => [...$card['can'], 'comment' => false, 'share' => false, 'quote' => false]];
        }

        return $card;
    }

    /**
     * Другий автор і запрошення: запрошення бачать лише автор і той, кого покликали.
     *
     * @return array{coauthor?: array<string, mixed>, coauthor_invite?: array{mine: bool, name: string}}
     */
    private function coauthor(Post $post, ?User $viewer): array
    {
        $second = $post->coauthor;
        if ($second !== null && app(Plugins::class)->on(PostCoauthors::PLUGIN) && ! $second->isBanned() && ! $second->isFrozen()) {
            return ['coauthor' => $second->toCard()];
        }
        $invite = $this->invites[$post->id] ?? null;
        if ($invite?->user === null || $viewer === null || ! in_array($viewer->id, [$post->author_id, $invite->user_id], true)) {
            return [];
        }

        return ['coauthor_invite' => ['mine' => $invite->user_id === $viewer->id, 'name' => $invite->user->name]];
    }

    /**
     * @return array{name: string, username: string, href: string, post_href: string, body: string, community: array{name: string, href: string}|null}|null
     */
    private function sharedCard(Post $post): ?array
    {
        $source = $post->sharedPost;
        $author = $source?->author;
        if ($source === null || $author === null) {
            return null;
        }

        $community = $source->wall instanceof Community ? $source->wall : null;
        $asCommunity = $community !== null && $source->as_community;

        return [
            'name' => $asCommunity ? $community->name : $author->name,
            'username' => $author->username,
            'href' => $asCommunity ? '/c/'.$community->slug : '/'.$author->username,
            'post_href' => '/posts/'.$source->id,
            'body' => $source->spoiler ? 'Спойлер' : (string) $source->body,
            'community' => $community ? ['name' => $community->name, 'href' => '/c/'.$community->slug] : null,
        ];
    }

    /**
     * @return array{id: int, name: string, username: string, href: string, body: string}|null
     */
    private function quotedCard(Post $post): ?array
    {
        $source = $post->quotedPost;
        $author = $source?->author;
        if ($source === null || $author === null) {
            return null;
        }

        $body = $source->spoiler ? 'Спойлер' : (string) $source->body;

        return [
            'id' => $source->id,
            'name' => $author->name,
            'username' => $author->username,
            'href' => '/'.$author->username,
            'body' => mb_strlen($body) > 180 ? mb_substr($body, 0, 180).'…' : $body,
        ];
    }

    /**
     * @return array{id: int, question: string, total: int, voted: int|null, anonymous: bool, options: list<array{id: int, label: string, image: string|null, votes: int, voters: list<array<string, mixed>>}>}|null
     */
    private function pollCard(Post $post): ?array
    {
        $poll = $post->poll;
        if ($poll === null) {
            return null;
        }

        return [
            'id' => $poll->id,
            'question' => $poll->question,
            'total' => (int) $poll->options->sum('votes_count'),
            'voted' => isset($this->votes[$poll->id]) ? (int) $this->votes[$poll->id] : null,
            'anonymous' => $poll->is_anonymous,
            'options' => array_values($poll->options->map(fn (PollOption $option) => [
                'id' => $option->id,
                'label' => $option->label,
                'image' => $option->image_path !== null ? Storage::disk('public')->url($option->image_path) : null,
                'votes' => $option->votes_count,
                'voters' => $poll->is_anonymous ? [] : ($this->voters[$option->id] ?? []),
            ])->all()),
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function music(Post $post): ?array
    {
        $music = $post->music;

        return match ($music['source'] ?? null) {
            'local' => $this->tracks[(int) $music['id']] ?? null,
            'spotify' => $music,
            default => null,
        };
    }

    /**
     * @return array<string, mixed>
     */
    public function comment(Comment $comment, ?User $viewer, bool $liked = false, bool $canPin = false): array
    {
        $comment->loadMissing('user');

        return [
            'id' => $comment->id,
            'body' => $comment->body,
            'spoiler' => $comment->spoiler,
            'sticker' => Stickers::emoji($comment->sticker),
            'image' => $comment->image_path === null ? null : [
                'url' => Storage::disk('public')->url($comment->image_path),
                'width' => $comment->image_width,
                'height' => $comment->image_height,
            ],
            'is_pinned' => (bool) $comment->is_pinned,
            'parent_id' => $comment->parent_id,
            'likes_count' => $comment->likes_count,
            'liked' => $liked,
            'created_at' => $comment->created_at->toIso8601String(),
            'user' => $comment->user->toCard(),
            'can_delete' => $viewer !== null && ($viewer->id === $comment->user_id || $viewer->isStaff()),
            'can_pin' => $canPin && $comment->parent_id === null,
            'can_thank' => $viewer !== null && $viewer->id !== $comment->user_id && app(Plugins::class)->on('thanks'),
            'thanked' => $viewer !== null && $viewer->id !== $comment->user_id && app(Thanks::class)->has($viewer, 'comment', $comment->id),
            'badge' => $this->commentBadge($comment),
            // Приховано автоматикою (токсичність) або вручну: показуємо згорнутим.
            'hidden' => $comment->hidden_at ? ['reason' => $comment->hidden_reason] : null,
            'can_moderate' => $canPin || ($viewer?->isStaff() ?? false),
        ];
    }

    /** @var array<int, int> id запису → id спільноти (0 — не спільнота) */
    private array $commentCommunities = [];

    /** @var array<string, array{title: string, color: string|null}|null> */
    private array $commentBadges = [];

    /**
     * Звання автора коментаря в спільноті, де стоїть запис (як у записах — колір і назва).
     *
     * @return array{title: string, color: string|null}|null
     */
    private function commentBadge(Comment $comment): ?array
    {
        if ($comment->post_id === null) {
            return null;
        }
        $communityId = $this->commentCommunities[$comment->post_id] ??= (int) (Post::query()->whereKey($comment->post_id)
            ->where('wall_type', 'community')->value('wall_id') ?? 0);
        if ($communityId === 0) {
            return null;
        }
        $key = $communityId.':'.$comment->user_id;
        if (! array_key_exists($key, $this->commentBadges)) {
            $member = CommunityMember::query()->where('community_id', $communityId)->where('user_id', $comment->user_id)
                ->whereNotNull('title')->first(['title', 'color']);
            $this->commentBadges[$key] = $member ? ['title' => (string) $member->title, 'color' => $member->color] : null;
        }

        return $this->commentBadges[$key];
    }
}
