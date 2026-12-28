<?php

namespace App\Http\Controllers;

use App\Jobs\RefreshMoviePlayers;
use App\Models\Comment;
use App\Models\Like;
use App\Models\Movie;
use App\Models\MovieList;
use App\Models\MovieRequest;
use App\Models\MovieSource;
use App\Models\Track;
use App\Models\User;
use App\Services\Cinema\CinemaException;
use App\Services\Cinema\CinemaPlayers;
use App\Services\Cinema\CinemaService;
use App\Services\Cinema\CinemaSidebar;
use App\Services\Cinema\EpisodeGuide;
use App\Services\Cinema\EpisodeMarks;
use App\Services\Cinema\FlixcdnPlayer;
use App\Services\Cinema\Handoff;
use App\Services\Cinema\KodikClient;
use App\Services\Cinema\Metadata\MetadataEnricher;
use App\Services\Cinema\Metadata\TmdbProvider;
use App\Services\Cinema\MovieOfWeek;
use App\Services\Cinema\PlayerHealth;
use App\Services\Cinema\Recommendations;
use App\Services\Cinema\TmdbAutoParse;
use App\Services\Cinema\VideoseedClient;
use App\Services\Cinema\Waiting;
use App\Services\FriendshipService;
use App\Services\Moderation\ContentFilter;
use App\Services\Moderation\ToxicComments;
use App\Services\PostPresenter;
use App\Services\SavedItems;
use App\Support\CommentOrder;
use App\Support\Plugins\Plugins;
use App\Support\Stickers;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class CinemaController extends Controller
{
    /** Скільки тайтлів показує один день розкладу. */
    private const SCHEDULE_PER_DAY = 60;

    public const PER_PAGE = 24;

    public const PREVIEW_COMMENTS = 20;

    public const SORTS = ['new', 'updated', 'popular', 'rating', 'year'];

    public function __construct(
        private readonly CinemaService $cinema,
        private readonly PostPresenter $presenter,
        private readonly FriendshipService $friendships,
    ) {}

    public function index(Request $request): Response
    {
        $user = $request->user();
        $filters = $request->validate([
            'type' => ['nullable', Rule::in(array_keys(Movie::TYPES))],
            'genre' => ['nullable', 'string', 'max:60'],
            'year' => ['nullable', 'integer', 'min:1900', 'max:2100'],
            'country' => ['nullable', 'string', 'max:60'],
            'release' => ['nullable', Rule::in(array_keys(Movie::RELEASE))],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'q' => ['nullable', 'string', 'max:100'],
        ]);
        $sort = $filters['sort'] ?? 'new';
        $plugins = app(Plugins::class);
        $filtered = filled($filters['type'] ?? null) || filled($filters['genre'] ?? null) || filled($filters['year'] ?? null)
            || filled($filters['country'] ?? null) || filled($filters['release'] ?? null) || filled($filters['q'] ?? null);

        $catalog = Movie::query()->published()
            ->search($filters['q'] ?? null)
            ->when($filters['type'] ?? null, fn (Builder $q, string $type) => $q->where('type', $type))
            ->when($filters['year'] ?? null, fn (Builder $q, int $year) => $q->where('year', $year))
            ->when($filters['genre'] ?? null, fn (Builder $q, string $genre) => $q->whereJsonContains('genres', $genre))
            ->when($filters['country'] ?? null, fn (Builder $q, string $country) => $q->whereJsonContains('countries', $country))
            ->when($filters['release'] ?? null, fn (Builder $q, string $release) => match ($release) {
                'announced' => $q->where(fn (Builder $w) => $w->where('release_status', 'announced')->orWhere(fn (Builder $a) => $a->whereNull('release_status')->where('year', '>', now()->year))),
                'ongoing' => $q->where(fn (Builder $w) => $w->where('release_status', 'ongoing')->orWhere(fn (Builder $a) => $a->whereNull('release_status')
                    ->whereIn('type', ['serial', 'anime', 'cartoon', 'documentary'])->where('episodes_count', '>', 1)
                    ->where('year', '>=', now()->year - 1)->where('updated_at', '>=', now()->subDays(30)))),
                default => $q->where(fn (Builder $w) => $w->where('release_status', 'released')->orWhere(fn (Builder $a) => $a->whereNull('release_status')->where(fn (Builder $o) => $o->whereNull('year')->orWhere('year', '<=', now()->year)))),
            });

        match ($sort) {
            'popular' => $catalog->orderByDesc('views_count'),
            'rating' => $catalog->orderByDesc('score'),
            'year' => $catalog->orderByDesc('year'),
            // «Нещодавно оновлені» — де нещодавно з'явилися нові серії чи озвучки, а не коли змінили запис.
            'updated' => $catalog->orderByDesc(
                DB::table('movie_sources')->selectRaw('max(updated_at)')->whereColumn('movie_sources.movie_id', 'movies.id')
            ),
            default => $catalog->orderByDesc('created_at'),
        };
        $page = $catalog->orderByDesc('id')->paginate(self::PER_PAGE)->withQueryString();
        $byId = $page->getCollection()->keyBy('id');
        $page->setCollection(collect($this->withProgress(array_values($page->getCollection()->map(fn (Movie $m) => $m->toCard())->all())))
            ->map(fn (array $card) => [
                ...$card,
                'description' => $byId[$card['id']]->description,
                'countries' => array_values(array_filter((array) ($byId[$card['id']]->countries ?? []), 'is_string')),
                'duration' => $byId[$card['id']]->duration,
            ]));

        return Inertia::render('cinema/index', [
            'filters' => [
                'type' => $filters['type'] ?? null,
                'genre' => $filters['genre'] ?? null,
                'year' => $filters['year'] ?? null,
                'country' => $filters['country'] ?? null,
                'release' => $filters['release'] ?? null,
                'sort' => $sort,
                'q' => $filters['q'] ?? '',
            ],
            'filtered' => $filtered,
            'movies' => Inertia::scroll(fn () => $page),
            'total' => $page->total(),
            // Порожній пошук — сторінка сама спитає TMDB (/cinema/lookup) і покаже додане.
            'lookup' => filled($filters['q'] ?? null) && $page->total() === 0 && app(TmdbAutoParse::class)->config()['search_import']
                && app(TmdbProvider::class)->configured(),
            'featured' => $filtered ? [] : $this->featured(),
            'rows' => $filtered ? [] : array_values(array_filter([
                ['key' => 'continue', 'title' => 'Продовжити перегляд', 'movies' => $this->watching($user)],
                $plugins->on('watch_later') ? ['key' => 'later', 'title' => 'Буду дивитися', 'movies' => $this->cards($this->listQuery($user, 'planned')->limit(12)->get())] : null,
                ['key' => 'popular', 'title' => 'Популярне зараз', 'movies' => $this->cards(Movie::query()->published()->orderByDesc('views_count')->orderByDesc('id')->limit(16)->get())],
                ['key' => 'top', 'title' => 'Найвищий рейтинг', 'movies' => $this->cards(Movie::query()->published()->orderByDesc('score')->limit(16)->get())],
            ])),
            'types' => collect(Movie::TYPES)->map(fn (string $label, string $key) => ['key' => $key, 'label' => $label])->values(),
            'typeCounts' => Movie::query()->published()->selectRaw('type, count(*) as aggregate')->groupBy('type')->pluck('aggregate', 'type')->map(fn ($v) => (int) $v),
            'genres' => $this->genres(),
            'years' => Movie::query()->published()->whereNotNull('year')->distinct()->orderByDesc('year')->limit(60)->pluck('year')->map(fn ($y) => (int) $y)->values(),
            'myCounts' => $this->myCounts($user),
            'requests' => $plugins->on('movie_request') ? MovieRequest::query()->where('user_id', $user->id)->latest('id')->limit(5)->pluck('title')->all() : [],
            'playback' => $this->playbackPrefs($user),
            // Вкладки-каруселі головної: свіжі тайтли кожного популярного типу.
            'byType' => $filtered ? [] : collect(['serial', 'movie', 'anime', 'cartoon'])
                ->map(fn (string $type) => ['key' => $type, 'label' => Movie::TYPES[$type] ?? $type, 'movies' => $this->cards(Movie::query()->published()->where('type', $type)->latest('updated_at')->limit(12)->get())])
                ->filter(fn (array $row) => $row['movies'] !== [])->values(),
            'side' => Inertia::defer(fn () => app(CinemaSidebar::class)->data(), 'side'),
        ]);
    }

    public function ten(User $user): Response
    {
        app(Plugins::class)->ensure('top_ten');
        abort_unless(app(FriendshipService::class)->opens($user, request()->user()), 404);
        $ids = array_slice(array_map('intval', (array) $user->pref('top_ten', [])), 0, 10);
        $movies = Movie::query()->published()->whereIn('id', $ids)->get()->sortBy(fn (Movie $movie) => array_search($movie->id, $ids, true))->values();

        return Inertia::render('cinema/ten', [
            'owner' => $user->toCard(),
            'movies' => $this->cards($movies),
            'mine' => $user->is(request()->user()),
            'following' => DB::table('rating_follows')->where('user_id', request()->user()->id)->where('author_id', $user->id)->exists(),
        ]);
    }

    public function toggleTen(Request $request): RedirectResponse
    {
        app(Plugins::class)->ensure('top_ten');
        $data = $request->validate(['movie_id' => ['required', 'integer']]);
        $movie = Movie::query()->published()->find($data['movie_id']);
        abort_unless($movie instanceof Movie, 404);
        $ids = array_values(array_map('intval', (array) $request->user()->pref('top_ten', [])));
        if (in_array($movie->id, $ids, true)) {
            $ids = array_values(array_filter($ids, fn (int $id) => $id !== $movie->id));
        } elseif (count($ids) < 10) {
            $ids[] = $movie->id;
        }
        $request->user()->mergePref(['top_ten' => $ids]);

        return back();
    }

    public function followRatings(Request $request, User $user): RedirectResponse
    {
        app(Plugins::class)->ensure('rating_follow');
        $viewer = $request->user();
        abort_if($viewer->is($user), 422);
        $exists = DB::table('rating_follows')->where('user_id', $viewer->id)->where('author_id', $user->id)->exists();
        if ($exists) {
            DB::table('rating_follows')->where('user_id', $viewer->id)->where('author_id', $user->id)->delete();
        } else {
            DB::table('rating_follows')->insertOrIgnore([
                'user_id' => $viewer->id,
                'author_id' => $user->id,
                'created_at' => now(),
            ]);
        }

        return back();
    }

    public function requestMovie(Request $request): RedirectResponse
    {
        app(Plugins::class)->ensure('movie_request');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'year' => ['nullable', 'integer', 'min:1900', 'max:2100'],
        ]);
        MovieRequest::query()->updateOrCreate(
            ['user_id' => $request->user()->id, 'title' => trim($data['title'])],
            ['year' => $data['year'] ?? null],
        );
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запит збережено.']);

        return back();
    }

    public function playback(Request $request): RedirectResponse
    {
        $plugins = app(Plugins::class);
        abort_unless($plugins->on('preferred_player') || $plugins->on('subtitle_language'), 404);
        $data = $request->validate([
            'player' => ['nullable', Rule::in(['kodik', 'videoseed', 'flixcdn', 'youtube'])],
            'subs' => ['nullable', Rule::in(['uk', 'en', 'ru'])],
        ]);
        $patch = [];
        if ($plugins->on('preferred_player')) {
            $patch['cinema_player'] = (string) ($data['player'] ?? '');
        }
        if ($plugins->on('subtitle_language')) {
            $patch['cinema_subs'] = (string) ($data['subs'] ?? '');
        }
        $request->user()->mergePref($patch);

        return back();
    }

    /**
     * @return array{player: string, subs: string}
     */
    private function playbackPrefs(User $user): array
    {
        $plugins = app(Plugins::class);

        return [
            'player' => $plugins->on('preferred_player') ? (string) $user->pref('cinema_player', '') : '',
            'subs' => $plugins->on('subtitle_language') ? (string) $user->pref('cinema_subs', '') : '',
        ];
    }

    /**
     * Сезони й серії для застосунку (на сайті це відкладений prop сторінки, який міст не віддає).
     * episodes: null — посерійний режим вимкнено; [] — серій немає (фільм).
     */
    public function episodeList(Request $request, Movie $movie): JsonResponse
    {
        $viewer = $request->user();
        abort_unless($movie->is_published || $viewer->isStaff(), 404);
        // Застосунок чекає цей запит окремо від сторінки — тут можна дотягнути нові озвучки одразу,
        // навіть якщо черга на сервері не запущена.
        if (RefreshMoviePlayers::due($movie)) {
            RefreshMoviePlayers::dispatchSync($movie->id);
            $movie->refresh();
        }
        $movie->load('sources');

        return response()->json([
            'players' => $this->cinema->players($movie, $viewer),
            // Застосунок завжди обирає серію сам (плеєр без власних перемикачів), тож список — незалежно від посерійного режиму сайту.
            'episodes' => $movie->sources->contains(fn ($s) => in_array($s->provider, ['kodik', 'videoseed'], true)) ? app(EpisodeGuide::class)->seasons($movie) : null,
            'marks' => app(Plugins::class)->on('episode_marks') ? app(EpisodeMarks::class)->keys($viewer, $movie) : [],
        ]);
    }

    /**
     * Розподіл оцінок (1–10) і скільки людей має тайтл у кожному списку — для блоків «Рейтинг»
     * і «У списках у людей».
     *
     * @return array{ratings: array<int, int>, statuses: array<string, int>}
     */
    private function audience(Movie $movie): array
    {
        $ratings = array_fill(1, 10, 0);
        foreach (DB::table('movie_user')->where('movie_id', $movie->id)->whereNotNull('rating')
            ->selectRaw('rating, count(*) as total')->groupBy('rating')->pluck('total', 'rating') as $rating => $total) {
            if (isset($ratings[(int) $rating])) {
                $ratings[(int) $rating] = (int) $total;
            }
        }
        $statuses = array_fill_keys(array_keys(Movie::STATUSES), 0);
        foreach (DB::table('movie_user')->where('movie_id', $movie->id)->whereNotNull('status')
            ->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status') as $status => $total) {
            if (isset($statuses[(string) $status])) {
                $statuses[(string) $status] = (int) $total;
            }
        }

        return ['ratings' => $ratings, 'statuses' => $statuses];
    }

    /**
     * Прямі потоки серії для власного плеєра застосунку (Kodik video-links, ключ партнера в адмінці).
     * available=false — ключа немає чи озвучка не Kodik: застосунок відкриває веб-плеєр.
     */
    public function stream(Request $request, Movie $movie): JsonResponse
    {
        $viewer = $request->user();
        abort_unless($movie->is_published || $viewer->isStaff(), 404);
        $data = $request->validate([
            'source' => ['required', 'integer'],
            'season' => ['nullable', 'integer', 'min:1', 'max:100'],
            'episode' => ['nullable', 'integer', 'min:1', 'max:5000'],
        ]);
        $source = $movie->sources()->whereKey((int) $data['source'])->where('is_hidden', false)->first();
        $kodik = app(KodikClient::class);
        if ($source === null || $source->provider !== 'kodik' || ! $kodik->streamsAvailable()) {
            return response()->json(['available' => false, 'qualities' => []]);
        }
        $season = isset($data['season']) ? (int) $data['season'] : null;
        $episode = isset($data['episode']) ? (int) $data['episode'] : null;

        try {
            // Посилання живуть недовго — кешуємо на 10 хвилин.
            $qualities = Cache::remember("cinema.stream.{$source->id}.{$season}.{$episode}", 600, function () use ($kodik, $source, $season, $episode) {
                $link = $kodik->episodeLink($source->external_id, $season, $episode) ?? ($episode === null ? $source->link : null);

                return $link === null ? [] : $kodik->streams($link);
            });
        } catch (CinemaException $e) {
            report($e);
            $qualities = [];
        }

        return response()->json([
            'available' => $qualities !== [],
            'qualities' => collect($qualities)->map(fn (string $url, string $label) => ['label' => $label, 'url' => $url])->values(),
        ]);
    }

    /** «Не відкривається»: рахуємо скаргу й перевіряємо плеєр позачергово. */
    public function brokenPlayer(Request $request, Movie $movie): JsonResponse
    {
        abort_unless($movie->is_published || $request->user()->isStaff(), 404);
        $data = $request->validate(['source' => ['required', 'integer']]);
        app(PlayerHealth::class)->report($movie->sources()->whereKey((int) $data['source'])->firstOrFail(), $request->user());

        return response()->json(['ok' => true]);
    }

    /** Посерійний режим (Адмінка → Кіно → Плеєри) і є плеєр, що відкриває окрему серію. */
    private function episodeMode(Movie $movie): bool
    {
        return app(CinemaPlayers::class)->config()['episodes']
            && $movie->sources->contains(fn ($s) => in_array($s->provider, ['kodik', 'videoseed'], true));
    }

    public function show(Request $request, Movie $movie): Response
    {
        $viewer = $request->user();
        abort_unless($movie->is_published || $viewer->isStaff(), 404);

        $this->cinema->recordView($movie, $request);
        $movie->load('sources');
        // Давно не оновлені плеєри — у фоні дотягуємо нові озвучки (сторінка не чекає).
        if (RefreshMoviePlayers::due($movie) && config('queue.default') !== 'sync') {
            RefreshMoviePlayers::dispatch($movie->id);
        }

        $pinned = $movie->comments()->with('user')->where('is_pinned', true)->get();
        $comments = $pinned->concat(
            $movie->comments()->with('user')->where('is_pinned', false)->latest('id')->limit(self::PREVIEW_COMMENTS)->get()->reverse()->values(),
        )->unique('id')->values();
        $liked = $this->likedComments($viewer, $comments);

        $genres = $movie->genres ?? [];
        $similar = Movie::query()->published()
            ->whereKeyNot($movie->id)
            ->where('type', $movie->type)
            ->when($genres !== [], fn (Builder $q) => $q->where(function (Builder $q) use ($genres) {
                foreach (array_slice($genres, 0, 3) as $genre) {
                    $q->orWhereJsonContains('genres', $genre);
                }
            }))
            ->orderByDesc('views_count')
            ->limit(12)
            ->get();

        return Inertia::render('cinema/show', [
            'movie' => [
                ...$movie->toCard(),
                'genres' => $genres,
                'description' => $movie->description,
                'countries' => $movie->countries ?? [],
                'duration' => $movie->duration,
                'ratings' => array_filter([
                    'imdb' => $movie->rating_imdb,
                    'shikimori' => $movie->rating_shikimori,
                    'tmdb' => $movie->rating_tmdb,
                ], fn ($v) => $v !== null),
                'tagline' => $movie->tagline,
                'trailer_url' => $movie->trailer_url,
                'user_rating' => $movie->userRating(),
                'ratings_count' => $movie->ratings_count,
                'watchers_count' => $movie->watchers_count,
                'views_count' => $movie->views_count + 1,
                'comments_count' => $movie->comments_count,
                'comments_enabled' => $movie->comments_enabled,
                'is_published' => $movie->is_published,
                'imdb_id' => $movie->imdb_id,
                'shikimori_id' => $movie->shikimori_id,
                'tmdb_id' => $movie->tmdb_id,
            ],
            'players' => $this->cinema->players($movie, $viewer),
            // Посерійний режим (Адмінка → Кіно → Плеєри): сезони й серії — окремим запитом, бо це звернення до API.
            'episodes' => $this->episodeMode($movie)
                ? Inertia::defer(fn () => app(EpisodeGuide::class)->seasons($movie))
                : null,
            'state' => $this->cinema->stateFor($movie, $viewer),
            'audience' => $this->audience($movie),
            'statuses' => $this->statusOptions(),
            'friends' => $this->friendsWatching($viewer, $movie),
            'seen' => app(Plugins::class)->on('friends_seen') ? $this->friendsSeen($viewer, $movie) : [],
            'taste' => app(Plugins::class)->on('similar_taste') ? $this->similarTaste($viewer) : [],
            'episodeMarks' => app(Plugins::class)->on('episode_marks') ? app(EpisodeMarks::class)->keys($viewer, $movie) : [],
            'similar' => $this->cards($similar),
            'comments' => $comments->map(fn (Comment $c) => $this->presenter->comment($c, $viewer, $liked->has($c->id), $viewer->isStaff()))->values(),
            'can' => ['manage' => $viewer->isStaff()],
            // Картки як у музиці: обкладинка, тривалість — грають у плеєрі сайту.
            'soundtrack' => $movie->tracks()->get()->map(fn (Track $track) => $track->toCard())->all(),
            'saved' => app(SavedItems::class)->has($viewer, 'movie', $movie->id),
            'pinned' => is_array($pin = $viewer->pref('pin')) && ($pin['kind'] ?? null) === 'movie' && (int) ($pin['id'] ?? 0) === $movie->id,
            'playback' => $this->playbackPrefs($viewer),
            'waiting' => app(Plugins::class)->on('waiting_list') ? app(Waiting::class)->movieState($viewer, $movie) : null,
            'inTopTen' => app(Plugins::class)->on('top_ten') && in_array($movie->id, array_map('intval', (array) $viewer->pref('top_ten', [])), true),
            'side' => Inertia::defer(fn () => app(CinemaSidebar::class)->data(), 'side'),
        ]);
    }

    public function my(Request $request): Response
    {
        $user = $request->user();
        $data = $request->validate(['status' => ['nullable', Rule::in(['all', 'rated', 'history', 'saved', 'lists', ...array_keys(Movie::STATUSES)])]]);
        $status = $data['status'] ?? 'all';

        $lists = null;
        if ($status === 'history') {
            // Історія: тайтли з прогресом — остання серія, озвучка й коли дивились.
            $query = $this->listQuery($user, 'all')->whereNotNull('movie_user.episode')
                ->addSelect('movie_user.player_key as my_player', 'movie_user.updated_at as my_updated_at');
        } elseif ($status === 'saved') {
            $query = Movie::query()->published()
                ->join('saves', fn ($j) => $j->on('saves.subject_id', '=', 'movies.id')->where('saves.kind', 'movie')->where('saves.user_id', $user->id))
                ->leftJoin('movie_user', fn ($j) => $j->on('movie_user.movie_id', '=', 'movies.id')->where('movie_user.user_id', $user->id))
                ->select('movies.*', 'movie_user.status as my_status', 'movie_user.rating as my_rating')
                ->orderByDesc('saves.id');
        } else {
            $query = $this->listQuery($user, $status === 'lists' ? 'all' : $status);
        }
        if ($status === 'lists') {
            $lists = MovieList::query()->where('user_id', $user->id)->latest('updated_at')->limit(60)->get()
                ->map(fn (MovieList $list) => $list->toCard())->values();
        }

        $page = $query->paginate(self::PER_PAGE)->withQueryString();
        $page->setCollection($page->getCollection()->map(fn (Movie $m) => [
            ...$m->toCard(),
            'description' => $m->description,
            'my_status' => $m->getAttribute('my_status'),
            'my_rating' => $m->getAttribute('my_rating') !== null ? (int) $m->getAttribute('my_rating') : null,
            'progress' => $m->getAttribute('my_episode') !== null ? [
                'season' => $m->getAttribute('my_season') !== null ? (int) $m->getAttribute('my_season') : null,
                'episode' => (int) $m->getAttribute('my_episode'),
                'voice' => $this->voiceName($m, $m->getAttribute('my_player')),
                'at' => $m->getAttribute('my_updated_at') ? Carbon::parse($m->getAttribute('my_updated_at'))->toIso8601String() : null,
            ] : null,
        ]));

        return Inertia::render('cinema/my', [
            'status' => $status,
            'movies' => Inertia::scroll(fn () => $page),
            'total' => $page->total(),
            'lists' => $lists,
            'statuses' => $this->statusOptions(),
            'counts' => $this->myCounts($user),
            'side' => Inertia::defer(fn () => app(CinemaSidebar::class)->data(), 'side'),
        ]);
    }

    /**
     * «Огляд» кінопорталу: банери, обговорюване, що дивляться зараз, рекомендації, колекції й коментарі тижня.
     */
    public function overview(Request $request): Response
    {
        $user = $request->user();
        $week = now()->subDays(7);

        $discussed = Cache::remember('cinema.overview.discussed', now()->addMinutes(10), fn () => Movie::query()->published()
            ->withCount(['comments as recent_comments' => fn (Builder $q) => $q->where('created_at', '>=', now()->subDay())])
            ->orderByDesc('recent_comments')->orderByDesc('comments_count')->limit(5)->get()
            ->map(fn (Movie $m) => [...$m->toCard(), 'comments_count' => (int) $m->comments_count])->values()->all());

        $watchingIds = Cache::remember('cinema.overview.watching', now()->addMinutes(10), fn () => DB::table('movie_user')
            ->where('status', 'watching')->where('updated_at', '>=', $week)
            ->selectRaw('movie_id, count(*) as total')->groupBy('movie_id')->orderByDesc('total')->limit(12)->pluck('movie_id')->all());
        $watchingNow = Movie::query()->published()->whereIn('id', $watchingIds)->get()
            ->sortBy(fn (Movie $m) => array_search($m->id, $watchingIds, true))->values();
        if ($watchingNow->isEmpty()) {
            $watchingNow = Movie::query()->published()->orderByDesc('views_count')->limit(12)->get();
        }

        $collections = MovieList::query()->where('is_public', true)->where('items_count', '>', 0)
            ->orderByDesc('likes_count')->orderByDesc('followers_count')->latest('updated_at')->limit(8)->get()
            ->map(fn (MovieList $list) => $list->toCard())->values();

        $comments = Comment::query()->with(['user', 'movie'])->whereNotNull('movie_id')->where('created_at', '>=', $week)
            ->orderByDesc('likes_count')->latest('id')->limit(6)->get()
            ->filter(fn (Comment $c) => $c->movie !== null && $c->movie->is_published)
            ->map(fn (Comment $c) => [
                'id' => $c->id,
                'body' => Str::limit((string) $c->body, 160),
                'likes' => (int) $c->likes_count,
                'created_at' => $c->created_at->toIso8601String(),
                'user' => $c->user?->toCard(),
                'movie' => ['title' => $c->movie->title, 'href' => '/cinema/'.$c->movie->slug],
            ])->values();

        return Inertia::render('cinema/overview', [
            'featured' => $this->featured(),
            'recommended' => $this->recommended($user),
            'discussed' => $discussed,
            'watchingNow' => $this->cards($watchingNow),
            'collections' => $collections,
            'comments' => $comments,
            'counts' => $this->myCounts($user),
            'side' => Inertia::defer(fn () => app(CinemaSidebar::class)->data(), 'side'),
        ]);
    }

    /**
     * Розклад: онгоінги з серіями, що виходили останні три тижні, за днем тижня останнього оновлення.
     */
    /** «Тайтл тижня»: кандидати, голоси й переможець минулого тижня. */
    public function week(Request $request): JsonResponse
    {
        return response()->json(app(MovieOfWeek::class)->board($request->user()));
    }

    /** Голос за «Тайтл тижня» (можна перенести на інший тайтл до кінця тижня). */
    public function voteWeek(Request $request, Movie $movie): JsonResponse
    {
        app(MovieOfWeek::class)->vote($request->user(), $movie);

        return response()->json(app(MovieOfWeek::class)->board($request->user()));
    }

    public function schedule(): Response
    {
        $rows = DB::table('movie_sources')
            ->join('movies', 'movies.id', '=', 'movie_sources.movie_id')
            ->where('movies.is_published', true)->whereNull('movies.deleted_at')
            ->whereIn('movies.type', ['serial', 'anime', 'cartoon'])
            ->where('movie_sources.updated_at', '>=', now()->subDays(21))
            ->selectRaw('movie_sources.movie_id, max(movie_sources.updated_at) as last_at')
            ->groupBy('movie_sources.movie_id')->orderByDesc('last_at')->cursor();
        // Після оновлення плеєрів «свіжим» стає весь каталог: беремо найновіші на кожен день, а не всі тисячі
        // (повний список вичерпував пам'ять сервера).
        $picked = [];
        $perDay = array_fill(1, 7, 0);
        foreach ($rows as $row) {
            $day = Carbon::parse($row->last_at)->dayOfWeekIso;
            if ($perDay[$day] < self::SCHEDULE_PER_DAY) {
                $perDay[$day]++;
                $picked[] = $row;
            }
            if (count($picked) === 7 * self::SCHEDULE_PER_DAY) {
                break;
            }
        }
        $movies = Movie::query()->whereIn('id', array_column($picked, 'movie_id'))->get()->keyBy('id');

        $days = [];
        foreach ($picked as $row) {
            $movie = $movies->get($row->movie_id);
            if (! $movie instanceof Movie) {
                continue;
            }
            $at = Carbon::parse($row->last_at);
            $days[$at->dayOfWeekIso][] = [...$movie->toCard(), 'last_at' => $at->toIso8601String()];
        }
        ksort($days);

        return Inertia::render('cinema/schedule', [
            'days' => collect($days)->map(fn (array $items, int $day) => ['day' => $day, 'movies' => array_values(collect($items)->sortByDesc('last_at')->all())])->values(),
            'side' => Inertia::defer(fn () => app(CinemaSidebar::class)->data(), 'side'),
        ]);
    }

    /** «Рандом»: випадковий опублікований тайтл. */
    /** Бічна колонка (навігація й віджети) окремо — для застосунку: міст не віддає відкладених props. */
    public function side(CinemaSidebar $sidebar): JsonResponse
    {
        return response()->json($sidebar->data());
    }

    public function random(): RedirectResponse
    {
        $movie = Movie::query()->published()->inRandomOrder()->first();
        abort_unless($movie instanceof Movie, 404);

        return redirect('/cinema/'.$movie->slug);
    }

    /**
     * «Вам сподобається»: гібридні рекомендації (див. Recommendations) з поясненням.
     *
     * @return list<array<string, mixed>>
     */
    private function recommended(User $user, int $limit = 12): array
    {
        $picks = app(Recommendations::class)->for($user, $limit);
        $cards = $this->cards(new Collection(array_map(fn (array $p) => $p['movie'], $picks)));
        foreach ($cards as $i => $card) {
            $cards[$i]['reason'] = $picks[$i]['reason'] ?? null;
        }

        return $cards;
    }

    /** Повна добірка «Вам сподобається» (JSON для сайту й застосунку). */
    public function forYou(Request $request): JsonResponse
    {
        return response()->json(['movies' => $this->recommended($request->user(), 48)]);
    }

    /** «Продовжити на іншому пристрої»: пропозиція, якщо дивились на іншому пристрої. */
    public function handoff(Request $request): JsonResponse
    {
        return response()->json(['handoff' => app(Handoff::class)->offer($request->user(), $request)]);
    }

    /** «Продовжити на іншому пристрої» — відхилити пропозицію. */
    public function dismissHandoff(Request $request): JsonResponse
    {
        app(Handoff::class)->clear($request->user());

        return response()->json(['ok' => true]);
    }

    /** «Не цікаво»: прибрати тайтл із рекомендацій назавжди. */
    public function dismiss(Request $request, Movie $movie): JsonResponse
    {
        app(Recommendations::class)->dismiss($request->user(), $movie);

        return response()->json(['ok' => true]);
    }

    /** Назва озвучки за ключем плеєра (provider:external_id). */
    private function voiceName(Movie $movie, mixed $playerKey): ?string
    {
        if (! is_string($playerKey) || ! str_contains($playerKey, ':')) {
            return null;
        }
        [$provider, $external] = explode(':', $playerKey, 2);

        return MovieSource::query()->where('movie_id', $movie->id)->where('provider', $provider)->where('external_id', $external)->value('translation');
    }

    /**
     * Пошук у каталозі нічого не дав — шукаємо в TMDB і додаємо знайдене з плеєром (див. TmdbAutoParse::searchImport).
     */
    public function lookup(Request $request): JsonResponse
    {
        $data = $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']]);
        $movies = app(TmdbAutoParse::class)->searchImport(
            $data['q'],
            $this->cinema,
            app(VideoseedClient::class),
            app(KodikClient::class),
            app(MetadataEnricher::class),
        );

        return response()->json(['movies' => array_map(fn (Movie $m) => $m->toCard(), $movies)]);
    }

    public function search(Request $request): JsonResponse
    {
        $data = $request->validate(['q' => ['nullable', 'string', 'max:100']]);

        $movies = Movie::query()->published()
            ->search($data['q'] ?? null)
            ->orderByDesc('views_count')
            ->limit(20)
            ->get();

        return response()->json(['movies' => $this->cards($movies)]);
    }

    public function status(Request $request, Movie $movie): JsonResponse
    {
        abort_unless($movie->is_published, 404);
        $data = $request->validate(['status' => ['nullable', Rule::in(array_keys(Movie::STATUSES))]]);

        $this->cinema->setStatus($request->user(), $movie, $data['status'] ?? null);
        app(Recommendations::class)->forget($request->user());

        return $this->stateResponse($request->user(), $movie);
    }

    public function rate(Request $request, Movie $movie): JsonResponse
    {
        abort_unless($movie->is_published, 404);
        $data = $request->validate(['rating' => ['nullable', 'integer', 'between:1,10']]);

        $this->cinema->rate($request->user(), $movie, $data['rating'] ?? null);
        app(Recommendations::class)->forget($request->user());

        return $this->stateResponse($request->user(), $movie);
    }

    public function started(Request $request, Movie $movie): JsonResponse
    {
        abort_unless($movie->is_published, 404);
        $this->cinema->started($request->user(), $movie);

        return $this->stateResponse($request->user(), $movie);
    }

    public function episode(Request $request, Movie $movie): JsonResponse
    {
        app(Plugins::class)->ensure('episode_marks');
        $data = $request->validate([
            'season' => ['required', 'integer', 'min:1', 'max:50'],
            'episode' => ['required', 'integer', 'min:1', 'max:500'],
        ]);

        return response()->json([
            'marks' => app(EpisodeMarks::class)->toggle(
                $request->user(),
                $movie,
                (int) $data['season'],
                (int) $data['episode'],
            ),
        ]);
    }

    public function progress(Request $request, Movie $movie): JsonResponse
    {
        abort_unless($movie->is_published || $request->user()->isStaff(), 404);
        $data = $request->validate([
            'season' => ['nullable', 'integer', 'min:1', 'max:50'],
            'episode' => ['required', 'integer', 'min:1', 'max:5000'],
            'position' => ['nullable', 'integer', 'min:0', 'max:86400'],
            'player_key' => ['nullable', 'string', 'max:60'],
        ]);
        $episode = (int) $data['episode'];
        if ($movie->episodes_count !== null && $episode > $movie->episodes_count) {
            throw ValidationException::withMessages(['episode' => 'Такої серії в каталозі немає.']);
        }
        $this->cinema->progress(
            $request->user(),
            $movie,
            isset($data['season']) ? (int) $data['season'] : null,
            $episode,
            isset($data['position']) ? (int) $data['position'] : null,
            $data['player_key'] ?? null,
        );
        // «Продовжити на іншому пристрої»: запам'ятовуємо, де й на чому зупинились.
        app(Handoff::class)->record(
            $request->user(),
            $movie,
            isset($data['season']) ? (int) $data['season'] : null,
            $episode,
            isset($data['position']) ? (int) $data['position'] : null,
            $request,
        );

        return $this->stateResponse($request->user(), $movie);
    }

    public function soundtrack(Request $request, Movie $movie): RedirectResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $data = $request->validate(['track_id' => ['required', 'integer', 'exists:tracks,id']]);
        $trackId = (int) $data['track_id'];
        if (! $movie->tracks()->whereKey($trackId)->exists()) {
            $movie->tracks()->attach($trackId, ['position' => $movie->tracks()->count()]);
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Трек додано до саундтреку.']);

        return back();
    }

    public function comments(Request $request, Movie $movie): JsonResponse
    {
        $viewer = $request->user();
        abort_unless($movie->is_published || $viewer->isStaff(), 404);

        $comments = $movie->comments()->with('user');
        CommentOrder::apply($comments, $request->query('sort'));
        $comments = $comments->limit(500)->get();
        $liked = $this->likedComments($viewer, $comments);

        return response()->json([
            'comments' => $comments->map(fn (Comment $c) => $this->presenter->comment($c, $viewer, $liked->has($c->id), $viewer->isStaff()))->values(),
        ]);
    }

    public function comment(Request $request, Movie $movie): JsonResponse
    {
        $user = $request->user();
        abort_unless($movie->is_published, 404);
        abort_unless($movie->comments_enabled, 403, 'Коментарі до цього фільму вимкнено.');

        $data = $request->validate([
            'body' => ['nullable', 'string', 'max:2000', 'required_without:sticker'],
            'parent_id' => ['nullable', 'integer'],
            'spoiler' => ['sometimes', 'boolean'],
            'sticker' => ['nullable', 'string', Rule::in(array_keys(Stickers::ITEMS))],
        ]);

        $filter = app(ContentFilter::class);
        $filter->ensureCanPost($user);
        $original = trim((string) ($data['body'] ?? ''));
        $body = (string) $filter->clean($original);
        $comment = DB::transaction(function () use ($movie, $user, $data, $body) {
            $comment = $movie->comments()->create([
                'user_id' => $user->id,
                'parent_id' => isset($data['parent_id']) ? $movie->comments()->whereKey($data['parent_id'])->value('id') : null,
                'body' => $body,
                'spoiler' => (bool) ($data['spoiler'] ?? false),
                'sticker' => $data['sticker'] ?? null,
            ]);
            $movie->increment('comments_count');

            return $comment;
        });
        app(ToxicComments::class)->check($comment, $original);

        return response()->json([
            'comment' => $this->presenter->comment($comment->load('user'), $user, false, $user->isStaff()),
            'comments_count' => $movie->fresh()->comments_count,
        ], 201);
    }

    /**
     * Фільми користувача зі статусом/оцінкою; `my_status` і `my_rating` — з pivot.
     *
     * @return Builder<Movie>
     */
    private function listQuery(User $user, string $status): Builder
    {
        return Movie::query()->published()
            ->join('movie_user', 'movie_user.movie_id', '=', 'movies.id')
            ->where('movie_user.user_id', $user->id)
            ->when($status === 'rated', fn (Builder $q) => $q->whereNotNull('movie_user.rating'))
            ->when(! in_array($status, ['all', 'rated'], true), fn (Builder $q) => $q->where('movie_user.status', $status))
            ->select('movies.*', 'movie_user.status as my_status', 'movie_user.rating as my_rating', 'movie_user.season as my_season', 'movie_user.episode as my_episode')
            ->orderByDesc('movie_user.updated_at')
            ->orderByDesc('movies.id');
    }

    /**
     * @return array<string, int>
     */
    private function myCounts(User $user): array
    {
        $rows = DB::table('movie_user')
            ->join('movies', 'movies.id', '=', 'movie_user.movie_id')
            ->where('movie_user.user_id', $user->id)
            ->where('movies.is_published', true)
            ->whereNull('movies.deleted_at')
            ->get(['movie_user.status', 'movie_user.rating']);

        $counts = ['all' => $rows->count(), 'rated' => $rows->whereNotNull('rating')->count()];
        foreach (array_keys(Movie::STATUSES) as $key) {
            $counts[$key] = $rows->where('status', $key)->count();
        }

        return $counts;
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function featured(): array
    {
        $movies = Movie::query()->published()->where('is_featured', true)->latest('updated_at')->limit(6)->get();
        if ($movies->isEmpty()) {
            $movies = Movie::query()->published()->whereNotNull('description')->orderByDesc('views_count')->limit(5)->get();
        }

        return array_values($movies->map(fn (Movie $m) => [
            ...$m->toCard(),
            'description' => $m->description,
            'duration' => $m->duration,
            'genres' => array_slice($m->genres ?? [], 0, 4),
            'countries' => array_slice(array_values(array_filter((array) ($m->countries ?? []), 'is_string')), 0, 2),
            'trailer_url' => $m->trailer_url,
        ])->all());
    }

    /**
     * @return list<array{name: string, count: int}>
     */
    private function genres(): array
    {
        return Cache::remember('cinema.genres', now()->addMinutes(10), function () {
            $genres = Movie::tally('genres', 30);

            return array_map(fn (string|int $name, int $count) => ['name' => (string) $name, 'count' => $count], array_keys($genres), $genres);
        });
    }

    /**
     * @return list<array{key: string, label: string}>
     */
    private function statusOptions(): array
    {
        return array_values(collect(Movie::STATUSES)->map(fn (string $label, string $key) => ['key' => $key, 'label' => $label])->all());
    }

    /**
     * @return array{users: list<array<string, mixed>>, total: int}
     */
    /**
     * @return list<array<string, mixed>>
     */
    private function friendsSeen(User $viewer, Movie $movie): array
    {
        $ids = $this->friendships->friendIds($viewer);
        if ($ids === []) {
            return [];
        }

        $rows = DB::table('movie_user')
            ->where('movie_id', $movie->id)
            ->whereIn('user_id', $ids)
            ->where('status', 'watched')
            ->orderByDesc('updated_at')
            ->limit(8)
            ->get(['user_id', 'rating']);
        $users = User::query()->whereIn('id', $rows->pluck('user_id'))->get()->keyBy('id');

        return array_values($rows->filter(fn ($row) => $users->has($row->user_id))->map(fn ($row) => [
            ...$users[$row->user_id]->toCard(),
            'movie_rating' => $row->rating !== null ? (int) $row->rating : null,
        ])->all());
    }

    /**
     * Друзі, з якими збігаються оцінки 8 і вище.
     *
     * @return list<array<string, mixed>>
     */
    private function similarTaste(User $viewer): array
    {
        $mine = DB::table('movie_user')->where('user_id', $viewer->id)->where('rating', '>=', 8)->pluck('movie_id');
        $friendIds = $this->friendships->friendIds($viewer);
        if ($mine->isEmpty() || $friendIds === []) {
            return [];
        }

        $rows = DB::table('movie_user')
            ->select('user_id', DB::raw('count(*) as shared'))
            ->whereIn('user_id', $friendIds)
            ->where('rating', '>=', 8)
            ->whereIn('movie_id', $mine)
            ->groupBy('user_id')
            ->orderByDesc('shared')
            ->limit(6)
            ->get();
        $users = User::query()->whereIn('id', $rows->pluck('user_id'))->get()->keyBy('id');

        return array_values($rows->filter(fn ($row) => $users->has($row->user_id))->map(fn ($row) => [
            ...$users[$row->user_id]->toCard(),
            'shared' => (int) $row->shared,
        ])->all());
    }

    /**
     * @return array{users: list<array<string, mixed>>, total: int}
     */
    private function friendsWatching(User $viewer, Movie $movie): array
    {
        $ids = $this->friendships->friendIds($viewer);
        if ($ids === []) {
            return ['users' => [], 'total' => 0];
        }

        $query = DB::table('movie_user')->where('movie_id', $movie->id)->whereIn('user_id', $ids)->whereNotNull('status');
        $rows = (clone $query)->orderByDesc('updated_at')->limit(8)->get(['user_id', 'status', 'rating']);
        $users = User::query()->whereIn('id', $rows->pluck('user_id'))->get()->keyBy('id');

        return [
            'users' => array_values($rows->filter(fn ($r) => $users->has($r->user_id))->map(fn ($r) => [
                ...$users[$r->user_id]->toCard(),
                'movie_status' => $r->status,
                'movie_rating' => $r->rating !== null ? (int) $r->rating : null,
            ])->all()),
            'total' => $query->count(),
        ];
    }

    /**
     * @param  Collection<int, Movie>  $movies
     * @return list<array<string, mixed>>
     */
    private function cards(Collection $movies): array
    {
        return $this->withProgress(array_values($movies->map(fn (Movie $m) => $m->toCard())->all()));
    }

    /**
     * Бейдж «% переглянуто» на постері: переглянуто → 100; інакше відмічені серії / усі серії
     * (або поточна серія); у списку без прогресу → 0; не в списках → null.
     *
     * @param  list<array<string, mixed>>  $cards
     * @return list<array<string, mixed>>
     */
    private function withProgress(array $cards): array
    {
        $user = request()->user();
        $ids = array_column($cards, 'id');
        if ($user === null || $ids === []) {
            return $cards;
        }
        $rows = DB::table('movie_user')->where('user_id', $user->id)->whereIn('movie_id', $ids)->get(['movie_id', 'status', 'episode'])->keyBy('movie_id');
        $marks = DB::table('movie_episode_marks')->where('user_id', $user->id)->whereIn('movie_id', $ids)
            ->selectRaw('movie_id, count(*) as total')->groupBy('movie_id')->pluck('total', 'movie_id');

        return array_map(function (array $card) use ($rows, $marks) {
            $row = $rows->get($card['id']);
            $total = (int) ($card['episodes_count'] ?? 0);
            $done = (int) ($marks[$card['id']] ?? 0) ?: (int) ($row->episode ?? 0);
            $card['progress_pct'] = match (true) {
                $row?->status === 'watched' => 100,
                $total > 0 && $done > 0 => min(100, (int) round($done / $total * 100)),
                $row !== null || $done > 0 => 0,
                default => null,
            };

            return $card;
        }, $cards);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function watching(User $user): array
    {
        return $this->withProgress(array_values($this->listQuery($user, 'watching')->limit(12)->get()->map(function (Movie $movie) {
            $episode = $movie->getAttribute('my_episode');
            $season = $movie->getAttribute('my_season');

            return [
                ...$movie->toCard(),
                'progress' => $episode !== null ? [
                    'season' => $season !== null ? (int) $season : null,
                    'episode' => (int) $episode,
                ] : null,
            ];
        })->all()));
    }

    /**
     * @param  Collection<int, Comment>  $comments
     * @return \Illuminate\Support\Collection<int, int>
     */
    private function likedComments(User $viewer, Collection $comments): \Illuminate\Support\Collection
    {
        return Like::query()
            ->where('user_id', $viewer->id)
            ->where('likeable_type', (new Comment)->getMorphClass())
            ->whereIn('likeable_id', $comments->modelKeys())
            ->pluck('likeable_id')
            ->flip();
    }

    /**
     * Порожня сторінка з iframe: WebView застосунку відкриває її з gamecon.online,
     * тож Kodik бачить дозволений домен, а не порожній referrer.
     */
    public function embed(Request $request, FlixcdnPlayer $flixcdn): \Symfony\Component\HttpFoundation\Response
    {
        $url = (string) $request->query('src', '');
        abort_unless($this->embeddable($url, $flixcdn), 404);

        $src = e($url);
        $html = <<<HTML
        <!DOCTYPE html>
        <html><head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <meta name="referrer" content="origin">
        <style>html,body,iframe{margin:0;width:100%;height:100%;border:0;background:#000}</style>
        </head>
        <body><iframe src="{$src}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="origin"></iframe>
        <script>
        // Міст для спільного перегляду в застосунку: події плеєра — у Flutter, команди — у плеєр.
        window.addEventListener('message', function (e) {
            if (window.GcBridge && e.source === document.querySelector('iframe').contentWindow) {
                try { GcBridge.postMessage(JSON.stringify(e.data)); } catch (_) {}
            }
        });
        window.gcSend = function (msg) { document.querySelector('iframe').contentWindow.postMessage(msg, '*'); };
        </script></body>
        </html>
        HTML;

        return response($html, 200, ['Content-Type' => 'text/html; charset=UTF-8']);
    }

    private function embeddable(string $url, FlixcdnPlayer $flixcdn): bool
    {
        $parts = parse_url($url);
        if (! is_array($parts) || ($parts['scheme'] ?? '') !== 'https' || ! isset($parts['host'])) {
            return false;
        }

        $host = strtolower((string) $parts['host']);
        // Посилання плеєра з каталогу — і з параметрами серії/озвучки (Videoseed video=s1v3, default_audio_id).
        if (MovieSource::query()->where('link', $url)->orWhere('link', 'like', 'https://'.$host.'/%')->exists()) {
            return true;
        }

        foreach (['kodik.info', 'kodik.cc', 'kodik.biz', 'kodikplayer.com', 'youtube.com', 'youtube-nocookie.com', 'youtu.be'] as $suffix) {
            if ($host === $suffix || str_ends_with($host, '.'.$suffix)) {
                return true;
            }
        }

        $templateHost = parse_url((string) $flixcdn->template(), PHP_URL_HOST);

        return is_string($templateHost) && strcasecmp($templateHost, $host) === 0;
    }

    private function stateResponse(User $user, Movie $movie): JsonResponse
    {
        $movie->refresh();

        return response()->json([
            'state' => $this->cinema->stateFor($movie, $user),
            'user_rating' => $movie->userRating(),
            'ratings_count' => $movie->ratings_count,
            'watchers_count' => $movie->watchers_count,
        ]);
    }
}
