<?php

namespace App\Support;

use App\Http\Controllers\Settings\NavigationController;
use App\Jobs\DropOldWallpaper;
use App\Models\User;
use App\Models\VideoBackground;
use App\Services\Chat\ChatSounds;
use App\Services\Notify\NotifySounds;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Facades\Cache;

/**
 * «Повернути типові» у розділах налаштувань (T86): єдине місце з типовими значеннями для сайту, застосунку й ПК.
 * Розділ скидає лише своє. Приватності, безпеки, пошти, підписок, батьківського контролю й набраних людиною
 * списків (заглушені слова, ключові слова, близькі друзі) тут немає й не має бути.
 */
class SettingsDefaults
{
    public const SECTIONS = ['appearance', 'navigation', 'notifications', 'feed', 'pc'];

    /** Скільки хвилин сервер пам’ятає попередній вибір для «Повернути». */
    private const UNDO_MINUTES = 5;

    /** Нижня панель, яку бачить людина без свого вибору (сайт — defaultDock, застосунок — defaultNav). */
    private const NAV = ['feed', 'messages', 'friends', 'events'];

    private const THEMES = ['system' => 'Як на пристрої', 'dark' => 'Темна', 'light' => 'Світла', 'schedule' => 'За розкладом'];

    private const SKINS = ['gamecon' => 'GameCon', 'flat' => 'Плаский', 'hero' => 'Hero', 'material' => 'Material', 'flex' => 'Flex'];

    private const SCENES = ['custom' => 'Фірмовий', 'dune' => 'Дюна', 'aurora' => 'Аврора', 'night' => 'Зоряна ніч', 'ocean' => 'Океан', 'mesh' => 'Туман', 'none' => 'Без фону'];

    private const VISION = ['none' => 'Звичайні кольори', 'protanopia' => 'Протанопія', 'deuteranopia' => 'Дейтеранопія', 'tritanopia' => 'Тританопія'];

    private const SOUNDS = ['off' => 'Без звуку', 'soft' => 'М’який', 'pixel' => 'Піксель', 'arcade' => 'Аркада', 'drop' => 'Крапля', 'default' => 'Як загальний', 'custom' => 'Свій звук'];

    private const SOUND_CATEGORIES = ['game' => 'Друг у грі, паті, ігровий вечір', 'family' => 'Сім’я: події, зміни, звіти', 'call' => 'Дзвінки й пропущені'];

    private const NOTIFY = [
        'likes' => 'Вподобання', 'comments' => 'Коментарі', 'mentions' => 'Згадки', 'events' => 'Події', 'playing' => 'Друзі в грі',
        'deals' => 'Роздачі й знижки', 'site' => 'На сайті', 'push' => 'Push', 'admin_digest' => 'Щоденне зведення для адміністраторів',
    ];

    public function __construct(private readonly Plugins $plugins, private readonly ModuleManager $modules) {}

    /**
     * Що зміниться, якщо повернути типові. Порожньо — усе й так типове.
     *
     * @return list<array{label: string, from: string, to: string}>
     */
    public function changes(User $user, string $section, bool $app): array
    {
        return array_values(array_filter(match ($section) {
            'appearance' => $this->appearance($user, $app),
            'navigation' => $this->navigation($user, $app),
            'notifications' => $this->notifications($user),
            'feed' => $this->feed($user),
            default => [$this->vision($user), $this->order($user)],
        }));
    }

    /** Повертає типові й запам’ятовує попередній вибір, щоб кілька хвилин його можна було повернути. */
    public function reset(User $user, string $section, bool $app): void
    {
        $prefs = $user->preferences ?? [];
        $keys = $this->keys($section, $app);
        Cache::put($this->undoKey($user, $section, $app), [
            'prefs' => array_intersect_key($prefs, array_flip($keys)),
            'nav_tabs' => $section === 'navigation' ? $user->nav_tabs : null,
        ], now()->addMinutes(self::UNDO_MINUTES));

        $next = array_diff_key($prefs, array_flip($keys));
        if ($section === 'appearance') {
            // Сайт і застосунок мають кожен свій фон: скидання тут не чіпає вибору там.
            $scene = array_flip(['background', 'background_motion', 'background_video']);
            $next['app_background'] = $app ? [] : ($prefs['app_background'] ?? array_intersect_key($prefs, $scene));
        }
        if ($section === 'notifications') {
            // Листи — окрема згода: їхній перемикач лишається, як був.
            $next['notify'] = array_intersect_key((array) ($prefs['notify'] ?? []), ['email' => true]);
            // Файл свого звуку теж лишається: його можна обрати знову.
        }
        $user->preferences = $next;
        if ($section === 'navigation') {
            $user->nav_tabs = null;
        }
        $user->save();

        $photo = $prefs['web_wallpaper'] ?? null;
        if (is_string($photo) && ! array_key_exists('web_wallpaper', $next)) {
            DropOldWallpaper::dispatch($user->id, $photo)->delay(now()->addMinutes(self::UNDO_MINUTES + 1));
        }
    }

    /** «Повернути» одразу після скидання: false — уже пізно. */
    public function restore(User $user, string $section, bool $app): bool
    {
        $saved = Cache::pull($this->undoKey($user, $section, $app));
        if (! is_array($saved)) {
            return false;
        }
        $user->preferences = [...array_diff_key($user->preferences ?? [], array_flip($this->keys($section, $app))), ...$saved['prefs']];
        if ($section === 'navigation') {
            $user->nav_tabs = $saved['nav_tabs'];
        }
        $user->save();

        return true;
    }

    /** Чи може людина ще повернути свою картинку фону (тоді файл не чіпаємо). */
    public function remembers(User $user, string $photo): bool
    {
        $saved = Cache::get($this->undoKey($user, 'appearance', false));

        return is_array($saved) && ($saved['prefs']['web_wallpaper'] ?? null) === $photo;
    }

    /**
     * Ключі розділу в `users.preferences` — лише їх і можна скинути чи повернути.
     *
     * @return list<string>
     */
    private function keys(string $section, bool $app): array
    {
        return match ($section) {
            'appearance' => [
                'theme', 'dark_from', 'dark_to', 'palette', 'accent', 'seasonal', 'snow', 'quick_reaction', 'data_saver', 'data_saver_auto',
                'color_vision', 'simple_ui', 'app_background', ...($app ? [] : ['skin', 'background', 'background_motion', 'background_video', 'web_wallpaper']),
            ],
            'navigation' => ['menu_order', ...($app ? [] : ['header_tabs'])],
            'notifications' => ['pause_until', 'notify', 'notify_sections', 'quiet_enabled', 'quiet_from', 'quiet_to', 'notify_sound', NotifySounds::PREF, ChatSounds::PREF, 'morning_digest'],
            'feed' => ['hide_spoilers', 'hide_profanity', 'night_feed'],
            default => ['color_vision', 'menu_order'],
        };
    }

    private function undoKey(User $user, string $section, bool $app): string
    {
        return 'settings-undo:'.$user->id.':'.$section.($app ? ':app' : '');
    }

    /** @return list<array{label: string, from: string, to: string}|null> */
    private function appearance(User $user, bool $app): array
    {
        $theme = Skins::theme($user);
        $schedule = Skins::schedule($user);
        $background = Backgrounds::for($user, $app);
        $accent = $user->pref('accent');
        $reaction = (string) $user->pref('quick_reaction', '❤️');
        $video = Backgrounds::videoId($user, $app);
        $wallpapers = array_merge(self::SCENES, ...array_values(Backgrounds::COLLECTION));
        $default = Backgrounds::defaultPreset();
        $palettes = array_column(Palette::all(), 'name', 'id');

        return [
            $this->row('Тема', self::THEMES[$theme], self::THEMES['system']),
            $theme === 'schedule' ? $this->row('Темна тема за розкладом', $schedule['from'].'–'.$schedule['to'], '19:00–07:00') : null,
            $app ? null : $this->row('Стиль інтерфейсу', self::SKINS[Skins::for($user)], self::SKINS[Skins::DEFAULT]),
            $this->plugins->on('palettes') ? $this->row('Палітра', $palettes[$user->palette()], $palettes[Palette::DEFAULT]) : null,
            $this->row('Акцентний колір', is_string($accent) ? $accent : 'Колір стилю', 'Колір стилю'),
            $this->row('Фон', $wallpapers[$background['preset']] ?? $background['preset'], $wallpapers[$default]),
            isset($background['photo']) ? $this->row('Своє фото на фоні', 'Є', 'Немає') : null,
            $video === null ? null : $this->row('Відеофон', VideoBackground::query()->find((int) $video)->title ?? 'Є', 'Немає'),
            $this->toggle('Рухомий фон', $background['motion'], true),
            $this->toggle('Святкові прикраси', $user->pref('seasonal') !== false, true),
            $this->toggle('Падаючий сніг', $user->pref('snow') !== false, true),
            $this->row('Реакція подвійним дотиком', $reaction === '' ? 'Вимкнено' : $reaction, '❤️'),
            $this->toggle('Економія трафіку', (bool) $user->pref('data_saver', false), false),
            $this->toggle('Економія сама в мобільній мережі', (bool) $user->pref('data_saver_auto', true), true),
            $this->vision($user),
            $this->toggle('Простий режим', (bool) $user->pref('simple_ui', false), false),
        ];
    }

    /** @return list<array{label: string, from: string, to: string}|null> */
    private function navigation(User $user, bool $app): array
    {
        $names = array_column($this->modules->navigation(), 'label', 'key');
        $list = fn (array $keys): string => implode(', ', array_values(array_filter(array_map(fn ($key) => $names[$key] ?? null, $keys))));
        // Сайт і застосунок «як було» записують свій типовий набір явно — це теж типове.
        $standard = array_values(array_intersect(self::NAV, array_keys($names)));
        $tabs = $user->nav_tabs;
        $header = $user->pref('header_tabs');

        return [
            is_array($tabs) && $tabs !== User::DEFAULT_NAV ? $this->row('Нижня панель', $list($tabs), $list($standard)) : null,
            $this->order($user),
            ! $app && is_array($header) && $header !== [] ? $this->row('Шапка (ПК і планшет)', $list($header), $list(NavigationController::DEFAULT_HEADER)) : null,
        ];
    }

    /** @return list<array{label: string, from: string, to: string}|null> */
    private function notifications(User $user): array
    {
        $rows = [];
        if ($this->plugins->on('notify_switches')) {
            foreach (array_intersect_key(NotifyPrefs::for($user), self::NOTIFY) as $key => $on) {
                $rows[] = $this->toggle(self::NOTIFY[$key], $on, true);
            }
            foreach (NotifyPrefs::sections($user) as $key => $on) {
                $rows[] = $this->toggle(NotifyPrefs::SECTIONS[$key], $on, true);
            }
        }
        if ($this->plugins->on('quiet_hours')) {
            $on = (bool) $user->pref('quiet_enabled');
            $rows[] = $this->toggle('Не турбувати вночі', $on, false);
            $rows[] = $this->row('Тихі години', $user->pref('quiet_from', '23:00').'–'.$user->pref('quiet_to', '08:00'), '23:00–08:00');
        }
        $sound = (string) $user->pref('notify_sound', 'soft');
        $rows[] = $this->row('Звук сповіщень', self::SOUNDS[$sound] ?? self::SOUNDS['soft'], self::SOUNDS['soft']);
        foreach (NotifySounds::for($user) as $category => $value) {
            $rows[] = $this->row(self::SOUND_CATEGORIES[$category], self::SOUNDS[$value], self::SOUNDS['default']);
        }
        $rows[] = $this->toggle('Ранковий дайджест', $user->wantsDigest(), true);

        return $rows;
    }

    /** @return list<array{label: string, from: string, to: string}|null> */
    private function feed(User $user): array
    {
        return [
            $this->plugins->on('spoiler_switch') ? $this->toggle('Ховати спойлери', (bool) $user->pref('hide_spoilers'), false) : null,
            // Підлітковий режим ховає мат сам, незалежно від цього перемикача.
            $this->toggle('Приховувати мат зірочками', (bool) $user->pref('hide_profanity', false), false),
            $this->toggle('Нічна стрічка', $user->pref('night_feed', true) !== false, true),
        ];
    }

    /** @return array{label: string, from: string, to: string}|null */
    private function vision(User $user): ?array
    {
        return $this->row('Режим для дальтоників', self::VISION[ColorVision::for($user)], self::VISION['none']);
    }

    /** @return array{label: string, from: string, to: string}|null */
    private function order(User $user): ?array
    {
        return NavigationController::menuOrder($user) === [] ? null : $this->row('Порядок розділів', 'Свій', 'Типовий');
    }

    /** @return array{label: string, from: string, to: string}|null */
    private function toggle(string $label, bool $now, bool $default): ?array
    {
        return $this->row($label, $now ? 'Увімкнено' : 'Вимкнено', $default ? 'Увімкнено' : 'Вимкнено');
    }

    /** @return array{label: string, from: string, to: string}|null */
    private function row(string $label, string $from, string $to): ?array
    {
        return $from === $to ? null : ['label' => $label, 'from' => $from, 'to' => $to];
    }
}
