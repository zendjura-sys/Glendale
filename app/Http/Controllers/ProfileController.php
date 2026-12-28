<?php

namespace App\Http\Controllers;

use App\Models\FriendMark;
use App\Models\Game;
use App\Models\GameBacklog;
use App\Models\GameWishlist;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\Post;
use App\Models\PostAttachment;
use App\Models\ProfileVisit;
use App\Models\User;
use App\Models\UserBlock;
use App\Models\UserReport;
use App\Models\UserStream;
use App\Services\Accounts\AccountTypes;
use App\Services\Achievements;
use App\Services\Cards\CardCollection;
use App\Services\Cinema\WatchStats;
use App\Services\FriendshipService;
use App\Services\GameCard;
use App\Services\Games\Backlog;
use App\Services\Games\Cs2Inventory;
use App\Services\Games\GamerCompatibility;
use App\Services\Games\SecretGifts;
use App\Services\ImageStorage;
use App\Services\Messenger;
use App\Services\Moderation\PeopleModeration;
use App\Services\MusicService;
use App\Services\Party\ReadyBoard;
use App\Services\Phones\PhoneNumbers;
use App\Services\PhotoService;
use App\Services\PlayedTogether;
use App\Services\PostCards;
use App\Services\PostPresenter;
use App\Services\Presence\SteamPresence;
use App\Services\Profile\Affiliations;
use App\Services\Profile\ClipShowcase;
use App\Services\Profile\MySetup;
use App\Services\Profile\ProfilePreview;
use App\Services\Profile\StreamSchedule;
use App\Services\Profile\TieredBadges;
use App\Services\Quests\SeasonPass;
use App\Services\Streams\LiveStreams;
use App\Services\Thanks;
use App\Support\Backgrounds;
use App\Support\GameTheme;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use App\Support\PageSeo;
use App\Support\Palette;
use App\Support\Plugins\Plugins;
use App\Support\PlusStyle;
use App\Support\Profile\GamerIds;
use App\Support\Profile\ProfileTrack;
use App\Support\ProfileBlocks;
use App\Support\ProfileSkins;
use App\Support\TeenMode;
use chillerlan\QRCode\Output\QRMarkupSVG;
use chillerlan\QRCode\QRCode;
use chillerlan\QRCode\QROptions;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ProfileController extends Controller
{
    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly PostPresenter $presenter,
        private readonly ImageStorage $images,
    ) {}

    public function me(Request $request): RedirectResponse
    {
        return to_route('profile.show', $request->user());
    }

    public function byId(int $id): RedirectResponse
    {
        return to_route('profile.show', User::query()->findOrFail($id), 301);
    }

    public function show(Request $request, User $user, Messenger $messenger, ModuleManager $modules, PhotoService $photoService): Response|RedirectResponse
    {
        // Один адреса профілю: /Mark → /mark (як записано нік), щоб пошуковик не бачив дублікатів.
        if ($request->isMethod('GET') && ! $request->expectsJson() && $request->segment(1) !== $user->username && strcasecmp((string) $request->segment(1), (string) $user->username) === 0) {
            return redirect('/'.$user->username, 301);
        }
        $viewer = $request->user();
        if ($user->isFrozen() && ! $viewer?->is($user) && ! $viewer?->isStaff()) {
            return Inertia::render('profile/frozen', ['name' => $user->name])->withViewData(['seoNoindex' => true]);
        }
        if ($viewer && ! $viewer->is($user) && ! ProfilePreview::isPreview($viewer) && $user->pref('show_visitors')) {
            ProfileVisit::query()->updateOrCreate(
                ['user_id' => $user->id, 'visitor_id' => $viewer->id],
                ['visited_at' => now()],
            );
        }
        $relation = $this->friendships->status($viewer, $user);
        $limited = $viewer && ! $viewer->isStaff() && UserBlock::between($user, $viewer);
        $canSeeContent = ! $limited && (! $user->is_private || in_array($relation, [FriendshipService::SELF, FriendshipService::FRIENDS], true) || $viewer?->isStaff());
        $friendship = $viewer && $relation === FriendshipService::FRIENDS ? $this->friendships->between($viewer, $user) : null;
        $friendIds = $this->friendships->friendIds($user);
        $viewerFriendIds = $viewer ? $this->friendships->friendIds($viewer) : [];

        $posts = Post::query()
            ->onPageOf($user)
            ->visibleTo($viewer, $viewerFriendIds)
            ->cursorPaginate(FeedController::PER_PAGE);

        $items = $canSeeContent ? $this->presenter->many(new Collection($posts->items()), $viewer) : [];

        if ($modules->enabled('photos')) {
            $photoQuery = Photo::query()->whereIn('album_id', $viewer
                ? $photoService->visibleAlbums($user, $viewer)->select('id')
                : PhotoAlbum::query()->whereMorphedTo('owner', $user)->where('privacy', PhotoAlbum::PRIVACY_PUBLIC)->select('id'));
            $photoCount = (clone $photoQuery)->count();
            $photoItems = $canSeeContent ? $photoQuery->latest('id')->limit(6)->get()->map(fn (Photo $photo) => [
                'id' => $photo->id,
                'url' => $photo->url,
                'href' => '/albums/'.$photo->album_id.'?photo='.$photo->id,
                'alt' => $photo->alt,
                'is_sensitive' => $photo->is_sensitive,
            ])->all() : [];
        } else {
            $photoQuery = PostAttachment::query()
                ->where('type', PostAttachment::TYPE_IMAGE)
                ->whereHas('post', fn ($q) => $q->where('author_id', $user->id)->where('visibility', Post::VISIBILITY_PUBLIC));
            $photoCount = (clone $photoQuery)->count();
            $photoItems = $canSeeContent ? $photoQuery->latest('id')->limit(6)->get()->map(fn (PostAttachment $attachment) => [
                'id' => $attachment->id,
                'url' => $attachment->url,
                'href' => '/posts/'.$attachment->post_id,
            ])->all() : [];
        }

        $mark = $viewer && $relation === FriendshipService::FRIENDS
            ? FriendMark::query()->where('user_id', $viewer->id)->where('friend_id', $user->id)->first()
            : null;
        $showVisitors = $viewer && $viewer->is($user) && (bool) $user->pref('show_visitors');
        // Незнайомий дорослий не бачить міста й віку підлітка.
        $shielded = TeenMode::shields($user, $viewer);
        $birthdayToday = $canSeeContent && ! $shielded
            && $user->birthday !== null
            && $user->birthday->month === now()->month
            && $user->birthday->day === now()->day;

        // Важкі блоки (Steam HTTP, досягнення, «разом», картки) — лише після першого кадру.
        // Коли умову не виконано — []/null, а не Inertia::defer: інакше фронт чекає deferred-ключ вічно.
        // Блоки, що ходять у Steam/Spotify, — окремими запитами: повільна відповідь сервісу не тримає решту профілю.
        $deferIf = fn (bool $ok, callable $load, string $group = 'default') => $ok ? Inertia::defer($load, $group) : null;
        $deferList = fn (bool $ok, callable $load, string $group = 'default') => $ok ? Inertia::defer($load, $group) : [];

        return Inertia::render('profile/show', [
            'compatibility' => $deferIf(
                (bool) ($viewer && $viewer->id !== $user->id && app(Plugins::class)->on('gamer_compatibility')),
                fn () => app(GamerCompatibility::class)->between($viewer, $user),
            ),
            'cardShowcase' => $deferIf(
                $canSeeContent && app(ModuleManager::class)->enabled('quests'),
                fn () => app(CardCollection::class)->showcase($user),
            ),
            // Вітрина улюблених кліпів: одразу, бо міст застосунку не підвантажує відкладене. null: функцію вимкнено.
            'clipShowcase' => $canSeeContent && app(ClipShowcase::class)->on()
                ? app(ClipShowcase::class)->visibleFor($user, $viewer, $request->getHost()) : null,
            'setup' => $deferIf(
                app(Plugins::class)->on('my_setup'),
                fn () => app(MySetup::class)->visibleFor($user, $viewer),
            ),
            'profileTrack' => $deferIf(
                app(Plugins::class)->on('profile_track') && $canSeeContent,
                fn () => ProfileTrack::of($user),
            ),
            // Статистика перегляду (№272) — лише якщо «Кіно» є в режимі глядача.
            'cinemaStats' => $deferIf(
                $canSeeContent && app(ModuleManager::class)->enabled('cinema') && app(Plugins::class)->on('watch_stats'),
                fn () => app(WatchStats::class)->of($user),
            ),
            'account' => app(Plugins::class)->on('account_types') ? $this->accountCard($user) : null,
            'streamSchedule' => $deferList(
                app(Plugins::class)->on('stream_schedule') && $canSeeContent,
                fn () => app(StreamSchedule::class)->of($user),
            ),
            'steamAchievements' => app(Plugins::class)->on('steam_achievements') && $user->steam_id !== null && ! $user->is_private,
            'matchStats' => app(Plugins::class)->on('match_stats') && $user->steam_id !== null && ! $user->is_private,
            'cs2Inventory' => app(Plugins::class)->on('cs2_inventory') && $user->steam_id !== null && ! $user->is_private
                && (! Cs2Inventory::hidden($user) || $request->user()?->is($user) === true),
            'profile' => [
                ...$user->toCard(),
                'last_name' => $user->last_name,
                'cover_url' => $user->cover_url,
                // GameCon+: коротке відео замість обкладинки.
                // Є платні рівні підписки — на сторінці кнопка «Підтримати».
                'has_tiers' => app(Plugins::class)->on('author_subscriptions') && DB::table('author_tiers')->where('user_id', $user->id)->exists(),
                'cover_video_url' => $user->cover_video_path && $user->isPlus() && app(Plugins::class)->on('plus_video_cover') ? Storage::disk('public')->url($user->cover_video_path) : null,
                // GameCon+: власні кольори сторінки (з палітр сайту); інакше — кольори улюбленої гри.
                // Далі — скін профілю (усім, за рівень чи в GameCon+).
                'accent' => ($user->isPlus() ? (PlusStyle::theme($user->plus_style)['colors'] ?? Palette::colors((string) ($user->plus_style['accent'] ?? ''))) : null) ?? ProfileSkins::for($user)['colors'] ?? GameTheme::colors($user),
                // GameCon+: ексклюзивна тема — тонкий візерунок на обкладинці.
                'pattern' => ($user->isPlus() ? (PlusStyle::theme($user->plus_style)['pattern'] ?? null) : null) ?? ProfileSkins::for($user)['pattern'] ?? null,
                // Картинка скіна профілю — фоном картки профілю.
                'skin_image' => ProfileSkins::for($user)['image'] ?? null,
                // Саундтрек скіна (власник увімкнув «Музика скіна», гість не вимкнув музику скінів).
                'skin_track' => ProfileSkins::trackFor($user, $request->user()),
                // Ефект шапки: з GameCon+ або вдягнутий із сезонного пропуску.
                'header_fx' => ($user->isPlus() ? PlusStyle::header($user->plus_style) : null) ?? SeasonPass::header($user->cosmetics) ?? ProfileSkins::for($user)['header'] ?? null,
                // GameCon+: власний відеофон власника видно й гостям його сторінки.
                'background_video' => $canSeeContent ? Backgrounds::for($user)['video'] : null,
                // Внутрішній номер (якщо власник не сховав його з профілю); can_call — чи можна набрати.
                'phone' => app(PhoneNumbers::class)->profileCard($request->user(), $user),
                'about' => $canSeeContent ? $user->about : null,
                'city' => $shielded ? null : $user->city,
                'birthday' => $canSeeContent && ! $shielded ? $user->birthday?->toDateString() : null,
                'website' => $canSeeContent ? $user->website : null,
                'gender' => $canSeeContent ? $user->gender : null,
                'is_private' => $user->is_private,
                'last_seen_at' => $user->hiddenFrom($viewer) ? null : $user->last_seen_at?->toIso8601String(),
                'joined_at' => $user->created_at?->toIso8601String(),
                'role' => $user->role,
                // Логотипи сім'ї, клану, сервера й гри біля імені.
                'badges' => app(Affiliations::class)->of($user),
                'pin' => $this->pinCard($user),
                'looking_for_group' => app(Plugins::class)->on('looking_for_group') && (bool) $user->pref('looking_for_group'),
                'languages' => array_values(array_filter((array) $user->pref('languages', []), 'is_string')),
                'platforms' => $canSeeContent && $modules->enabled('games') ? $this->platforms($user) : null,
                'alias' => $mark?->nickname,
                'note' => $mark?->note,
                'list' => $mark?->list,
            ],
            'steamLibrary' => $deferList(
                $canSeeContent && $modules->enabled('games'),
                fn () => app(SteamPresence::class)->library($user),
                'steam',
            ),
            'together' => $deferList(
                $canSeeContent && ($modules->enabled('games') || $modules->enabled('servers')),
                fn () => app(PlayedTogether::class)->cards($user, owner: $viewer?->id === $user->id),
            ),
            'togetherOff' => $viewer?->id === $user->id && (bool) $user->pref('together_off'),
            'relation' => $relation,
            'canSeeContent' => $canSeeContent,
            'limited' => $limited,
            'blocked' => $viewer && UserBlock::between($viewer, $user),
            'friendsSince' => $friendship?->accepted_at?->toIso8601String(),
            'anniversary' => $friendship?->accepted_at !== null
                && $friendship->accepted_at->year < now()->year
                && $friendship->accepted_at->month === now()->month
                && $friendship->accepted_at->day === now()->day,
            'anniversaryYears' => $friendship?->accepted_at ? now()->year - $friendship->accepted_at->year : 0,
            'birthdayToday' => $birthdayToday,
            'showVisitors' => $showVisitors,
            // Одразу в props (не defer): міст застосунку /api/v1/site не підвантажує deferred, а 12 карток дешеві.
            'visitors' => $showVisitors
                ? ProfileVisit::query()
                    ->where('user_id', $user->id)
                    ->with('visitor')
                    ->orderByDesc('visited_at')
                    ->limit(12)
                    ->get()
                    ->map(function (ProfileVisit $visit): ?array {
                        if ($visit->visitor === null) {
                            return null;
                        }

                        return [
                            ...$visit->visitor->toCard(),
                            'visited_at' => $visit->visited_at->toIso8601String(),
                        ];
                    })
                    ->filter()
                    ->values()
                    ->all()
                : [],
            'blockOrder' => ProfileBlocks::shown($user),
            'canMessage' => $viewer !== null && $messenger->canMessage($viewer, $user),
            'canPost' => $viewer !== null && in_array($relation, [FriendshipService::SELF, FriendshipService::FRIENDS], true),
            // Лічильники — з кешу 2 хв, щоб не ганяти COUNT на кожен відкритий профіль.
            'stats' => Cache::remember(
                "user_profile_stats:{$user->id}:".($viewer->id ?? 0),
                now()->addMinutes(2),
                fn () => [
                    'friends' => count($friendIds),
                    'posts' => $user->posts()->where('is_draft', false)->where(fn ($query) => $query->whereNull('publish_at')->orWhere('publish_at', '<=', now()))->count(),
                    'photos' => $photoCount,
                    'mutual' => $viewer && $relation !== FriendshipService::SELF ? $this->friendships->mutualCount($viewer, $user) : 0,
                    'thanks' => app(Plugins::class)->on('thanks') ? app(Thanks::class)->received($user) : 0,
                ],
            ),
            'friends' => $canSeeContent ? User::query()
                ->whereIn('id', $friendIds)
                ->orderByDesc('last_seen_at')
                ->limit(6)
                ->get()
                ->map->toCard()
                ->all() : [],
            'photos' => $photoItems,
            'ready' => $viewer !== null && $canSeeContent && app(Plugins::class)->on('ready_to_play') ? app(ReadyBoard::class)->mine($user)?->toCard() : null,
            'backlog' => $deferIf(
                $viewer !== null && $canSeeContent && $modules->enabled('games') && app(Plugins::class)->on('game_backlog'),
                fn () => [...app(Backlog::class)->summary($user), 'href' => '/games/backlog/'.$user->username],
            ),
            'achievements' => $deferIf(
                $canSeeContent,
                fn () => app(Achievements::class)->for($user),
            ),
            'tieredBadges' => $deferList(
                $canSeeContent,
                fn () => app(TieredBadges::class)->for($user),
                'steam',
            ),
            'questPoints' => $deferIf(
                $canSeeContent && $modules->enabled('quests'),
                fn () => app(TieredBadges::class)->questPoints($user),
            ),
            'linkedAccounts' => $canSeeContent ? $this->linkedAccounts($user) : [],
            'wishlistVisible' => $this->wishlistVisible($user, $viewer, $relation),
            'stream' => app(NetworkModes::class)->featuresFor($viewer)['live'] && ($stream = UserStream::query()->where('user_id', $user->id)->first()) ? app(LiveStreams::class)->card($stream, $request->getHost()) : null,
            'characters' => $deferList(
                $canSeeContent && $modules->enabled('servers'),
                fn () => CharacterController::cards(player: $user),
            ),
            'photosHref' => $modules->enabled('photos') ? '/photos/u/'.$user->username : null,
            'audio' => $modules->enabled('music') && $canSeeContent ? [
                'href' => '/music/u/'.$user->username,
                'tracks' => $user->library()->count(),
            ] : null,
            'nowPlaying' => $modules->enabled('music') && $canSeeContent ? Inertia::defer(fn () => app(MusicService::class)->currentFor($user, $viewer), 'music') : null,
            // Курсор наступної сторінки береться з карток, тож стовпець сортування має бути й у них.
            'posts' => Inertia::scroll(fn () => $posts->setCollection(collect($items)->map(fn (array $card) => [...$card, 'pinned_here' => (int) $card['is_pinned']]))),
        ])->withViewData(PageSeo::profile($user, $canSeeContent));
    }

    /**
     * Прив’язані акаунти: Steam, Discord (з посиланнями на профілі).
     *
     * @return list<array{kind: string, label: string, href: string|null}>
     */
    private function linkedAccounts(User $user): array
    {
        return array_values(array_filter([
            $user->steam_id ? ['kind' => 'steam', 'label' => 'Steam', 'href' => 'https://steamcommunity.com/profiles/'.$user->steam_id] : null,
            $user->discord_id ? ['kind' => 'discord', 'label' => 'Discord', 'href' => 'https://discord.com/users/'.$user->discord_id] : null,
        ]));
    }

    /** Вішлист у профілі: «усім», «друзям» (за замовчуванням) чи «нікому»; власник бачить завжди. */
    private function wishlistVisible(User $user, ?User $viewer, string $relation): bool
    {
        if ($viewer?->is($user)) {
            return true;
        }
        $mode = $user->pref('wishlist_visibility', 'friends');

        return $mode === 'all' || ($mode === 'friends' && $relation === FriendshipService::FRIENDS);
    }

    /** Хто бачить мій вішлист у профілі: усі, друзі чи ніхто. */
    public function wishlistVisibility(Request $request): RedirectResponse
    {
        $data = $request->validate(['visibility' => ['required', 'in:all,friends,none']]);
        $request->user()->mergePref(['wishlist_visibility' => $data['visibility']]);

        return back();
    }

    /**
     * Вкладки профілю «Активність» і «Вішлист» — підвантажуються при відкритті.
     */
    public function tab(Request $request, User $user, string $tab): JsonResponse
    {
        $viewer = $request->user();
        $relation = $this->friendships->status($viewer, $user);
        $open = ! $user->is_private || in_array($relation, [FriendshipService::SELF, FriendshipService::FRIENDS], true) || $viewer?->isStaff();
        abort_unless($open && ! $user->isBanned(), 404);

        if ($tab === 'wishlist') {
            abort_unless($this->wishlistVisible($user, $viewer, $relation), 403);

            $wishes = GameWishlist::query()->with('game')->where('user_id', $user->id)->latest('id')->limit(60)->get()
                ->filter(fn (GameWishlist $w) => $w->game !== null);
            // «Подарую я» — лише справжнім друзям. Власнику, зокрема в «Як мене бачать», поля gift немає зовсім.
            $gifts = $viewer !== null && $this->canGift($request, $user, $relation)
                ? app(SecretGifts::class)->states($user, $viewer, array_values($wishes->modelKeys())) : null;

            return response()->json(['games' => $wishes
                ->map(fn (GameWishlist $w) => [...$w->game->toCard(), 'added_at' => $w->created_at?->toIso8601String(), ...($gifts !== null ? ['gift' => $gifts[$w->id]] : [])])->values()]);
        }

        // Активність: у що грає, останні ігри з беклогу, бібліотека Steam.
        return response()->json([
            'playing' => $user->playing(),
            'recent' => GameBacklog::query()->with('game')->where('user_id', $user->id)->whereIn('status', [GameBacklog::PLAYING, GameBacklog::DONE])
                ->latest('updated_at')->limit(12)->get()->filter(fn (GameBacklog $b) => $b->game !== null)
                ->map(fn (GameBacklog $b) => [...$b->game->toCard(), 'status' => $b->status, 'at' => $b->updated_at?->toIso8601String()])->values(),
            'steam' => app(SteamPresence::class)->library($user),
        ]);
    }

    private function canGift(Request $request, User $owner, string $relation): bool
    {
        return $relation === FriendshipService::FRIENDS && ! $request->attributes->has('profile_preview') && app(Plugins::class)->on('secret_gift');
    }

    /** «Подарую я» або «Передумав»: гра зі списку бажаного друга. */
    public function gift(Request $request, User $user, Game $game, SecretGifts $gifts): JsonResponse
    {
        $viewer = $request->user();
        app(Plugins::class)->ensure('secret_gift');
        $relation = $this->friendships->status($viewer, $user);
        abort_unless($relation === FriendshipService::FRIENDS && ! $user->isBanned() && $this->wishlistVisible($user, $viewer, $relation), 404);
        if ($request->isMethod('delete')) {
            $gifts->release($user, $viewer, $game);

            return response()->json(['gift' => $gifts->state($user, $viewer, $game)]);
        }
        abort_unless($gifts->claim($user, $viewer, $game), 409, 'Цю гру вже хтось дарує.');

        return response()->json(['gift' => 'mine']);
    }

    public function card(User $user): Response
    {
        abort_if($user->isBanned() && ! request()->user()?->isStaff(), 404);

        $url = route('profile.show', $user);
        $svg = (new QRCode(new QROptions([
            'outputInterface' => QRMarkupSVG::class,
            'outputBase64' => false,
            'quietzoneSize' => 2,
            'scale' => 6,
        ])))->render($url);

        // Game Card: закритий профіль стороннім показує лише публічне (рівень, сім’ю, клан).
        $viewer = request()->user();
        $full = ! $user->is_private || ($viewer !== null && ($viewer->id === $user->id || $viewer->isStaff()
            || $this->friendships->status($viewer, $user) === FriendshipService::FRIENDS));

        return Inertia::render('profile/card', [
            'profile' => $user->toCard(),
            'game' => app(GameCard::class)->for($user, $full),
            'url' => $url,
            'qr' => preg_replace('/^<\?xml[^>]*>\s*/', '', $svg) ?: $svg,
        ]);
    }

    public function report(Request $request, User $user, PeopleModeration $moderation): RedirectResponse|JsonResponse
    {
        $data = $request->validate([
            'reason' => ['required', Rule::in(array_keys(UserReport::REASONS))],
            'comment' => ['nullable', 'string', 'max:1000'],
        ]);
        $moderation->report($request->user(), $user, $data['reason'], $data['comment'] ?? null);
        $message = 'Дякуємо! Рішення з’явиться в «Моїх скаргах».';
        if ($request->wantsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['message' => $message]);
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => $message]);

        return back();
    }

    public function block(Request $request, User $user): RedirectResponse
    {
        $viewer = $request->user();
        abort_if($viewer->is($user), 422);

        $existing = UserBlock::query()->where('user_id', $viewer->id)->where('blocked_id', $user->id)->first();
        if ($existing) {
            $existing->delete();
        } else {
            UserBlock::query()->create(['user_id' => $viewer->id, 'blocked_id' => $user->id]);
        }

        return back();
    }

    public function updateAvatar(Request $request): RedirectResponse
    {
        $user = $request->user();
        // GameCon+: анімований GIF лишається як є (без обрізання, щоб не втратити кадри).
        $request->validate(['avatar' => ['required', 'image', 'mimes:'.($user->isPlus() ? 'jpg,jpeg,png,webp,gif' : 'jpg,jpeg,png,webp'), 'max:10240']]);
        $file = $request->file('avatar');
        $animated = $user->isPlus() && $file->getMimeType() === 'image/gif';

        $stored = $this->images->store($file, 'avatars', cover: $animated ? null : [512, 512]);
        $this->images->delete($user->avatar_path);
        $user->forceFill(['avatar_path' => $stored['path']])->save();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Фото профілю оновлено.']);

        return back();
    }

    public function updateCover(Request $request): RedirectResponse
    {
        $user = $request->user();
        $request->validate(['cover' => ['required', 'image', 'mimes:'.($user->isPlus() ? 'jpg,jpeg,png,webp,gif' : 'jpg,jpeg,png,webp'), 'max:15360']]);
        $file = $request->file('cover');
        $animated = $user->isPlus() && $file->getMimeType() === 'image/gif';

        $stored = $this->images->store($file, 'covers', cover: $animated ? null : [1920, 560]);
        $this->images->delete($user->cover_path);
        $user->forceFill(['cover_path' => $stored['path']])->save();

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Обкладинку оновлено.']);

        return back();
    }

    /** «Дивилися й слухали разом»: приховати людину, показати всіх знову або вимкнути блок для інших. */
    public function together(Request $request): JsonResponse
    {
        $data = $request->validate([
            'hide' => ['nullable', 'integer', 'min:1'],
            'reset' => ['boolean'],
            'off' => ['nullable', 'boolean'],
        ]);
        $user = $request->user();
        if (isset($data['hide'])) {
            $hidden = array_values(array_unique([...array_map('intval', (array) $user->pref('together_hidden', [])), (int) $data['hide']]));
            $user->mergePref(['together_hidden' => array_slice($hidden, -200)]);
        }
        if ($request->boolean('reset')) {
            $user->mergePref(['together_hidden' => []]);
        }
        if (array_key_exists('off', $data) && $data['off'] !== null) {
            $user->mergePref(['together_off' => (bool) $data['off']]);
        }

        return response()->json([
            'together' => app(PlayedTogether::class)->cards($user, owner: true),
            'off' => (bool) $user->pref('together_off'),
        ]);
    }

    public function pin(Request $request, PostCards $cards): JsonResponse
    {
        $data = $request->validate([
            'kind' => ['required', 'in:game,server,movie'],
            'id' => ['required', 'integer', 'min:1'],
        ]);
        $user = $request->user();
        $current = $user->pref('pin');
        $same = is_array($current) && ($current['kind'] ?? null) === $data['kind'] && (int) ($current['id'] ?? 0) === (int) $data['id'];
        if ($same) {
            $user->mergePref(['pin' => null]);

            return response()->json(['pinned' => false, 'pin' => null]);
        }
        $card = $cards->resolve($data['kind'], (int) $data['id']);
        abort_unless($card !== null, 404);
        $user->mergePref(['pin' => ['kind' => $data['kind'], 'id' => (int) $data['id']]]);

        return response()->json(['pinned' => true, 'pin' => $card]);
    }

    /**
     * @return array{steam: string|null, xbox: string|null, xbox_name: string|null, playstation: string|null, playstation_name: string|null, ids: list<array{key: string, label: string, value: string, url: string|null}>}
     */
    private function platforms(User $user): array
    {
        $xbox = is_string($user->pref('xbox')) ? $user->pref('xbox') : null;
        $playstation = is_string($user->pref('playstation')) ? $user->pref('playstation') : null;

        return [
            'steam' => $user->steam_id ? 'https://steamcommunity.com/profiles/'.$user->steam_id : null,
            'xbox' => $xbox ? 'https://www.xbox.com/play/user/'.rawurlencode($xbox) : null,
            'xbox_name' => $xbox,
            'playstation' => $playstation ? 'https://psnprofiles.com/'.rawurlencode($playstation) : null,
            'playstation_name' => $playstation,
            // Без плагіна «Ігрові ID» — лише Xbox і PlayStation, як і раніше.
            'ids' => array_values(array_filter(GamerIds::of($user), fn (array $id) => app(Plugins::class)->on('gamer_ids') || in_array($id['key'], ['xbox', 'playstation'], true))),
        ];
    }

    /**
     * @return array{kind: string, id: int, title: string, hint: string, href: string, image: string|null}|null
     */
    private function pinCard(User $user): ?array
    {
        $pin = $user->pref('pin');
        if (! is_array($pin) || ! isset($pin['kind'], $pin['id'])) {
            return null;
        }

        return app(PostCards::class)->resolve((string) $pin['kind'], (int) $pin['id']);
    }

    /** GameCon+: відеообкладинка — MP4/WebM до 15 МБ, без звуку, по колу. */
    public function updateCoverVideo(Request $request): RedirectResponse
    {
        app(Plugins::class)->ensure('plus_video_cover');
        $user = $request->user();
        abort_unless($user->isPlus(), 403, 'Відеообкладинка — у GameCon+.');
        $request->validate(['video' => ['required', 'file', 'mimetypes:video/mp4,video/webm', 'max:15360']], ['video.mimetypes' => 'Додайте відео MP4 або WebM.']);
        $file = $request->file('video');
        abort_if($file === null, 422);
        $path = $file->store('covers/video/'.now()->format('Y/m'), 'public');
        abort_if($path === false, 500);
        if ($user->cover_video_path) {
            Storage::disk('public')->delete($user->cover_video_path);
        }
        $user->forceFill(['cover_video_path' => $path])->save();
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Відеообкладинку встановлено.']);

        return back();
    }

    public function destroyCoverVideo(Request $request): RedirectResponse
    {
        $user = $request->user();
        if ($user->cover_video_path) {
            Storage::disk('public')->delete($user->cover_video_path);
        }
        $user->forceFill(['cover_video_path' => null])->save();

        return back();
    }

    public function destroyAvatar(Request $request): RedirectResponse
    {
        $user = $request->user();
        $this->images->delete($user->avatar_path);
        $user->forceFill(['avatar_path' => null])->save();

        return back();
    }

    /**
     * @return array{number: string, tier: string, kind: string, can_call: bool}|null
     */

    /**
     * Спеціальний акаунт на сторінці: тип і поля, склад, де людина сама в складі.
     *
     * @return array<string, mixed>|null
     */
    private function accountCard(User $user): ?array
    {
        $card = app(AccountTypes::class)->card($user);

        return $card['type'] === 'personal' && $card['member_of'] === [] ? null : $card;
    }
}
