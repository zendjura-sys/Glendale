<?php

namespace App\Services\Feed;

use App\Models\Post;
use App\Models\User;
use App\Services\CommunityService;
use App\Services\FeedSignals;
use App\Services\FriendshipService;
use App\Services\NightFeed;
use App\Support\I18n\LanguageGuess;
use App\Support\MutedWords;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Які записи бачить людина у вкладці стрічки. Одне місце для сайту, застосунку, ПК і лічильника «Нові записи»:
 * число на капсулі рахує рівно те, що з’явиться після натискання.
 */
class FeedQuery
{
    /** Вкладки за часом. «Цікаве» складає алгоритм — там «нових зверху» немає. */
    public const TIMELINES = ['friends', 'country', 'topics'];

    public const MAX = 99;

    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly CommunityService $communities,
        private readonly FeedSignals $signals,
        private readonly NightFeed $nights,
    ) {}

    public function night(Request $request, User $user, string $tab): bool
    {
        return $tab === 'friends' && $this->nights->active($request, $user);
    }

    public function lang(Request $request): ?string
    {
        $lang = $request->query('lang');

        return is_string($lang) && in_array($lang, LanguageGuess::LANGS, true) ? $lang : null;
    }

    /**
     * @param  list<int>  $friendIds
     * @param  list<int>  $communityIds
     * @return Builder<Post>
     */
    public function build(Request $request, User $user, string $tab, array $friendIds, array $communityIds, bool $onlyFriends = false): Builder
    {
        $query = Post::query()
            ->visibleTo($user, $friendIds)
            ->whereHas('author', fn (Builder $q) => $q->whereNull('banned_at')->whereNull('frozen_at'));

        // Нічний режим (23:00–06:00): лише друзі й сім’я, без спільнот.
        if ($this->night($request, $user, $tab)) {
            $query->where('wall_type', '!=', 'community')->whereIn('author_id', $this->nights->authors($user, $friendIds));
        } elseif ($tab === 'friends') {
            $query->where(fn (Builder $q) => $q
                ->where(fn (Builder $w) => $w->where('wall_type', '!=', 'community')
                    ->where(fn (Builder $a) => $a->whereIn('author_id', [...$friendIds, $user->id])->orWhereIn('coauthor_id', [...$friendIds, $user->id])))
                ->when(! $onlyFriends, fn (Builder $q) => $q->orWhere(fn (Builder $w) => $w->where('wall_type', 'community')->whereIn('wall_id', $communityIds ?: [0]))));
        } elseif ($tab === 'country' && is_string($user->country) && $user->country !== '') {
            $query->where('visibility', Post::VISIBILITY_PUBLIC)
                ->whereHas('author', fn (Builder $q) => $q->where('country', $user->country));
        } elseif ($tab === 'country' || $tab === 'activity') {
            // «Активність» вантажиться окремо, записи тут не потрібні.
            $query->whereRaw('1 = 0');
        } elseif ($tab === 'topics') {
            $query->where('visibility', Post::VISIBILITY_PUBLIC);
            app(Topics::class)->apply($query, app(Topics::class)->of($user));
        } else {
            $query->where('visibility', Post::VISIBILITY_PUBLIC);
        }

        if (($lang = $this->lang($request)) !== null) {
            $query->where('lang', $lang);
        }

        $this->signals->apply($query, $user, $tab === 'discover', in_array($tab, ['discover', 'country'], true));
        MutedWords::hidePosts($query, $user);

        return $query;
    }

    /**
     * Домішати до сторінки стрічки друзів записи з хештегами, за якими людина стежить: за часом, на своїх місцях,
     * не більше чверті сторінки. Повертає сторінку й id домішаних.
     *
     * @param  list<Post>  $posts  сторінка, новіші вгорі
     * @param  list<int>  $friendIds
     * @param  list<int>  $communityIds
     * @param  int|null  $before  id, старіші за який показує ця сторінка (null — перша)
     * @return array{list<Post>, list<int>}
     */
    public function mixTopics(Request $request, User $user, array $posts, array $friendIds, array $communityIds, ?int $before): array
    {
        $room = intdiv(count($posts), 3);
        $tags = $room > 0 && app(Plugins::class)->on('topic_follows') ? app(Topics::class)->of($user) : [];
        if ($tags === []) {
            return [$posts, []];
        }
        $query = $this->build($request, $user, 'discover', $friendIds, $communityIds);
        app(Topics::class)->apply($query, $tags);
        $found = $query->whereNotIn('author_id', [...$friendIds, $user->id])
            ->whereNot(fn (Builder $q) => $q->where('wall_type', 'community')->whereIn('wall_id', $communityIds ?: [0]))
            ->where('id', '>', $posts[count($posts) - 1]->id)
            ->when($before !== null, fn (Builder $q) => $q->where('id', '<', $before))
            ->orderByDesc('id')->limit($room)->get()->all();
        $all = [...$posts, ...$found];
        usort($all, fn (Post $a, Post $b) => $b->id <=> $a->id);

        return [$all, array_map(fn (Post $p) => $p->id, array_values($found))];
    }

    /** Скільки чужих записів з’явилось після найновішого показаного; понад MAX — MAX + 1. */
    public function fresh(Request $request, User $user, string $tab, int $after, bool $onlyFriends): int
    {
        if (! in_array($tab, self::TIMELINES, true) || $after <= 0) {
            return 0;
        }

        $newer = $this->build($request, $user, $tab, $this->friendships->friendIds($user), $this->communities->joinedIds($user), $onlyFriends)
            ->where('id', '>', $after)
            ->where('author_id', '!=', $user->id)
            ->select('id')
            ->limit(self::MAX + 1);

        return DB::query()->fromSub($newer, 'newer')->count();
    }
}
