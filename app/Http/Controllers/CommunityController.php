<?php

namespace App\Http\Controllers;

use App\Models\Community;
use App\Models\CommunityLog;
use App\Models\CommunityMember;
use App\Models\Photo;
use App\Models\Post;
use App\Models\User;
use App\Services\Analytics\PageAnalytics;
use App\Services\Billing\CommunityPromotion;
use App\Services\Communities\CommunityExplore;
use App\Services\Communities\CommunityFiles;
use App\Services\Communities\CommunityGuests;
use App\Services\Communities\CommunityPermissions;
use App\Services\Communities\CommunityTemplates;
use App\Services\Communities\EventTickets;
use App\Services\Communities\InviteSeasons;
use App\Services\CommunityService;
use App\Services\CommunityWall;
use App\Services\Donations\MonobankJar;
use App\Services\FriendshipService;
use App\Services\ImageStorage;
use App\Services\Leadership\Leadership;
use App\Services\PhotoService;
use App\Services\PostPresenter;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CommunityController extends Controller
{
    public const PER_PAGE = 24;

    public function __construct(
        private readonly CommunityService $communities,
        private readonly FriendshipService $friendships,
        private readonly PostPresenter $presenter,
        private readonly ImageStorage $images,
        private readonly CommunityWall $wall,
    ) {}

    /**
     * Мої спільноти, ті, якими керую, і каталог «Огляд». Каталог відкритий і гостям (без входу) —
     * з добірками й сортуванням; спільноти, приховані власником, у ньому не показуються.
     */
    /** Учасники спільнот, що були в мережі останні 5 хвилин; «невидимки» не рахуються. */
    private function onlineMembers(): \Illuminate\Database\Query\Builder
    {
        return DB::table('community_members')
            ->join('users', 'users.id', '=', 'community_members.user_id')
            ->where('community_members.status', CommunityMember::STATUS_ACTIVE)
            ->where('users.last_seen_at', '>', now()->subMinutes(5))
            ->where(fn ($q) => $q->whereNull('users.preferences->presence')->orWhere('users.preferences->presence', '!=', 'invisible'));
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, int>
     */
    private function onlineCounts(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        return $this->onlineMembers()->whereIn('community_members.community_id', $ids)
            ->groupBy('community_members.community_id')
            ->selectRaw('community_members.community_id as id, count(*) as n')
            ->pluck('n', 'id')->map(fn ($n) => (int) $n)->all();
    }

    public function index(Request $request, CommunityExplore $explore): Response
    {
        $user = $request->user();
        $exploreOn = app(Plugins::class)->on('community_explore');
        $joined = $user ? $this->communities->joinedIds($user) : [];
        $managed = $user ? $this->communities->managedIds($user) : [];
        $tab = $user && in_array($request->query('tab'), ['mine', 'managed', 'discover'], true)
            ? $request->query('tab')
            : ($joined === [] ? 'discover' : 'mine');
        $term = trim((string) $request->query('q', ''));
        $rawCategory = $request->query('category');
        $category = is_string($rawCategory) && array_key_exists($rawCategory, Community::CATEGORIES) ? $rawCategory : null;
        $rawSort = $request->query('sort');
        $sort = $exploreOn && is_string($rawSort) && in_array($rawSort, CommunityExplore::SORTS, true) ? $rawSort : 'popular';

        $query = Community::query()
            ->when($tab === 'mine', fn (Builder $q) => $q->whereIn('id', $joined))
            ->when($tab === 'managed', fn (Builder $q) => $q->whereIn('id', $managed))
            ->when($tab === 'discover', fn (Builder $q) => $q->where('is_listed', true))
            ->when($term !== '', fn (Builder $q) => $q->search($term))
            ->when($category, $this->restrictCategory(...));
        $query = $explore->sort($exploreOn ? $explore->withStats($query) : $query, $tab === 'discover' ? $sort : 'popular');

        $statuses = $user ? CommunityMember::query()->where('user_id', $user->id)->pluck('status', 'community_id') : collect();
        $card = fn (Community $c) => [
            ...$c->toCard(),
            ...($exploreOn ? $explore->stats($c) : []),
            'membership' => $statuses[$c->id] ?? null,
            'managed' => in_array($c->id, $managed),
        ];
        $page = $query->paginate(self::PER_PAGE)->withQueryString();
        // «Зараз онлайн» на картці, як у каталозі серверів Discord: один груповий запит на сторінку.
        $online = $this->onlineCounts(array_values($page->getCollection()->map(fn (Community $c) => $c->id)->all()));
        $page->setCollection($page->getCollection()->map(fn (Community $c) => [...$card($c), 'online_count' => $online[$c->id] ?? 0]));
        $showSections = $exploreOn && $tab === 'discover' && $term === '' && $category === null && $sort === 'popular';

        return Inertia::render('communities/index', [
            'tab' => $tab,
            'filters' => ['q' => $term, 'category' => $category, 'sort' => $sort],
            'categories' => Community::CATEGORIES,
            'counts' => ['mine' => count($joined), 'managed' => count($managed)],
            'stats' => [
                'communities' => Community::query()->where('is_listed', true)->count(),
                'members' => (int) Community::query()->where('is_listed', true)->sum('members_count'),
                'online' => $this->onlineMembers()->distinct()->count('community_members.user_id'),
            ],
            'sections' => $showSections ? array_map(fn (array $section) => [
                ...$section,
                'items' => array_map($card, $section['items']),
            ], $explore->sections()) : [],
            'communities' => Inertia::scroll(fn () => $page),
            // Оплачене просування: угорі «Огляду» з позначкою.
            'promoted' => $tab === 'discover' && $term === '' && app(Plugins::class)->on('community_promotion')
                ? Community::query()->where('is_listed', true)->where('promoted_until', '>', now())->inRandomOrder()->limit(4)->get()->map($card)->values()->all()
                : [],
        ])->withViewData($user ? [] : ['seoText' => [
            'h1' => 'Спільноти',
            'lead' => 'Спільноти GameCon за інтересами: новини, обговорення, голосові канали й події.',
            'sections' => [[
                'title' => 'Відкриті спільноти',
                // Гість може зайти лише в ті, що мають сторінку для гостей.
                'links' => Community::query()->where('guest_view', true)->where('is_listed', true)->where('privacy', Community::PRIVACY_OPEN)->orderByDesc('members_count')->limit(60)->get()
                    ->map(fn (Community $c) => ['title' => $c->name, 'href' => '/c/'.$c->slug.'/guest', 'text' => 'учасників: '.$c->members_count])->values()->all(),
            ]],
        ]]);
    }

    /** Шаблони для форми нової спільноти (сайт і застосунок). */
    public function templates(CommunityTemplates $templates): JsonResponse
    {
        return response()->json(['templates' => $templates->list()]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:3', 'max:100'],
            'type' => ['required', Rule::in(Community::TYPES)],
            'category' => ['required', Rule::in(array_keys(Community::CATEGORIES))],
            'privacy' => ['required', Rule::in(Community::PRIVACIES)],
            'template' => ['nullable', 'string', 'max:40'],
        ]);
        $template = $data['template'] ?? null;
        unset($data['template']);

        $community = $this->communities->create($request->user(), [
            ...$data,
            'name' => trim($data['name']),
            'privacy' => $data['type'] === Community::TYPE_PUBLIC ? Community::PRIVACY_OPEN : $data['privacy'],
            'wall' => $data['type'] === Community::TYPE_PUBLIC ? Community::WALL_CLOSED : Community::WALL_OPEN,
        ]);

        app(CommunityTemplates::class)->apply($community, $template, $request->user());

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Спільноту створено! Додайте аватар і опис.']);

        return to_route('communities.show', $community);
    }

    public function show(Request $request, Community $community, ModuleManager $modules, PhotoService $photoService): Response
    {
        $viewer = $request->user();
        $membership = $community->membershipFor($viewer);
        $canView = $this->communities->canView($community, $viewer, $membership);
        $friendIds = $this->friendships->friendIds($viewer);
        $tags = $community->post_tags ?? [];
        $rawTag = $request->query('tag');
        $tag = is_string($rawTag) && in_array($rawTag, $tags, true) ? $rawTag : null;
        $moderates = (bool) $membership?->isManager() || $viewer->isStaff();
        // Аналітика сторінки (№288): керівники й команда сайту свої заходи не накручують.
        if (! $moderates) {
            app(PageAnalytics::class)->record($request, 'community', $community->id);
        }

        $posts = $community->posts()
            ->visibleTo($viewer, $friendIds)
            ->when($tag !== null, fn (Builder $q) => $q->where('tag', $tag))
            ->orderByDesc('is_pinned')
            ->orderByDesc('id')
            ->cursorPaginate(FeedController::PER_PAGE);
        $items = $canView ? $this->presenter->many(new Collection($posts->items()), $viewer) : [];

        $friendsInside = $community->activeMembers()->whereIn('user_id', $friendIds);

        $memberIds = fn () => $community->activeMembers()->select('user_id');
        $friendsFirst = $friendIds === []
            ? new Collection
            : User::query()
                ->whereIn('id', $memberIds())
                ->whereIn('id', $friendIds)
                ->orderByDesc('last_seen_at')
                ->limit(6)
                ->get();
        $remaining = 6 - $friendsFirst->count();
        $others = $remaining > 0
            ? User::query()
                ->whereIn('id', $memberIds())
                ->when($friendIds !== [], fn (Builder $q) => $q->whereNotIn('id', $friendIds))
                ->orderByDesc('last_seen_at')
                ->limit($remaining)
                ->get()
            : new Collection;
        $preview = $friendsFirst->concat($others);

        $managers = $community->activeMembers()
            ->with('user')
            ->whereIn('role', [CommunityMember::ROLE_OWNER, CommunityMember::ROLE_ADMIN])
            ->orderByRaw("case when role = 'owner' then 0 else 1 end")
            ->limit(5)
            ->get();

        $photos = null;
        if ($canView && $modules->enabled('photos')) {
            $albumIds = $photoService->visibleAlbums($community, $viewer)->select('id');
            $photos = [
                'count' => Photo::query()->whereIn('album_id', $albumIds)->count(),
                'items' => Photo::query()->whereIn('album_id', $albumIds)->latest('id')->limit(6)->get()
                    ->map(fn (Photo $p) => ['id' => $p->id, 'url' => $p->url, 'href' => '/albums/'.$p->album_id.'?photo='.$p->id, 'alt' => $p->alt, 'is_sensitive' => $p->is_sensitive, ...$p->tintData()])
                    ->all(),
                'can_create' => $photoService->canCreateAlbum($community, $viewer),
            ];
        }

        $pending = fn () => $community->posts()->where('is_pending', true)->where('is_draft', false);
        $queue = $moderates && $canView
            ? $this->presenter->many($pending()->oldest('id')->limit(20)->get(), $viewer)
            : [];

        return Inertia::render('communities/show', [
            'community' => $this->details($community),
            // Банку видно лише тим, хто бачить вміст спільноти.
            'donation' => $canView ? Inertia::defer(fn () => app(MonobankJar::class)->card($community->donation_jar, $community->donation_note)) : null,
            'tags' => $tags,
            'tag' => $tag,
            'queue' => $queue,
            'my_pending' => $pending()->where('author_id', $viewer->id)->count(),
            'rules' => [
                'rules' => $community->rules !== null && trim($community->rules) !== '',
                'handbook' => $community->handbook !== null && trim($community->handbook) !== '',
                'premoderation' => $community->premoderation,
                'slow_mode' => $community->slow_mode,
            ],
            'membership' => $membership ? ['status' => $membership->status, 'role' => $membership->role] : null,
            'leadership' => app(Leadership::class)->state($community, $viewer),
            'welcome_card' => $this->welcomeCard($community, $membership),
            'promotion' => app(Plugins::class)->on('community_promotion') && ((bool) $membership?->isAdmin() || $viewer->isStaff())
                ? ['until' => $community->promoted_until?->isFuture() ? $community->promoted_until->toIso8601String() : null, 'price' => intdiv(app(CommunityPromotion::class)->price(), 100).' ₴', 'days' => CommunityPromotion::DAYS, 'listed' => $community->is_listed]
                : null,
            'can' => [
                'view' => $canView,
                'post' => $this->communities->canPost($community, $membership),
                'post_as_community' => (bool) $membership?->isManager(),
                'manage' => (bool) $membership?->isAdmin() || $viewer->isStaff(),
                'moderate' => $moderates,
                'files' => app(CommunityFiles::class)->sees($community, $viewer),
            ],
            'stats' => [
                'members' => $community->members_count,
                'posts' => $community->posts()->where('is_draft', false)->where('is_pending', false)->count(),
                'friends' => (clone $friendsInside)->count(),
                'online' => $this->onlineCounts([$community->id])[$community->id] ?? 0,
                'requests' => app(CommunityPermissions::class)->has($community, $viewer, CommunityPermissions::REVIEW_REQUESTS, $membership) ? $community->memberships()->where('status', CommunityMember::STATUS_PENDING)->count() : 0,
            ],
            'members' => $canView ? $preview->map->toCard()->all() : [],
            'managers' => $managers->map(fn (CommunityMember $m) => [...$m->user->toCard(), 'role' => $m->role])->all(),
            'photos' => $photos,
            'posts' => Inertia::scroll(fn () => $posts->setCollection(collect($items))),
        ]);
    }

    public function edit(Request $request, Community $community): Response
    {
        $this->authorizeAdmin($request, $community);

        return Inertia::render('communities/settings', [
            'community' => $this->details($community),
            'categories' => Community::CATEGORIES,
            'isOwner' => $community->owner_id === $request->user()->id || $request->user()->isStaff(),
            'widget' => $community->isClosed() ? null : url('/widget/'.$community->slug.'/card.js'),
            'extras' => [
                'rules' => $community->rules ?? '',
                'rules_accept' => $community->rules_accept,
                'handbook' => $community->handbook ?? '',
                'welcome' => $community->welcome ?? '',
                'banned_words' => implode("\n", $community->banned_words ?? []),
                'post_tags' => implode("\n", $community->post_tags ?? []),
                'slow_mode' => $community->slow_mode,
                'premoderation' => $community->premoderation,
                'weekly_digest' => $community->weekly_digest,
                'join_questions' => implode("\n", $community->join_questions ?? []),
                'wiki_open' => $community->wiki_open,
            ],
            'slowModes' => CommunityWall::SLOW_MODES,
            'stats' => Inertia::defer(fn () => $this->wall->stats($community)),
            'jar' => ['url' => $community->donation_jar, 'note' => $community->donation_note],
            'access' => app(Plugins::class)->on('community_access') ? [
                'is_listed' => $community->is_listed,
                'guest_view' => $community->guest_view,
                'guest_chat_channel_id' => $community->guest_chat_channel_id,
                'has_password' => $community->join_password !== null,
                'guest_chat_on' => app(Plugins::class)->on('community_guest_chat'),
                'guest_url' => url("/c/{$community->slug}/guest"),
                'channels' => array_values($community->channels()->where('type', 'text')->where('is_private', false)->orderBy('position')->get(['id', 'name'])->map(fn ($c) => ['id' => $c->id, 'name' => $c->name])->all()),
            ] : null,
        ]);
    }

    /**
     * Доступ: показ у каталозі, пароль для вступу, перегляд гостями й гостьовий чат.
     * Порожній пароль лишає поточний; «прибрати пароль» — clear_password.
     */
    public function updateAccess(Request $request, Community $community, CommunityGuests $guests): RedirectResponse
    {
        $this->authorizeAdmin($request, $community);
        app(Plugins::class)->ensure('community_access');
        $data = $request->validate([
            'is_listed' => ['required', 'boolean'],
            'guest_view' => ['required', 'boolean'],
            'guest_chat_channel_id' => ['nullable', 'integer'],
            'password' => ['nullable', 'string', 'min:4', 'max:64'],
            'clear_password' => ['boolean'],
        ]);
        $chatId = $data['guest_view'] ? ($data['guest_chat_channel_id'] ?? null) : null;
        if ($chatId !== null) {
            $channel = $community->channels()->whereKey($chatId)->first();
            if ($channel === null || ! $guests->isChatCapable($channel)) {
                throw ValidationException::withMessages(['guest_chat_channel_id' => 'Для гостьового чату підходить лише відкритий текстовий канал.']);
            }
        }
        if ($data['guest_view'] && $community->isClosed()) {
            throw ValidationException::withMessages(['guest_view' => 'Закриту спільноту гості не бачать. Спершу зробіть її відкритою.']);
        }

        $community->fill([
            'is_listed' => $data['is_listed'],
            'guest_view' => $data['guest_view'],
            'guest_chat_channel_id' => $chatId,
        ]);
        if ($request->boolean('clear_password')) {
            $community->join_password = null;
        } elseif (filled($data['password'] ?? null)) {
            $community->join_password = $data['password'];
        }
        $community->save();
        CommunityLog::record($community, $request->user(), 'settings.access');
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Доступ збережено.']);

        return back();
    }

    /** Банка Monobank для донатів спільноті (картка «Підтримати» на сторінці; лише сайт). */
    public function updateJar(Request $request, Community $community, MonobankJar $jars): RedirectResponse
    {
        $this->authorizeAdmin($request, $community);
        $data = $request->validate([
            'url' => ['nullable', 'string', 'max:200'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);
        $id = MonobankJar::clientId($data['url'] ?? null);
        abort_if(filled($data['url'] ?? null) && $id === null, 422, 'Вставте посилання на банку Monobank: https://send.monobank.ua/jar/…');

        $jars->forget($community->donation_jar);
        $community->forceFill([
            'donation_jar' => $id !== null ? MonobankJar::url($id) : null,
            'donation_note' => filled($data['note'] ?? null) ? trim((string) $data['note']) : null,
        ])->save();

        Inertia::flash('toast', ['type' => 'success', 'message' => $community->donation_jar ? 'Банку збережено — картка «Підтримати» з’явилася на сторінці спільноти.' : 'Банку прибрано.']);

        return back();
    }

    public function updateRules(Request $request, Community $community): RedirectResponse
    {
        $this->authorizeAdmin($request, $community);

        $data = $request->validate([
            'rules' => ['nullable', 'string', 'max:10000'],
            'handbook' => ['nullable', 'string', 'max:50000'],
            'welcome' => ['nullable', 'string', 'max:1000'],
            'banned_words' => ['nullable', 'string', 'max:5000'],
            'post_tags' => ['nullable', 'string', 'max:1000'],
            'slow_mode' => ['required', 'integer', Rule::in(CommunityWall::SLOW_MODES)],
            'premoderation' => ['required', 'boolean'],
            'weekly_digest' => ['sometimes', 'boolean'],
            'join_questions' => ['nullable', 'string', 'max:1500'],
            'wiki_open' => ['sometimes', 'boolean'],
            'rules_accept' => ['sometimes', 'boolean'],
        ]);

        $trimmed = fn (?string $text) => ($text = trim((string) $text)) === '' ? null : $text;
        $words = CommunityWall::lines($data['banned_words'] ?? null, CommunityWall::MAX_WORDS, 40);
        $tags = CommunityWall::lines($data['post_tags'] ?? null, CommunityWall::MAX_TAGS, 24);
        $questions = CommunityWall::lines($data['join_questions'] ?? null, CommunityService::MAX_QUESTIONS, 200);

        $community->update([
            'rules' => $trimmed($data['rules'] ?? null),
            'handbook' => $trimmed($data['handbook'] ?? null),
            'welcome' => $trimmed($data['welcome'] ?? null),
            'banned_words' => $words === [] ? null : $words,
            'post_tags' => $tags === [] ? null : $tags,
            'slow_mode' => (int) $data['slow_mode'],
            'premoderation' => (bool) $data['premoderation'],
            'weekly_digest' => (bool) ($data['weekly_digest'] ?? $community->weekly_digest),
            'join_questions' => $questions === [] ? null : $questions,
            'wiki_open' => (bool) ($data['wiki_open'] ?? $community->wiki_open),
            'rules_accept' => (bool) ($data['rules_accept'] ?? $community->rules_accept),
        ]);

        if (! $community->premoderation) {
            $waiting = $community->posts()->where('is_pending', true)->get();
            foreach ($waiting as $post) {
                $this->wall->approve($post);
            }
        }

        CommunityLog::record($community, $request->user(), 'settings.rules');
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Правила збережено.']);

        return to_route('communities.edit', $community);
    }

    /**
     * Сторінка правил або довідника спільноти.
     */
    public function page(Request $request, Community $community, string $page): Response
    {
        abort_unless($this->communities->canView($community, $request->user()), 403);
        $text = $page === 'handbook' ? $community->handbook : $community->rules;
        abort_if($text === null || trim($text) === '', 404);

        return Inertia::render('communities/page', [
            'community' => $community->toCard(),
            'page' => $page,
            'text' => $text,
            'other' => $page === 'handbook'
                ? ($community->rules !== null && trim($community->rules) !== '')
                : ($community->handbook !== null && trim($community->handbook) !== ''),
        ]);
    }

    public function approvePost(Request $request, Community $community, Post $post): RedirectResponse
    {
        $this->authorizeModerator($request, $community, $post);
        $this->wall->approve($post);
        CommunityLog::record($community, $request->user(), 'post.approve', $post->author, mb_substr((string) $post->body, 0, 120));
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис опубліковано.']);

        return back();
    }

    public function rejectPost(Request $request, Community $community, Post $post): RedirectResponse
    {
        $this->authorizeModerator($request, $community, $post);
        $this->wall->reject($post);
        CommunityLog::record($community, $request->user(), 'post.reject', $post->author, mb_substr((string) $post->body, 0, 120));
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Запис відхилено.']);

        return back();
    }

    public function update(Request $request, Community $community): RedirectResponse
    {
        $this->authorizeAdmin($request, $community);

        $data = $request->validate([
            'name' => ['required', 'string', 'min:3', 'max:100'],
            'slug' => [
                'required', 'string', 'min:3', 'max:32', 'regex:/^[a-z][a-z0-9_]*[a-z0-9]$/',
                Rule::notIn(CommunityService::RESERVED_SLUGS),
                Rule::unique('communities', 'slug')->whereNull('deleted_at')->ignore($community->id),
            ],
            'type' => ['required', Rule::in(Community::TYPES)],
            'privacy' => ['required', Rule::in(Community::PRIVACIES)],
            'wall' => ['required', Rule::in(Community::WALLS)],
            'category' => ['required', Rule::in(array_keys(Community::CATEGORIES))],
            'status' => ['nullable', 'string', 'max:140'],
            'description' => ['nullable', 'string', 'max:4000'],
            'website' => ['nullable', 'url:http,https', 'max:255'],
            'city' => ['nullable', 'string', 'max:80'],
        ], [
            'slug.regex' => 'Адреса може містити латинські літери, цифри та «_», починатися з літери.',
            'slug.unique' => 'Ця адреса вже зайнята.',
            'slug.not_in' => 'Ця адреса зарезервована.',
        ]);

        if ($data['type'] === Community::TYPE_PUBLIC) {
            $data['privacy'] = Community::PRIVACY_OPEN;
        }

        $openedUp = $community->isClosed() && $data['privacy'] === Community::PRIVACY_OPEN;
        $community->update($data);

        if ($openedUp) {
            $community->memberships()->where('status', CommunityMember::STATUS_PENDING)->update(['status' => CommunityMember::STATUS_ACTIVE]);
            $this->communities->recount($community);
        }

        CommunityLog::record($community, $request->user(), 'settings.update');
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Налаштування збережено.']);

        return to_route('communities.edit', $community);
    }

    public function updateImage(Request $request, Community $community, string $field): RedirectResponse
    {
        $this->authorizeAdmin($request, $community);
        abort_unless(in_array($field, ['avatar', 'cover'], true), 404);

        $request->validate([$field => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:15360']]);

        $stored = $this->images->store(
            $request->file($field),
            $field === 'avatar' ? 'communities/avatars' : 'communities/covers',
            cover: $field === 'avatar' ? [512, 512] : [1920, 560],
        );
        $column = "{$field}_path";
        $this->images->delete($community->{$column});
        $community->update([$column => $stored['path']]);

        CommunityLog::record($community, $request->user(), 'settings.image');
        Inertia::flash('toast', ['type' => 'success', 'message' => $field === 'avatar' ? 'Аватар оновлено.' : 'Обкладинку оновлено.']);

        return back();
    }

    public function destroy(Request $request, Community $community): RedirectResponse
    {
        $user = $request->user();
        abort_unless($community->owner_id === $user->id || $user->isStaff(), 403);

        $request->validate(['confirm' => ['required', 'string']]);

        if ($request->input('confirm') !== $community->slug) {
            throw ValidationException::withMessages(['confirm' => 'Введіть адресу спільноти, щоб підтвердити видалення.']);
        }

        $name = $community->name;
        $id = $community->id;
        $slug = $community->slug;
        $staff = $community->owner_id !== $user->id;
        app(EventTickets::class)->refundCommunity($community);
        $community->delete();
        Log::info('community: deleted', ['community' => $id, 'slug' => $slug, 'by' => $user->id, 'staff' => $staff]);

        Inertia::flash('toast', ['type' => 'success', 'message' => "Спільноту «{$name}» видалено."]);

        return to_route('communities.index');
    }

    public function join(Request $request, Community $community): RedirectResponse
    {
        $data = $request->validate(['password' => ['nullable', 'string', 'max:64'], 'answers' => ['nullable', 'array', 'max:5'], 'answers.*' => ['nullable', 'string', 'max:1000']]);
        $status = $this->communities->join($community, $request->user(), password: $data['password'] ?? null, answers: $data['answers'] ?? []);

        Inertia::flash('toast', ['type' => 'success', 'message' => $status === CommunityMember::STATUS_PENDING
            ? 'Заявку надіслано. Чекайте на схвалення адміністратора.'
            : ($community->isPublic() ? 'Ви підписалися на сторінку.' : 'Ласкаво просимо до спільноти!')]);

        return back();
    }

    /** «Погоджуюся з правилами» перед вступом. */
    public function acceptRules(Request $request, Community $community): RedirectResponse|JsonResponse
    {
        $this->communities->acceptRules($community, $request->user());

        return $request->wantsJson() ? response()->json(['ok' => true]) : back();
    }

    /** Журнал дій керівників: хто кого прийняв, видалив, що змінив. Бачать адміністратори й редактори. */
    public function log(Request $request, Community $community): Response|JsonResponse|StreamedResponse
    {
        $member = $community->membershipFor($request->user());
        abort_unless(($member && $member->isActive() && in_array($member->role, [CommunityMember::ROLE_OWNER, CommunityMember::ROLE_ADMIN, CommunityMember::ROLE_EDITOR], true)) || $request->user()->isStaff(), 403);
        $group = $request->query('group');
        $group = is_string($group) && isset(CommunityLog::GROUPS[$group]) ? $group : null;
        $query = CommunityLog::query()->where('community_id', $community->id)->with(['actor', 'target']);
        if ($group !== null) {
            $query->where(function ($q) use ($group) {
                foreach (CommunityLog::GROUPS[$group]['prefixes'] as $prefix) {
                    $q->orWhere('action', 'like', $prefix.'%');
                }
            });
        }
        $logs = $query->latest('id')->limit($request->query('format') === 'csv' ? 5000 : 200)->get();
        if ($request->query('format') === 'csv') {
            return response()->streamDownload(function () use ($logs) {
                $out = fopen('php://output', 'w');
                if ($out === false) {
                    return;
                }
                fputcsv($out, ['Коли', 'Хто', 'Дія', 'Кого', 'Деталі']);
                foreach ($logs as $log) {
                    fputcsv($out, [(string) $log->created_at?->toDateTimeString(), $log->actor->name ?? 'Система', CommunityLog::LABELS[$log->action] ?? $log->action, $log->target->name ?? '', $log->note ?? '']);
                }
                fclose($out);
            }, 'community-'.$community->slug.'-log.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
        }
        $entries = $logs->map(fn (CommunityLog $log) => [
            'id' => $log->id,
            'action' => $log->action,
            'label' => CommunityLog::LABELS[$log->action] ?? $log->action,
            'actor' => $log->actor?->toCard(),
            'target' => $log->target?->toCard(),
            'note' => $log->note,
            'at' => $log->created_at?->toIso8601String(),
        ])->all();
        $data = [
            'community' => $community->toCard(),
            'entries' => $entries,
            'group' => $group,
            'groups' => array_map(fn (array $g) => $g['label'], CommunityLog::GROUPS),
        ];

        return $request->wantsJson() ? response()->json($data) : Inertia::render('communities/log', $data);
    }

    public function leave(Request $request, Community $community): RedirectResponse
    {
        $this->communities->leave($community, $request->user());

        return back();
    }

    /**
     * @param  Builder<Community>  $query
     * @return Builder<Community>
     */
    private function restrictCategory(Builder $query, string $category): Builder
    {
        return $query->where('category', $category);
    }

    /**
     * @return array<string, mixed>
     */
    private function details(Community $community): array
    {
        return [
            ...$community->toCard(),
            'description' => $community->description,
            'invite_badge' => app(Plugins::class)->on('community_invite_seasons') ? app(InviteSeasons::class)->badge($community) : null,
            'website' => $community->website,
            'city' => $community->city,
            'wall' => $community->wall,
            'created_at' => $community->created_at->toIso8601String(),
        ];
    }

    private function authorizeModerator(Request $request, Community $community, Post $post): void
    {
        $user = $request->user();
        abort_unless($post->wall_type === $community->getMorphClass() && $post->wall_id === $community->id && $post->is_pending, 404);
        abort_unless($community->membershipFor($user)?->isManager() || $user->isStaff(), 403);
    }

    private function authorizeAdmin(Request $request, Community $community): void
    {
        $user = $request->user();
        abort_unless($community->membershipFor($user)?->isAdmin() || $user->isStaff(), 403);
    }

    /**
     * Картка привітання: новачку (тиждень після вступу, поки не закрив) — текст привітання й правила;
     * адміну — скільки людей прийшло за тиждень і перші з них, щоб привітати.
     *
     * @return array<string, mixed>|null
     */
    private function welcomeCard(Community $community, ?CommunityMember $membership): ?array
    {
        if (! app(Plugins::class)->on('community_welcome_card') || $membership === null || $membership->status !== CommunityMember::STATUS_ACTIVE) {
            return null;
        }
        if ($membership->isAdmin()) {
            $fresh = $community->activeMembers()->where('community_members.created_at', '>=', now()->subWeek())->where('user_id', '!=', $membership->user_id)->latest('community_members.created_at')->with('user')->limit(6)->get();
            $count = $community->activeMembers()->where('community_members.created_at', '>=', now()->subWeek())->where('user_id', '!=', $membership->user_id)->count();

            return $count > 0 ? ['kind' => 'admin', 'count' => $count, 'people' => $fresh->map(fn (CommunityMember $m) => $m->user?->toCard())->filter()->values()->all()] : null;
        }
        $text = trim((string) $community->welcome);
        if ($membership->welcome_seen_at !== null || $membership->created_at === null || $membership->created_at->lt(now()->subWeek())) {
            return null;
        }

        return ['kind' => 'member', 'text' => $text !== '' ? $text : null, 'has_rules' => trim((string) $community->rules) !== ''];
    }
}
