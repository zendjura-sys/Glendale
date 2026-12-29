<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Fun\MemoriesController;
use App\Http\Controllers\NewcomerController;
use App\Http\Controllers\Settings\NavigationController;
use App\Http\Controllers\StatusPageController;
use App\Models\User;
use App\Services\Alerts\AirAlertService;
use App\Services\Auth\GcId;
use App\Services\Engagement\Streaks;
use App\Services\Media\ImageThumbs;
use App\Services\Moderation\ContentFilter;
use App\Services\Notify\NotifySounds;
use App\Services\Wrapped\YearInReview;
use App\Support\AndroidCarousel;
use App\Support\AndroidIcon;
use App\Support\Backgrounds;
use App\Support\ColorVision;
use App\Support\LiveCast\StreamerMode;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use App\Support\Onboarding;
use App\Support\Plugins\Plugins;
use App\Support\Seasons;
use App\Support\Settings\SiteSettings;
use App\Support\Skins;
use App\Support\TeenMode;
use App\Support\TrustLevel;
use Closure;

class AccountPresenter
{
    /**
     * Додаткова картка профілю. Її збій — у журнал, а не «Server Error» замість входу:
     * 23.12.2026 хибний запит рівня довіри не пускав у застосунок усіх, крім команди сайту.
     *
     * @template T
     *
     * @param  Closure(): T  $value
     * @param  T|null  $default
     * @return T|null
     */
    private static function extra(Closure $value, mixed $default = null): mixed
    {
        return rescue($value, $default);
    }

    /**
     * Повний профіль власника токена.
     *
     * @return array<string, mixed>
     */
    public static function make(User $user): array
    {
        $modes = app(NetworkModes::class);
        $modules = $modes->modulesFor($user);
        $plugins = $modes->pluginsFor($user);

        return [
            'id' => $user->id,
            'username' => $user->username,
            'name' => $user->name,
            'first_name' => $user->first_name,
            'last_name' => $user->last_name,
            'email' => $user->email,
            // Підтвердження пошти (Адмінка → Налаштування): без нього застосунок показує екран «Підтвердіть пошту».
            'email_verified' => $user->hasVerifiedEmail(),
            'email_verification_required' => (bool) app(SiteSettings::class)->get('email_verification'),
            'avatar_url' => $user->avatar_url,
            'cover_url' => $user->cover_url,
            'is_online' => $user->is_online,
            // Свій мережевий статус і кому «Невидимий» однаково показує онлайн.
            'presence_choice' => $user->pref('presence', 'online'),
            'paused_until' => $user->pausedUntil(),
            'invisible_except' => $user->pref('invisible_except', 'nobody'),
            'is_verified' => $user->is_verified,
            'status' => $user->statusExpired() ? null : $user->status,
            'status_emoji' => $user->statusExpired() ? null : $user->status_emoji,
            'status_until' => $user->statusExpired() ? null : $user->status_until?->toIso8601String(),
            'about' => $user->about,
            'city' => $user->city,
            'birthday' => $user->birthday?->toDateString(),
            'gender' => $user->gender,
            'website' => $user->website,
            'is_private' => $user->is_private,
            'message_privacy' => $user->message_privacy,
            'call_privacy' => $user->pref('call_privacy', 'everyone'),
            'group_add' => $user->pref('group_add', 'friends'),
            'role' => $user->role,
            // Як на сайті: панель і меню лише з розділів поточного режиму («Геймер», «Класика»…).
            'nav_tabs' => array_values(array_intersect(app(ModuleManager::class)->navTabsFor($user), $modes->modulesFor($user))),
            'header_tabs' => NavigationController::headerTabs($user, $modes->modulesFor($user)),
            'menu_order' => NavigationController::menuOrder($user),
            'modules' => $modules,
            'android_carousel' => AndroidCarousel::visible($modules, $plugins),
            'android_icon' => AndroidIcon::selected(),
            'network_mode' => $modes->for($user)['id'],
            // Чи людина вже обрала, що бачити (інакше застосунок покаже крок «Для чого тобі GameCon?»).
            'network_chosen' => $user->pref('network_mode') !== null,
            'network' => $modes->choice($user),
            'mode_switch' => $modes->switcher($user),
            // GC ID: єдиний акаунт — картка в налаштуваннях застосунку, годинника й ПК.
            'gcid' => app(GcId::class)->summary($user),
            // Підписка: на шляху новачка — після шостого дня.
            'plus_open' => $modes->plusOpen($user),
            'mode_look' => $modes->lookFor($user),
            // Перемикачі, що діють одразу (сайт і застосунок однаково).
            'prefs' => [
                'notify_sound' => (string) $user->pref('notify_sound', 'soft'),
                'notify_sounds' => NotifySounds::for($user),
                'notify_sound_file' => NotifySounds::file($user),
                'streamer_mode' => (bool) $user->pref('streamer_mode', false),
                'streamer_mode_auto' => $user->pref('streamer_mode_auto', true) !== false,
                'streamer_mode_active' => StreamerMode::active($user),
                'data_saver' => (bool) $user->pref('data_saver', false),
                'data_saver_auto' => (bool) $user->pref('data_saver_auto', true),
                'night_feed' => (bool) $user->pref('night_feed', true),
                'color_vision' => ColorVision::for($user),
                'hide_profanity' => (bool) $user->pref('hide_profanity', false),
            ],
            // Легкі копії картинок: розширення файлів (mobile/lib/thumb.dart).
            'thumb_ext' => ImageThumbs::extension(),
            // Перші кроки новачка, як на сайті: 'phone' | 'mode' | 'interests' | null.
            'onboarding' => app(Onboarding::class)->step($user),
            // Сезонні прикраси (Новий рік, Хелловін…) — той самий сезон, що бачить людина на сайті.
            'season' => app(Seasons::class)->for($user),
            // Функції-плагіни, які застосунок показує так само, як сайт (напр. пошук GIF у новому записі).
            // Усі плагіни (з урахуванням режиму людини): застосунок ховає вимкнене за тими самими ключами, що й сайт.
            'plugins' => $plugins,
            // Кнопки ШІ в чаті застосунку (ШІ-редактор у полі вводу, «Підсумок від ШІ» в меню бесіди).
            'ai' => array_intersect_key($plugins, array_flip(['ai_writer', 'ai_summary'])),
            // Рік «Підсумків року», коли їхній сезон (грудень — січень): банер у стрічці застосунку.
            'wrapped' => app(Plugins::class)->on('wrapped') ? app(YearInReview::class)->season() : null,
            'modes' => array_map(fn (array $mode) => ['id' => $mode['id'], 'name' => $mode['name'], 'description' => $mode['description'], 'icon' => $mode['icon']], $modes->available()),
            // Тема, як на сайті: system (як на пристрої), dark або light.
            'theme' => Skins::theme($user),
            'theme_schedule' => Skins::schedule($user),
            'two_factor' => $user->hasEnabledTwoFactorAuthentication(),
            // Коди відновлення людина вмикає сама; без згоди їх немає.
            'two_factor_codes' => $user->hasEnabledTwoFactorAuthentication() && $user->hasRecoveryCodes(),
            'two_factor_pending' => $user->two_factor_secret !== null && ! $user->hasEnabledTwoFactorAuthentication(),
            'discord' => filled($user->discord_id),
            'discord_username' => $user->discord_username,
            'google' => filled($user->google_id),
            // Застосунок ховає мат зірочками сам, якщо людина це ввімкнула.
            'profanity_mask' => TeenMode::hidesProfanity($user) ? app(ContentFilter::class)->clientPattern() : null,
            'teen_mode' => TeenMode::state($user),
            'trust' => self::extra(fn () => TrustLevel::state($user)),
            // Активний збій зі сторінки статусу — застосунок показує банер.
            'incident' => self::extra(fn () => StatusPageController::banner()),
            'streak' => self::extra(fn () => app(Streaks::class)->state($user)),
            'memories' => self::extra(fn () => MemoriesController::count($user), 0),
            'event_frame' => self::extra(fn () => MemoriesController::frameState($user)),
            'home_widgets' => MemoriesController::widgets($user),
            'home_layout' => MemoriesController::layout($user),
            'lobby_categories' => MemoriesController::categories($user),
            'feed_compact' => (bool) $user->pref('feed_compact'),
            // Реакція на подвійний дотик; порожньо — вимкнено.
            'quick_reaction' => (string) $user->pref('quick_reaction', '❤️'),
            'simple_ui' => (bool) $user->pref('simple_ui'),
            'tour_pending' => NewcomerController::tourPending($user),
            'accent' => is_string($user->pref('accent')) ? $user->pref('accent') : null,
            // Мапа тривог: лише для людей з України (IP, профіль чи обрана область).
            'air_alerts' => self::extra(fn () => app(AirAlertService::class)->isAvailableFor(request(), $user), false),
            // «Показувати, що я слухаю»: одне налаштування для сайту й застосунку.
            'show_listening' => $user->showsListening(),
            'morning_digest' => $user->wantsDigest(),
            'news_email' => $user->pref('news_email', false) === true,
            // Фон (Налаштування → Вигляд) і фірмовий фон з Адмінка → Дизайн — застосунок малює їх так само, як сайт.
            'background' => [
                ...Backgrounds::for($user, true),
                'presets' => Backgrounds::presets(),
                'collection' => Backgrounds::collection($user),
                'image' => Backgrounds::image(),
                // Бібліотека відеофонів GameCon+ (Адмінка → Дизайн).
                'videos' => Backgrounds::videos(),
            ],
        ];
    }
}
