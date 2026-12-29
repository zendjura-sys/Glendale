<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\MessageReaction;
use App\Models\User;
use App\Services\Feed\FeedTaste;
use App\Services\Feed\KeywordAlerts;
use App\Services\Feed\Topics;
use App\Services\FriendshipService;
use App\Support\Backgrounds;
use App\Support\GameTheme;
use App\Support\I18n\Locales;
use App\Support\Modules\ModuleManager;
use App\Support\MutedWords;
use App\Support\NetworkModes;
use App\Support\NotifyPrefs;
use App\Support\Palette;
use App\Support\Plugins\Plugins;
use App\Support\ProfileBlocks;
use App\Support\Skins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AppearanceController extends Controller
{
    public function edit(Request $request): Response|RedirectResponse
    {
        $user = $request->user();
        $app = $request->is('api/*');
        // Режим з посилання («поділитися набором») живе в «Меню й розділи».
        if (! $app && $request->filled('import')) {
            return to_route('navigation.edit', ['import' => (string) $request->query('import')]);
        }

        return Inertia::render('settings/appearance', [
            // Персонаж-аватар: мініатюра на кнопці конструктора.
            'character' => $user->character,
            'palette' => $user->palette(),
            'palettes' => Palette::all(),
            'background' => [
                ...Backgrounds::for($user, $app),
                // Вибір показує збережений відеофон навіть після закінчення GameCon+.
                'video' => Backgrounds::video(Backgrounds::videoId($user, $app)),
            ],
            'backgrounds' => Backgrounds::presets(),
            'videos' => Backgrounds::videos(),
            'skin' => Skins::for($user),
            'theme' => Skins::theme($user),
            'seasonal' => $user->pref('seasonal') !== false,
            'isPlus' => $user->isPlus(),
            // Застосунок бере все одним запитом; на сайті це окремі сторінки.
            ...($app ? [...self::modes($user), ...$this->notifyProps($user), ...self::seen($user), ...self::close($user), ...$this->feedProps($user), 'profile_blocks' => ProfileBlocks::visible($user->pref('profile_blocks')), 'profile_hidden' => ProfileBlocks::hidden($user)] : []),
            ...self::gameTheme($user),
        ]);
    }

    /** Налаштування → Сповіщення: про що, куди, коли й з яким звуком. */
    public function notifications(Request $request, KeywordAlerts $alerts): Response
    {
        $user = $request->user();

        return Inertia::render('settings/notifications', [
            ...$this->notifyProps($user),
            'news' => $user->pref('news_email', false) === true,
            'keywords' => app(Plugins::class)->on('keyword_alerts') ? ['list' => $alerts->for($user), 'max' => KeywordAlerts::MAX] : null,
        ]);
    }

    /** Налаштування → Стрічка: чого не показувати. */
    public function feed(Request $request): Response
    {
        return Inertia::render('settings/feed', [
            ...$this->feedProps($request->user()),
            'hideProfanity' => (bool) $request->user()->pref('hide_profanity', false),
        ]);
    }

    /** @return array<string, mixed> */
    public static function modes(User $user): array
    {
        $modes = app(NetworkModes::class);

        return [
            'modes' => $modes->available(),
            'networkMode' => $modes->for($user)['id'],
            'moduleNames' => $modes->moduleNames(),
            'goals' => $modes->goals(),
            'sectionsChoice' => $modes->choice($user),
            'simpleStart' => $modes->simpleCard($user),
            'ownPlugins' => $modes->ownPlugins(),
        ];
    }

    /** @return array<string, mixed> */
    public static function seen(User $user): array
    {
        return [
            'languages' => array_values(array_filter((array) $user->pref('languages', []), 'is_string')),
            'looking_for_group' => (bool) $user->pref('looking_for_group'),
            'show_visitors' => (bool) $user->pref('show_visitors'),
            'languageOptions' => app(Locales::class)->options(),
        ];
    }

    /** @return array<string, mixed> */
    public static function close(User $user): array
    {
        return [
            'friends' => app(FriendshipService::class)->friendsQuery($user)->limit(40)->get()->map->toCard()->values(),
            'closeFriends' => array_map('intval', (array) $user->pref('close_friends', [])),
        ];
    }

    /** @return array<string, mixed> */
    public static function gameTheme(User $user): array
    {
        return [
            'gameThemeOn' => app(ModuleManager::class)->enabled('games'),
            'gameTheme' => ($game = GameTheme::game($user)) !== null ? ['game' => $game->toCard(), 'colors' => GameTheme::colors($user)] : null,
        ];
    }

    /** @return array<string, mixed> */
    private function notifyProps(User $user): array
    {
        return [
            'quiet' => [
                'enabled' => (bool) $user->pref('quiet_enabled'),
                'from' => (string) $user->pref('quiet_from', '23:00'),
                'to' => (string) $user->pref('quiet_to', '08:00'),
            ],
            'notify' => NotifyPrefs::for($user),
            // Розділи, сповіщення яких можна вимкнути цілком (лише ті, що є в режимі людини).
            'notifySections' => collect(NotifyPrefs::sections($user))
                ->filter(fn (bool $on, string $key) => in_array($key, app(NetworkModes::class)->modulesFor($user), true))
                ->map(fn (bool $on, string $key) => ['key' => $key, 'label' => NotifyPrefs::SECTIONS[$key], 'on' => $on])->values(),
        ];
    }

    /** @return array<string, mixed> */
    private function feedProps(User $user): array
    {
        return [
            'topics' => app(Plugins::class)->on('topic_follows') ? app(Topics::class)->of($user) : null,
            'feedLess' => app(FeedTaste::class)->all($user),
            'muteWords' => MutedWords::phrases($user),
            'hideSpoilers' => (bool) $user->pref('hide_spoilers'),
        ];
    }

    public function photo(Request $request, string $filename): StreamedResponse
    {
        $path = 'wallpapers/'.$request->user()->id.'/'.$filename;
        abort_unless($request->user()->pref('web_wallpaper') === $path && Storage::disk('local')->exists($path), 404);

        return Storage::disk('local')->response($path, null, [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'background_photo' => ['nullable', 'image', 'mimes:jpeg,png,webp', 'max:8192', 'dimensions:max_width=8192,max_height=8192'],
            'remove_background_photo' => ['sometimes', 'boolean'],
            'palette' => ['sometimes', 'required', 'string', 'in:'.implode(',', array_column(Palette::all(), 'id'))],
            'quiet_enabled' => ['sometimes', 'required', 'boolean'],
            'quiet_from' => ['sometimes', 'required', 'date_format:H:i'],
            'quiet_to' => ['sometimes', 'required', 'date_format:H:i'],
            'languages' => ['sometimes', 'array', 'max:8'],
            'languages.*' => ['string', 'max:16'],
            'looking_for_group' => ['sometimes', 'required', 'boolean'],
            'close_friends' => ['sometimes', 'array', 'max:30'],
            'close_friends.*' => ['integer'],
            'show_visitors' => ['sometimes', 'boolean'],
            'profile_blocks' => ['sometimes', 'array', 'max:'.count(ProfileBlocks::ORDER)],
            'profile_blocks.*' => ['string'],
            'profile_hidden' => ['sometimes', 'array', 'max:'.count(ProfileBlocks::ORDER)],
            'profile_hidden.*' => ['string', Rule::in(ProfileBlocks::ORDER)],
            'notify' => ['sometimes', 'array'],
            'notify_sections' => ['sometimes', 'array'],
            'notify_sections.*' => ['boolean'],
            'notify.likes' => ['sometimes', 'boolean'],
            'notify.comments' => ['sometimes', 'boolean'],
            'notify.mentions' => ['sometimes', 'boolean'],
            'notify.events' => ['sometimes', 'boolean'],
            'notify.playing' => ['sometimes', 'boolean'],
            'notify.deals' => ['sometimes', 'boolean'],
            'notify.admin_digest' => ['sometimes', 'boolean'],
            'notify.site' => ['sometimes', 'boolean'],
            'notify.email' => ['sometimes', 'boolean'],
            'notify.push' => ['sometimes', 'boolean'],
            'mute_words' => ['sometimes', 'array', 'max:20'],
            'mute_words.*' => ['string', 'max:40'],
            'hide_spoilers' => ['sometimes', 'boolean'],
            'background' => ['sometimes', 'string', 'in:'.implode(',', Backgrounds::choices($request->user(), $request->is('api/*')))],
            'background_motion' => ['sometimes', 'boolean'],
            'background_video' => ['sometimes', 'nullable', 'integer'],
            'skin' => ['sometimes', 'string', 'in:'.implode(',', Skins::ALL)],
            'theme' => ['sometimes', 'string', 'in:'.implode(',', Skins::THEMES)],
            'seasonal' => ['sometimes', 'boolean'],
            'network_mode' => ['sometimes', 'string', 'in:'.implode(',', [...array_column(app(NetworkModes::class)->available(), 'id'), NetworkModes::CUSTOM])],
        ]);

        $enabled = app(Locales::class)->enabled();
        $languages = array_values(array_unique(array_filter(
            $data['languages'] ?? [],
            fn (string $code) => in_array($code, $enabled, true),
        )));

        $plugins = app(Plugins::class);
        $patch = [];
        if ($plugins->on('palettes') && array_key_exists('palette', $data)) {
            $patch['palette'] = $data['palette'];
        }
        if ($plugins->on('quiet_hours')) {
            $patch += array_intersect_key($data, array_flip(['quiet_enabled', 'quiet_from', 'quiet_to']));
        }
        if ($plugins->on('spoken_languages') && array_key_exists('languages', $data)) {
            $patch['languages'] = $languages;
        }
        if ($plugins->on('looking_for_group') && array_key_exists('looking_for_group', $data)) {
            $patch['looking_for_group'] = $data['looking_for_group'];
        }
        if (array_key_exists('close_friends', $data)) {
            $friendIds = app(FriendshipService::class)->friendIds($request->user());
            $patch['close_friends'] = array_values(array_intersect(array_map('intval', $data['close_friends']), $friendIds));
        }
        if ($plugins->on('profile_visitors') && array_key_exists('show_visitors', $data)) {
            $patch['show_visitors'] = (bool) $data['show_visitors'];
        }
        if ($plugins->on('profile_order') && array_key_exists('profile_blocks', $data)) {
            $patch['profile_blocks'] = ProfileBlocks::merge($request->user()->pref('profile_blocks'), $data['profile_blocks']);
        }
        if ($plugins->on('profile_order') && array_key_exists('profile_hidden', $data)) {
            $patch['profile_hidden'] = array_values(array_unique($data['profile_hidden']));
        }
        if ($plugins->on('muted_words') && array_key_exists('mute_words', $data)) {
            $patch['mute_words'] = MutedWords::normalize($data['mute_words']);
        }
        if ($plugins->on('spoiler_switch') && array_key_exists('hide_spoilers', $data)) {
            $patch['hide_spoilers'] = (bool) $data['hide_spoilers'];
        }
        if ($plugins->on('notify_switches') && array_key_exists('notify', $data)) {
            $incoming = $data['notify'];
            $notify = [];
            foreach (NotifyPrefs::KEYS as $key) {
                $notify[$key] = array_key_exists($key, $incoming)
                    ? (bool) $incoming[$key]
                    : NotifyPrefs::enabled($request->user(), $key);
            }
            $patch['notify'] = $notify;
            // «Пошта» — один перемикач: він же й листи про активність.
            if (array_key_exists('email', $incoming)) {
                $request->user()->forceFill(['email_social' => (bool) $incoming['email']])->save();
            }
        }
        if ($plugins->on('notify_switches') && array_key_exists('notify_sections', $data)) {
            $patch['notify_sections'] = collect((array) $data['notify_sections'])->only(array_keys(NotifyPrefs::SECTIONS))->map(fn ($on) => (bool) $on)->all();
        }
        if (array_key_exists('seasonal', $data)) {
            $patch['seasonal'] = (bool) $data['seasonal'];
        }
        if (array_key_exists('skin', $data)) {
            $patch['skin'] = $data['skin'];
        }
        if (array_key_exists('theme', $data)) {
            $patch['theme'] = $data['theme'];
        }
        if (array_key_exists('network_mode', $data)) {
            $patch['network_mode'] = $data['network_mode'];
            $patch['simple_start'] = null;
        }
        if (array_key_exists('background', $data)) {
            $patch['background'] = $data['background'];
        }
        if (array_key_exists('background_motion', $data)) {
            $patch['background_motion'] = (bool) $data['background_motion'];
        }
        if (array_key_exists('background_video', $data)) {
            $patch['background_video'] = $this->videoChoice($data['background_video'], $request->user(), $request->is('api/*'));
        }
        $user = $request->user();
        $app = $request->is('api/*');
        $old = $user->pref('web_wallpaper');
        $file = $request->file('background_photo');
        if (! $app && $file) {
            $patch['web_wallpaper'] = $file->store('wallpapers/'.$user->id, 'local');
            abort_unless($patch['web_wallpaper'] !== false, 500);
            $patch['background_video'] = null;
        } elseif (! $app && ($request->boolean('remove_background_photo') || ! empty($patch['background_video']))) {
            $patch['web_wallpaper'] = null;
        }
        Backgrounds::save($user, $patch, $app);
        if ($old && array_key_exists('web_wallpaper', $patch) && $old !== $patch['web_wallpaper'] && str_starts_with($old, 'wallpapers/'.$user->id.'/')) {
            Storage::disk('local')->delete($old);
        }

        Inertia::flash('toast', ['type' => 'success', 'message' => 'Збережено.']);

        return back(fallback: route('appearance.edit'));
    }

    /**
     * Лише фон (застосунок і швидкі перемикачі): сцена, рух і відеофон GameCon+ — без решти форми «Вигляд».
     */
    public function background(Request $request): RedirectResponse|JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'background' => ['sometimes', 'string', 'in:'.implode(',', Backgrounds::choices($user, true))],
            'background_motion' => ['sometimes', 'boolean'],
            'background_video' => ['sometimes', 'nullable', 'integer'],
        ]);
        $patch = [];
        if (array_key_exists('background', $data)) {
            $patch['background'] = $data['background'];
        }
        if (array_key_exists('background_motion', $data)) {
            $patch['background_motion'] = (bool) $data['background_motion'];
        }
        if (array_key_exists('background_video', $data)) {
            $patch['background_video'] = $this->videoChoice($data['background_video'], $user, true);
        }
        Backgrounds::save($user, $patch, true);

        if ($request->expectsJson()) {
            return response()->json(['background' => Backgrounds::for($user->fresh(), true)]);
        }
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Фон збережено.']);

        return back();
    }

    /**
     * Відеофон з бібліотеки адміністрації: новий може обрати лише учасник GameCon+, прибрати свій — будь-хто.
     */
    private function videoChoice(mixed $id, User $user, bool $app): ?int
    {
        if ($id === null || $id === '') {
            return null;
        }
        if (Backgrounds::video($id) === null) {
            throw ValidationException::withMessages(['background_video' => 'Цей відеофон більше недоступний.']);
        }
        if ((int) $id !== (int) Backgrounds::videoId($user, $app) && ! $user->isPlus()) {
            throw ValidationException::withMessages(['background_video' => 'Відеофон доступний з GameCon+.']);
        }

        return (int) $id;
    }

    /** Швидкий перемикач теми (меню облікового запису): лише тема, без решти налаштувань. */
    /** Компактна стрічка: щільніші картки, менші медіа — більше дописів на екрані (сайт і застосунок). */
    public function density(Request $request): JsonResponse
    {
        $data = $request->validate(['compact' => ['required', 'boolean']]);
        $user = $request->user();
        $user->forceFill(['preferences' => [...($user->preferences ?? []), 'feed_compact' => (bool) $data['compact']]])->save();

        return response()->json(['ok' => true, 'compact' => (bool) $data['compact']]);
    }

    /** Улюблена реакція: її ставить подвійний дотик по повідомленню чи допису. Порожньо — подвійний дотик вимкнено. */
    public function reaction(Request $request): JsonResponse
    {
        $data = $request->validate(['emoji' => ['present', 'nullable', 'string', Rule::in(MessageReaction::EMOJI)]]);
        $user = $request->user();
        $user->forceFill(['preferences' => [...($user->preferences ?? []), 'quick_reaction' => (string) $data['emoji']]])->save();

        return response()->json(['ok' => true, 'emoji' => (string) $data['emoji']]);
    }

    /** Падаючий сніг новорічного сезону: окремо від решти святкових прикрас. */
    public function snow(Request $request): RedirectResponse|JsonResponse
    {
        $data = $request->validate(['snow' => ['required', 'boolean']]);
        $user = $request->user();
        $user->forceFill(['preferences' => [...($user->preferences ?? []), 'snow' => (bool) $data['snow']]])->save();

        return $request->expectsJson() ? response()->json(['ok' => true, 'snow' => (bool) $data['snow']]) : back();
    }

    /**
     * Режим «Простий» (№280): крупніший текст і кнопки, підписи під іконками, без анімацій і
     * другорядних прикрас — для тих, кому так зручніше (сайт і застосунок).
     */
    public function simple(Request $request): JsonResponse
    {
        $data = $request->validate(['simple' => ['required', 'boolean']]);
        $user = $request->user();
        $user->forceFill(['preferences' => [...($user->preferences ?? []), 'simple_ui' => (bool) $data['simple']]])->save();

        return response()->json(['ok' => true, 'simple' => (bool) $data['simple']]);
    }

    /** Свій акцентний колір (№296): кнопки, активні пункти й посилання; null — колір стилю. */
    public function accent(Request $request): JsonResponse
    {
        $data = $request->validate(['color' => ['present', 'nullable', 'string', 'regex:/^#[0-9a-fA-F]{6}$/']]);
        $user = $request->user();
        $color = $data['color'] !== null ? strtolower($data['color']) : null;
        $user->forceFill(['preferences' => [...($user->preferences ?? []), 'accent' => $color]])->save();

        return response()->json(['ok' => true, 'accent' => $color]);
    }

    public function theme(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'theme' => ['required', 'string', 'in:'.implode(',', Skins::THEMES)],
            'dark_from' => ['sometimes', 'date_format:H:i'],
            'dark_to' => ['sometimes', 'date_format:H:i'],
        ]);
        $request->user()->mergePref(array_filter([
            'theme' => $data['theme'],
            'dark_from' => $data['dark_from'] ?? null,
            'dark_to' => $data['dark_to'] ?? null,
        ], fn ($v) => $v !== null));

        return back();
    }

    /** Швидка зміна режиму соцмережі (застосунок: Налаштування → Вигляд). */
    public function mode(Request $request): RedirectResponse
    {
        $modes = app(NetworkModes::class);
        $data = $request->validate(['mode' => ['required', 'string', 'in:'.implode(',', [...array_column($modes->available(), 'id'), NetworkModes::CUSTOM])]]);
        // «Свій» ще не зібрано — нічого обрати; лишаємо поточний.
        if ($data['mode'] === NetworkModes::CUSTOM && ! $modes->hasCustom($request->user())) {
            return back();
        }
        $modes->choose($request->user(), $data['mode']);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Режим змінено.']);

        return back();
    }
}
