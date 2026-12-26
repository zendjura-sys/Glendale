<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\CommentController;
use App\Http\Controllers\FeedController;
use App\Http\Controllers\PostController;
use App\Models\Post;
use App\Models\User;
use App\Services\CommunityService;
use App\Services\Feed\DiscoverRank;
use App\Services\FeedSignals;
use App\Services\Friends\FriendList;
use App\Services\FriendshipService;
use App\Services\NightFeed;
use App\Services\Onboarding\NewcomerWeek;
use App\Services\PostPresenter;
use App\Services\Undo;
use App\Support\AndroidCarousel;
use App\Support\I18n\LanguageGuess;
use App\Support\MutedWords;
use App\Support\NetworkModes;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class FeedApiController extends ApiController
{
    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly PostPresenter $presenter,
        private readonly CommunityService $communities,
        private readonly FeedSignals $signals,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $user = $this->user($request);
        $friendIds = $this->friendships->friendIds($user);
        $communityIds = $this->communities->joinedIds($user);
        $hasSources = $friendIds !== [] || $communityIds !== [];
        $requested = $request->query('tab');
        $tab = match (true) {
            $requested === 'country' => 'country',
            $requested === 'discover' => 'discover',
            $requested === 'friends' && $hasSources => 'friends',
            $hasSources => 'friends',
            default => 'discover',
        };

        $query = Post::query()
            ->visibleTo($user, $friendIds)
            ->whereHas('author', fn (Builder $q) => $q->whereNull('banned_at')->whereNull('frozen_at'));

        // Нічний режим (23:00–06:00 за ?hour= з пристрою): лише друзі й сім’я, без спільнот.
        $night = $tab === 'friends' && app(NightFeed::class)->active($request, $user);
        if ($night) {
            $query->where('wall_type', '!=', 'community')->whereIn('author_id', app(NightFeed::class)->authors($user, $friendIds));
        } elseif ($tab === 'friends') {
            $query->where(fn (Builder $q) => $q
                ->where(fn (Builder $w) => $w->where('wall_type', '!=', 'community')->whereIn('author_id', [...$friendIds, $user->id]))
                ->orWhere(fn (Builder $w) => $w->where('wall_type', 'community')->whereIn('wall_id', $communityIds ?: [0])));
        } elseif ($tab === 'country' && is_string($user->country) && $user->country !== '') {
            $query->where('visibility', Post::VISIBILITY_PUBLIC)
                ->whereHas('author', fn (Builder $q) => $q->where('country', $user->country));
        } elseif ($tab === 'country') {
            $query->whereRaw('1 = 0');
        } else {
            $query->where('visibility', Post::VISIBILITY_PUBLIC);
        }

        $rawLang = $request->query('lang');
        $lang = is_string($rawLang) && in_array($rawLang, LanguageGuess::LANGS, true) ? $rawLang : null;
        if ($lang !== null) {
            $query->where('lang', $lang);
        }

        $this->signals->apply($query, $user, $tab === 'discover', in_array($tab, ['discover', 'country'], true));
        MutedWords::hidePosts($query, $user);

        $posts = $tab === 'discover'
            ? app(DiscoverRank::class)->page($query, $user, $request->integer('page', 1), 10, (string) $lang)
            : $query->orderByDesc('id')->paginate(10);
        $items = $this->presenter->many(new Collection($posts->items()), $user);

        $firstPage = $request->integer('page', 1) <= 1;

        $highlights = [];
        if ($firstPage && ! $night) {
            $modes = app(NetworkModes::class);
            $cards = AndroidCarousel::visible($modes->modulesFor($user), $modes->pluginsFor($user));
            $highlights = AndroidCarousel::articles($cards);
            if (in_array('posts', $cards, true)) {
                // Only promote a card that survived the current feed's filters and visibility checks.
                $presented = array_column($items, null, 'id');
                foreach ($posts->items() as $post) {
                    $card = $presented[$post->id] ?? null;
                    if ($card && $post->carousel_poster_path && ! $post->spoiler && ! $card['locked']) {
                        $highlights['posts'] = [
                            'id' => $post->id,
                            'title' => str((string) $card['body'])->squish()->limit(90)->toString(),
                            'poster' => Storage::disk('public')->url($post->carousel_poster_path),
                        ];
                        break;
                    }
                }
            }
        }

        return response()->json([
            'android_highlights' => (object) $highlights,
            'tab' => $tab,
            'night' => $night,
            'lang' => $lang,
            'languages' => LanguageGuess::LANGS,
            'tomorrow' => $firstPage ? app(FeedController::class)->tomorrowFor($user) : [],
            // «Тиждень новачка» — той самий блок, що на сайті (перша сторінка).
            'newcomer' => $firstPage ? app(NewcomerWeek::class)->forUser($user) : null,
            'simple_start' => $firstPage ? app(NetworkModes::class)->simpleCard($user) : null,
            'has_sources' => $hasSources,
            'posts' => $this->page($posts, $items),
            'suggestions' => collect($this->friendships->suggestions($user, 5))
                ->map(fn (array $s) => [...$s['user']->toCard(), 'mutual' => $s['mutual'], 'reasons' => $s['reasons']])
                ->values(),
            'online_friends' => User::query()
                ->whereIn('id', app(FriendList::class)->here($user))
                ->orderByDesc('last_seen_at')
                ->limit(12)
                ->get()
                ->map->toCard()
                ->values(),
        ]);
    }

    public function store(Request $request, PostController $posts): JsonResponse
    {
        $post = $posts->publish($request);

        return response()->json(['post' => $this->presenter->one($post, $this->user($request))], 201);
    }

    public function show(Request $request, Post $post): JsonResponse
    {
        $user = $this->user($request);
        $this->visible($user, $post);

        return response()->json(['post' => $this->presenter->one($post, $user)]);
    }

    public function destroy(Request $request, Post $post): JsonResponse
    {
        $user = $this->user($request);
        $onOwnWall = $post->wall_type === $user->getMorphClass() && $post->wall_id === $user->id;
        $manages = $post->wall_type === 'community' && in_array($post->wall_id, $this->communities->managedIds($user), true);

        abort_unless($post->author_id === $user->id || $onOwnWall || $manages || $user->isStaff(), 403);

        $post->delete();

        return response()->json(['ok' => true, 'undo' => app(Undo::class)->remember($user, Undo::POST, $post->id)]);
    }

    public function like(Request $request, Post $post, PostController $posts): JsonResponse
    {
        return $posts->like($request, $post);
    }

    public function comments(Request $request, Post $post, CommentController $comments): JsonResponse
    {
        return $comments->index($request, $post);
    }

    public function comment(Request $request, Post $post, CommentController $comments): JsonResponse
    {
        return $comments->store($request, $post);
    }

    private function visible(User $user, Post $post): void
    {
        $visible = Post::query()
            ->whereKey($post->id)
            ->visibleTo($user, $this->friendships->friendIds($user))
            ->exists();

        abort_unless($visible, 404);
    }
}
