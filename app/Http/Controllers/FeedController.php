<?php

namespace App\Http\Controllers;

use App\Models\Follow;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\Post;
use App\Models\User;
use App\Services\CommunityService;
use App\Services\EventCalendar;
use App\Services\Families\ReportService;
use App\Services\Feed\DiscoverRank;
use App\Services\Feed\FriendActivity;
use App\Services\Feed\SideWidgets;
use App\Services\Feed\Topics;
use App\Services\Feed\WhileAway;
use App\Services\FeedSignals;
use App\Services\FollowAlerts;
use App\Services\Friends\FriendList;
use App\Services\FriendshipService;
use App\Services\NightFeed;
use App\Services\Onboarding\NewcomerWeek;
use App\Services\PostPresenter;
use App\Services\Quests\DailyQuests;
use App\Services\Quests\WeeklyChallenges;
use App\Services\Streams\LiveStreams;
use App\Support\I18n\LanguageGuess;
use App\Support\Modules\ModuleManager;
use App\Support\MutedWords;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

class FeedController extends Controller
{
    public const PER_PAGE = 10;

    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly PostPresenter $presenter,
        private readonly CommunityService $communities,
        private readonly FeedSignals $signals,
    ) {}

    public function index(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        if ($user->pref('onboarded') === false) {
            return redirect()->route('start');
        }
        $friendIds = $this->friendships->friendIds($user);
        $communityIds = $this->communities->joinedIds($user);
        $hasSources = $friendIds !== [] || $communityIds !== [];
        $requested = $request->query('tab');
        $tab = match (true) {
            $requested === 'country' => 'country',
            $requested === 'activity' && $friendIds !== [] => 'activity',
            $requested === 'topics' && app(Plugins::class)->on('topic_follows') => 'topics',
            $requested === 'discover' || ! $hasSources => 'discover',
            default => 'friends',
        };

        $query = Post::query()
            ->visibleTo($user, $friendIds)
            ->whereHas('author', fn (Builder $q) => $q->whereNull('banned_at')->whereNull('frozen_at'));

        // «Друзі» — строго за часом, без алгоритму; за бажанням — лише друзі, без спільнот (запам’ятовується).
        if (in_array($request->query('only'), ['friends', 'all'], true)) {
            $user->mergePref(['feed_only_friends' => $request->query('only') === 'friends']);
        }
        $onlyFriends = (bool) $user->pref('feed_only_friends');
        // Нічний режим (23:00–06:00): лише друзі й сім’я, без спільнот.
        $night = $tab === 'friends' && app(NightFeed::class)->active($request, $user);
        if ($night) {
            $query->where('wall_type', '!=', 'community')->whereIn('author_id', app(NightFeed::class)->authors($user, $friendIds));
        } elseif ($tab === 'friends') {
            $query->where(fn (Builder $q) => $q
                ->where(fn (Builder $w) => $w->where('wall_type', '!=', 'community')->whereIn('author_id', [...$friendIds, $user->id]))
                ->when(! $onlyFriends, fn (Builder $q) => $q->orWhere(fn (Builder $w) => $w->where('wall_type', 'community')->whereIn('wall_id', $communityIds ?: [0]))));
        } elseif ($tab === 'country' && is_string($user->country) && $user->country !== '') {
            $query->where('visibility', Post::VISIBILITY_PUBLIC)
                ->whereHas('author', fn (Builder $q) => $q->where('country', $user->country));
        } elseif ($tab === 'country' || $tab === 'activity') {
            // «Активність» вантажиться окремо (activity()), записи тут не потрібні.
            $query->whereRaw('1 = 0');
        } elseif ($tab === 'topics') {
            $query->where('visibility', Post::VISIBILITY_PUBLIC);
            app(Topics::class)->apply($query, app(Topics::class)->of($user));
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
            ? app(DiscoverRank::class)->page($query, $user, $request->integer('page', 1), self::PER_PAGE, (string) $lang)->withQueryString()
            : $query->orderByDesc('id')->cursorPaginate(self::PER_PAGE)->withQueryString();
        $items = $this->presenter->many(new Collection($posts->items()), $user);

        // «Поки вас не було»: лише на першій сторінці й повному відкритті (не на догрузці).
        $away = $request->query('cursor') === null && $request->integer('page', 1) === 1 && ! $request->header('X-Inertia-Partial-Data')
            ? app(WhileAway::class)->take($user, true) : null;

        return Inertia::render('feed/index', [
            'whileAway' => $away,
            'newcomer' => app(NewcomerWeek::class)->forUser($user),
            // Простий старт (T6): «Спробуйте ще» — розділи, яких новачок поки не бачить.
            'simpleStart' => app(NetworkModes::class)->simpleCard($user),
            'tab' => $tab,
            'topics' => app(Plugins::class)->on('topic_follows') ? app(Topics::class)->of($user) : null,
            'onlyFriends' => $onlyFriends,
            'night' => $night,
            'lang' => $lang,
            'languages' => LanguageGuess::LANGS,
            'country' => $user->country,
            'tomorrow' => Inertia::defer(fn () => $this->tomorrow($user), 'events'),
            'quests' => Inertia::defer(fn () => app(ModuleManager::class)->enabled('quests') ? app(DailyQuests::class)->board($user) : [], 'events'),
            // Челенджі тижня (№274) — живий блок лобі «Завдання й сезон».
            'weekly' => Inertia::defer(fn () => app(ModuleManager::class)->enabled('quests') ? app(WeeklyChallenges::class)->board($user) : [], 'events'),
            'streaming' => Inertia::defer(fn () => app(LiveStreams::class)->friendsLive($user, $request->getHost()), 'events'),
            'hasFriends' => $hasSources,
            'posts' => Inertia::scroll(fn () => $posts->setCollection(collect($items))),
            'suggestions' => Inertia::defer(fn () => collect($this->friendships->suggestions($user, 5))
                ->map(fn (array $s) => [...$s['user']->toCard(), 'mutual' => $s['mutual'], 'reasons' => $s['reasons']])
                ->all()),
            'onlineFriends' => Inertia::defer(fn () => User::query()
                ->whereIn('id', app(FriendList::class)->here($user))
                ->orderByDesc('last_seen_at')
                ->limit(12)
                ->get()
                ->map->toCard()
                ->all()),
            'picks' => $this->picks($user),
            'sameGame' => app(ModuleManager::class)->enabled('games') ? app(FollowAlerts::class)->sameGame($user) : [],
            // «Граю в…» друзів — лише в режимах, де є ця можливість (у «Класиці», «Мінімалі» — ні).
            'playingNow' => ! (app(NetworkModes::class)->featuresFor($user)['playing'] ?? true) ? [] : User::query()
                ->whereIn('id', app(FriendList::class)->zones($user)['playing'])
                ->orderByDesc('playing_until')
                ->limit(12)
                ->get()
                ->map->toCard()
                ->all(),
            'birthdays' => Inertia::defer(fn () => User::query()
                ->whereIn('id', $friendIds)
                ->whereNotNull('birthday')
                ->whereMonth('birthday', now()->month)
                ->whereDay('birthday', '>=', now()->day)
                ->get()
                ->sortBy(fn (User $u) => $u->birthday?->day)
                ->take(4)
                ->values()
                ->map(fn (User $u) => [...$u->toCard(), 'birthday' => $u->birthday?->toDateString()])
                ->all()),
        ]);
    }

    /** Активність друзів за тиждень (вкладка «Активність»): ігри, відгуки, добірки, нові друзі, спільноти. */
    public function activity(Request $request): JsonResponse
    {
        $before = $request->query('before');

        return response()->json(['items' => app(FriendActivity::class)->for($request->user(), is_string($before) ? $before : null)]);
    }

    /** Віджети ПК і планшета: музика, «Що подивитися» (ШІ), роздачі, GameCast. */
    public function widgets(Request $request): JsonResponse
    {
        return response()->json(app(SideWidgets::class)->for($request->user()));
    }

    /**
     * Події клану чи сім’ї людини, що будуть завтра (за київським часом).
     *
     * @return list<array<string, mixed>>
     */
    public function tomorrowFor(User $user): array
    {
        return $this->tomorrow($user);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function tomorrow(User $user): array
    {
        $day = now(ReportService::TIMEZONE)->addDay()->toDateString();
        $items = [];
        // Події кланів і сімей — лише якщо ці розділи є в режимі людини.
        foreach (array_keys(array_filter(['clan' => 'clans', 'family' => 'families'], fn (string $module) => app(ModuleManager::class)->enabled($module))) as $kind) {
            foreach (app(EventCalendar::class)->upcoming($user, $kind) as $item) {
                $startsAt = Carbon::parse((string) $item['starts_at'])->setTimezone(ReportService::TIMEZONE);
                if ($startsAt->toDateString() === $day && ($item['status'] ?? null) !== 'declined') {
                    $items[] = $item;
                }
            }
        }
        usort($items, fn (array $a, array $b) => strcmp((string) $a['starts_at'], (string) $b['starts_at']));

        return array_slice($items, 0, 3);
    }

    /**
     * @return list<array{kind: string, title: string, href: string, image: string|null}>
     */
    private function picks(User $user): array
    {
        $rows = Follow::query()->where('user_id', $user->id)->latest('id')->limit(12)->get();
        $gamesOn = app(ModuleManager::class)->enabled('games');
        $serversOn = app(ModuleManager::class)->enabled('servers');
        $games = Game::query()->whereIn('id', $rows->where('kind', Follow::GAME)->pluck('subject_id'))->get()->keyBy('id');
        $servers = GtaServer::query()->whereIn('id', $rows->where('kind', Follow::SERVER)->pluck('subject_id'))->get()->keyBy('id');
        $items = [];
        foreach ($rows as $row) {
            if ($row->kind === Follow::GAME && $gamesOn && isset($games[$row->subject_id])) {
                $game = $games[$row->subject_id];
                $items[] = ['kind' => 'game', 'title' => $game->name, 'href' => '/games/'.$game->slug, 'image' => $game->cover];
            }
            if ($row->kind === Follow::SERVER && $serversOn && isset($servers[$row->subject_id])) {
                $server = $servers[$row->subject_id];
                $items[] = ['kind' => 'server', 'title' => $server->name, 'href' => '/servers/'.$server->slug, 'image' => $server->icon];
            }
        }

        return $items;
    }
}
