<?php

namespace App\Http\Middleware;

use App\Http\Controllers\Fun\MemoriesController;
use App\Http\Controllers\NewcomerController;
use App\Http\Controllers\Settings\GameThemeController;
use App\Http\Controllers\Settings\NavigationController;
use App\Http\Controllers\StatusPageController;
use App\Models\Track;
use App\Models\User;
use App\Services\Alerts\AirAlertService;
use App\Services\Auth\DiscordOAuth;
use App\Services\Auth\FirebaseAuth;
use App\Services\Billing\Catalog;
use App\Services\Billing\Checkout;
use App\Services\Billing\GooglePay;
use App\Services\Billing\Shop;
use App\Services\Engagement\Streaks;
use App\Services\Events\SiteEvents;
use App\Services\FriendshipService;
use App\Services\I18n\ContentTranslator;
use App\Services\Media\ImageThumbs;
use App\Services\Messenger;
use App\Services\Moderation\ContentFilter;
use App\Services\Notify\NotifySounds;
use App\Services\Phones\PhoneNumbers;
use App\Services\Spotify\SpotifyClient;
use App\Services\System\SiteUpdate;
use App\Services\System\SiteWatch;
use App\Services\Wrapped\YearInReview;
use App\Support\AuthImages;
use App\Support\Backgrounds;
use App\Support\Changelog\Changelog;
use App\Support\ColorVision;
use App\Support\I18n\Locales;
use App\Support\LiveCast\StreamerMode;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use App\Support\NotifyPrefs;
use App\Support\Onboarding;
use App\Support\Plugins\Plugins;
use App\Support\Seasons;
use App\Support\Settings\SiteSettings;
use App\Support\Skins;
use App\Support\Staff\StaffRoles;
use App\Support\TeenMode;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Inertia\Middleware;
use Inertia\Support\Header;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    public function __construct(
        private readonly ModuleManager $modules,
        private readonly SiteSettings $settings,
        private readonly FriendshipService $friendships,
    ) {}

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        // Фонові запити (дзвіночок, лобі, плеєр) отримують JSON, а не сторінку: спільні дані їм не потрібні,
        // а готувались вони більшу частину часу такого запиту.
        if ($request->expectsJson() && ! $request->hasHeader(Header::INERTIA)) {
            return [];
        }
        $user = $request->user();

        return [
            ...parent::share($request),
            'name' => $this->settings->get('site_name'),
            'locale' => app()->getLocale(),
            'locales' => app(Locales::class)->options(),
            // Футер на всіх сторінках: документи, копірайт мовою інтерфейсу (lang/{locale}/ui.php).
            'footer' => [
                'year' => (int) date('Y'),
                'terms' => __('ui.terms'),
                'privacy' => __('ui.privacy'),
                'refund' => __('ui.refund'),
                'pricing' => __('ui.pricing'),
                'contacts' => __('ui.contacts'),
                'child_safety' => __('ui.child_safety'),
                'rights' => __('ui.all_rights_reserved'),
            ],
            'site' => [
                'name' => $this->settings->get('site_name'),
                // Версія сайту й кодова назва релізу (config/release.php).
                'release' => Arr::except((array) config('release'), ['log', 'names']),
                // Найновіший запис «Що нового» — для крапки в меню.
                'news' => Changelog::latest(),
                'tagline' => $this->settings->get('tagline'),
                'description' => $this->settings->seoDescription(),
                // Магазини застосунку (Адмінка → Дизайн): лише ті, де вказано посилання.
                'app_links' => (object) $this->settings->appLinks(),
                'app_platforms' => $this->settings->appPlatforms(),
                'play_store' => transform($this->settings->playStoreUrl(), fn (string $url) => ['url' => $url, 'badge' => $this->settings->playStoreBadge()]),
                'registration_open' => (bool) $this->settings->get('registration_open'),
                // Фони входу й реєстрації (Адмінка → Дизайн): комп'ютер і планшет, телефон.
                'auth_images' => collect(AuthImages::urls())->only(['site_desktop', 'site_mobile'])->all(),
                'translate' => app(ContentTranslator::class)->enabled(),
                'max_attachments' => (int) $this->settings->get('max_attachments'),
                'max_message_file_mb' => (int) $this->settings->get('max_message_file_mb'),
                'announcement' => $this->settings->get('maintenance_message'),
                // Google Analytics 4 (G-…): завантажується лише після згоди на аналітичні cookie.
                'analytics' => $this->settings->analyticsId(),
                // Завантаження музики: ліміт і формати (кнопка «Завантажити» в розділі «Музика»).
                'music_upload' => ['max_mb' => (int) $this->settings->get('music_max_track_mb'), 'formats' => Track::uploadFormats()],
                // «Підсумки року» відкриті (грудень — січень): банер у стрічці й пункт меню.
                'wrapped' => app(Plugins::class)->on('wrapped') ? app(YearInReview::class)->bannerFor($request->user()) : null,
                'social' => [
                    'discord' => app(DiscordOAuth::class)->configured(),
                    'google' => app(FirebaseAuth::class)->clientConfig(),
                ],
            ],
            'auth' => fn () => [
                'user' => $user ? [
                    ...$user->toCard(),
                    'last_name' => $user->last_name,
                    'gender' => $user->gender,
                    'email' => $user->email,
                    'email_verified_at' => $user->email_verified_at,
                    'two_factor_enabled' => $user->two_factor_confirmed_at !== null,
                    'role' => $user->role,
                    // Свій вибір мережевого статусу (інші бачать «Невидимий» як offline).
                    'presence_choice' => $user->pref('presence', 'online'),
                    'paused_until' => $user->pausedUntil(),
                    'invisible_except' => $user->pref('invisible_except', 'nobody'),
                    'wishlist_visibility' => $user->pref('wishlist_visibility', 'friends'),
                    'steam_linked' => $user->steam_id !== null,
                    'is_admin' => $user->isAdmin(),
                    'cover_url' => $user->cover_url,
                    'nav_tabs' => array_values(array_intersect($this->modules->navTabsFor($user), app(NetworkModes::class)->modulesFor($user))),
                    // Кнопки швидкого переходу в шапці на ПК і планшеті.
                    'header_tabs' => NavigationController::headerTabs($user, app(NetworkModes::class)->modulesFor($user)),
                    'network_mode' => app(NetworkModes::class)->for($user)['id'],
                    // Група 1: перемикач режиму в доці (режими й чому діє поточний) і вигляд режиму.
                    'mode_switch' => app(NetworkModes::class)->switcher($user),
                    'mode_look' => app(NetworkModes::class)->lookFor($user),
                    'palette' => $user->palette(),
                    // Компактна стрічка (№297).
                    'feed_compact' => (bool) $user->pref('feed_compact'),
                    // Реакція на подвійний дотик; порожньо — вимкнено.
                    'quick_reaction' => (string) $user->pref('quick_reaction', '❤️'),
                    'simple_ui' => (bool) $user->pref('simple_ui'),
                    // Тур по розділах (№278): сам — новим акаунтам, поки не пройдуть.
                    'tour_pending' => NewcomerController::tourPending($user),
                    // Свій акцентний колір (№296), null — колір стилю.
                    'accent' => is_string($user->pref('accent')) ? $user->pref('accent') : null,
                    'background' => Backgrounds::for($user),
                    'skin' => Skins::for($user),
                    'theme' => Skins::theme($user),
                    'theme_schedule' => Skins::schedule($user),
                    // Внутрішній номер GameCon (+555 / +777) або null.
                    'phone' => $this->modules->enabled('phone') ? app(PhoneNumbers::class)->current($user)?->toCard() : null,
                    'hide_spoilers' => app(Plugins::class)->on('spoiler_switch') && (bool) $user->pref('hide_spoilers'),
                    'profanity_mask' => TeenMode::hidesProfanity($user) ? app(ContentFilter::class)->clientPattern() : null,
                    // «Показувати, що я слухаю» (усі джерела музики; Spotify — ще й своїм перемикачем).
                    'show_listening' => $user->showsListening(),
                    'morning_digest' => $user->wantsDigest(),
                    'weekly_digest' => $user->pref('weekly_digest', true) !== false,
                    // Економія трафіку: фото по дотику, відео не грає саме.
                    'data_saver' => $user->pref('data_saver') === true,
                    'data_saver_auto' => $user->pref('data_saver_auto', true) !== false,
                    'night_feed' => $user->pref('night_feed', true) !== false,
                    'color_vision' => ColorVision::for($user),
                    // Режим стримера: особисте на екрані розмите (вручну або само під час власного ефіру).
                    'streamer_mode' => StreamerMode::active($user),
                    'streamer_mode_manual' => $user->pref('streamer_mode') === true,
                    'streamer_mode_auto' => $user->pref('streamer_mode_auto', true) !== false,
                    // Звук нових повідомлень і сповіщень (Налаштування → Оформлення).
                    'notify_sound' => in_array($sound = $user->pref('notify_sound', 'soft'), GameThemeController::SOUNDS, true) ? $sound : 'soft',
                    // Свої звуки за категоріями (друг у грі, сім’я, дзвінок) і свій файл.
                    'notify_sounds' => NotifySounds::for($user),
                    'notify_sound_file' => NotifySounds::file($user),
                    // До коли діє GameCon+ (оплата — карткою через monobank, без балансу).
                    'plus_open' => app(NetworkModes::class)->plusOpen($user),
                    'plus_until' => $user->plusEndsAt()?->toIso8601String(),
                    'created_at' => $user->created_at,
                    'updated_at' => $user->updated_at,
                ] : null,
            ],
            // Оплата (лише сайт): тарифи з адмінки, чи працює оплата карткою, нативний Google Pay, значки карток у підвалі.
            'billing' => fn () => [
                'card' => app(Checkout::class)->available(),
                'products' => Shop::catalog(),
                // Знижка на GameCon+ для сім’ї лідерам із власним GameCon+ (%).
                'family_plus_discount' => app(Catalog::class)->familyPlusDiscount(),
                'save_card' => app(Catalog::class)->rules()['offer_save_card'],
                'badges' => app(Catalog::class)->rules()['badges'],
                'google_pay' => $user ? app(GooglePay::class)->clientConfig() : null,
            ],
            // Режим соцмережі ховає частину розділів і функцій (лише в інтерфейсі цієї людини).
            'nav' => $user ? fn () => $this->visibleNav($user) : [],
            'modules' => fn () => app(NetworkModes::class)->modulesFor($user),
            // Імена з «On»: сторінки мають свої plugins, features і season, а однакове ім’я затерло б спільне.
            'pluginsOn' => fn () => app(NetworkModes::class)->pluginsFor($user),
            'featuresOn' => fn () => app(NetworkModes::class)->featuresFor($user),
            // Сезонні прикраси (Новий рік, Великдень…) або null.
            // Розширення легких копій картинок (lib/thumb.ts).
            'thumbExt' => ImageThumbs::extension(),
            'holiday' => fn () => app(Seasons::class)->for($user),
            'snow' => fn () => app(Seasons::class)->snow($user),
            // Поточна сезонна подія сайту (банер у стрічці) або null.
            'siteEvent' => fn () => $user ? app(SiteEvents::class)->banner() : null,
            // Вікно «Отримайте номер» для акаунтів без номера (після онбордингу; «Пізніше» — більше не показуємо).
            // Поки йде тур по лобі — не показуємо: новачок бачить одне вікно за раз, номер запропонуємо потім. Лише в лобі: в інші розділи людина йде за справою.
            'phonePrompt' => fn () => $user !== null && $request->is('feed') && ! NewcomerController::tourPending($user) && app(Onboarding::class)->phoneOffer($user),
            // Фірмовий фон з адмінки (картинки для ПК і телефона) або null.
            'siteBackground' => fn () => Backgrounds::image(),
            // Режим «очима людини»: банер з кнопкою виходу.
            'viewAs' => $request->attributes->has('view_as_sample') ? ['name' => $request->attributes->get('view_as_sample'), 'username' => null]
                : ($request->attributes->get('view_as_admin') !== null && $user ? ['name' => $user->name, 'username' => $user->username] : null),
            // Ролі команди: які розділи адмінки бачить модератор.
            // Мапа тривог: розділ і інформер — лише для людей з України.
            'airAlerts' => $user ? fn () => app(AirAlertService::class)->isAvailableFor($request) : false,
            'staffSections' => $user?->isStaff() ? fn () => StaffRoles::sections($user) : null,
            // Термінова проблема сервера — червона смуга вгорі адмінки.
            'siteWatch' => $user?->isAdmin() && $request->is('admin', 'admin/*') ? fn () => app(SiteWatch::class)->banner($user) : null,
            // Активний збій зі сторінки статусу — тонкий банер угорі (null, коли все працює).
            // Заплановане оновлення (секунди Unix): оголошення з’являється й зникає саме, за годинником людини.
            'updateAt' => fn () => app(SiteUpdate::class)->plannedAt(),
            'incident' => fn () => StatusPageController::banner(),
            // Серія днів поспіль, спогади «цього дня» й рамка свята (для бічної панелі, стрічки й налаштувань).
            'engagement' => $user ? fn () => [
                'streak' => app(Streaks::class)->state($user),
                'memories' => MemoriesController::count($user),
                'frame' => MemoriesController::frameState($user),
                'widgets' => MemoriesController::widgets($user),
                'layout' => MemoriesController::layout($user),
                // Категорії лобі (~7 КБ) потрібні лише стрічці — іншим сторінкам їх не шлемо.
                ...($request->routeIs('feed') ? [
                    'categories' => MemoriesController::categories($user),
                    'catalog' => MemoriesController::lobbyCatalog($user),
                ] : []),
            ] : null,
            'music' => $user ? fn () => $this->musicProps($user) : null,
            'counters' => $user ? fn () => [
                'friend_requests' => $this->friendships->incomingCount($user),
                'notifications' => NotifyPrefs::unreadCount($user),
                // Категорія звуку найсвіжішого непрочитаного — щоб сайт заграв саме її звук.
                'notify_sound' => NotifySounds::freshest($user),
                'messages' => $this->modules->enabled('messages') ? app(Messenger::class)->unreadConversations($user) : 0,
            ] : null,
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function musicProps(User $user): ?array
    {
        if (! $this->modules->enabled('music')) {
            return null;
        }

        $account = $user->spotifyAccount;

        return ['spotify' => [
            'connected' => $account !== null,
            'premium' => (bool) $account?->isPremium(),
            'configured' => app(SpotifyClient::class)->configured(),
        ]];
    }

    /**
     * Пункти меню, які людина бачить у своєму режимі.
     *
     * @return list<array<string, mixed>>
     */
    private function visibleNav(User $user): array
    {
        $visible = app(NetworkModes::class)->modulesFor($user);
        $items = [];
        foreach ($this->modules->navigation() as $item) {
            if (! in_array($item['key'], $visible, true)) {
                continue;
            }
            $items[] = $item;
            // Колекційні картки — окремий пункт поруч із завданнями (частина розділу «Завдання й сезони»).
            if ($item['key'] === 'quests') {
                $items[] = ['key' => 'cards', 'label' => 'Картки', 'icon' => 'layers', 'href' => '/cards', 'group' => $item['group']];
            }
        }

        $order = NavigationController::menuOrder($user);
        if ($order === []) {
            return $items;
        }

        // Свій порядок людини важливіший за групи: меню стає простим списком.
        return NavigationController::applyOrder(array_map(fn (array $item) => [...$item, 'group' => null], $items), $order);
    }
}
