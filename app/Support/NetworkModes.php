<?php

namespace App\Support;

use App\Models\User;
use App\Services\Growth\Experiments;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;

/**
 * Режими соцмережі («Геймер», «Класика», «Пригоди»…): яку частину сайту бачить людина.
 * Режим лише ховає зайве в інтерфейсі — меню, віджети, кнопки. Вимкнене адміністратором
 * для всього сайту лишається вимкненим у будь-якому режимі. Набір режимів налаштовується
 * в Адмінка → Режими й зберігається в налаштуваннях сайту (network_modes).
 *
 * @phpstan-type Mode array{id: string, name: string, description: string, icon: string, enabled: bool, builtin: bool, modules: list<string>, plugins_off: list<string>, features: array<string, bool>, look: array{theme: string, motion: bool}}
 */
class NetworkModes
{
    public const SETTING = 'network_modes';

    /** Окремі можливості інтерфейсу, які не є модулями чи плагінами. */
    public const FEATURES = ['stories', 'live', 'playing'];

    /** Значки режимів (Lucide), з яких можна обирати в адмінці. */
    public const ICONS = ['gamepad-2', 'sparkles', 'compass', 'clapperboard', 'feather', 'layers', 'music-2', 'users-round', 'swords', 'heart'];

    private const GAMING = ['servers', 'games', 'clans', 'quests', 'moments', 'party', 'families'];

    /** Свій режим людини («Мій GameCon»): розділи з обраних цілей + додаткові функції. */
    public const CUSTOM = 'custom';

    /** Цілі, з яких людина збирає свій GameCon (Адмінка → Режими може їх змінити). */
    public const GOALS_SETTING = 'network_goals';

    /**
     * Залежності: розділ без цих не має сенсу (сім’я без чатів і голосу) — вони вмикаються самі.
     */
    public const DEPENDS = [
        'families' => ['messages', 'events'],
        'clans' => ['messages'],
        'party' => ['messages', 'people'],
        'communities' => ['messages'],
        'discussions' => ['communities'],
    ];

    /** Вигляд режиму: тема (auto, dark, light) і чи є анімації. «Кіноман» темніший, «Мінімал» без анімацій. */
    public const LOOKS = ['cinema' => ['theme' => 'dark', 'motion' => true], 'minimal' => ['theme' => 'auto', 'motion' => false]];

    public const THEMES = ['auto', 'dark', 'light'];

    /** Модулі, додані після появи режимів: у збережених раніше режимах їх ще не було. */
    private const ADDED_LATER = ['phone'];

    /** T6. «Простий старт»: стільки днів новачок бачить лише головне й один вибраний розділ. */
    public const SIMPLE_DAYS = 7;

    /**
     * Дрібні функції, які людина може прибрати у своєму вигляді («Зібрати свій»).
     */
    public const OWN_PLUGINS = ['home_widgets', 'streaks', 'memories', 'my_week', 'day_recap', 'missed_recap', 'players_map'];

    /** Розділи, з яких новачок вибирає один, — у порядку показу. */
    private const SIMPLE_SECTIONS = ['music', 'families', 'communities', 'party', 'servers', 'photos', 'clans', 'events', 'cinema', 'moments'];

    /** @var array{0: mixed, 1: array{default: string, modes: list<Mode>}}|null */
    private ?array $parsed = null;

    public function __construct(
        private readonly SiteSettings $settings,
        private readonly ModuleManager $modules,
        private readonly Plugins $plugins,
        private readonly ModeRules $rules,
    ) {}

    /**
     * Типові режими (з них починається сайт і до них повертає «Скинути»).
     *
     * @return list<Mode>
     */
    public function presets(): array
    {
        $all = $this->moduleKeys();
        $without = fn (array $hide): array => array_values(array_diff($all, $hide));
        $mode = fn (string $id, string $name, string $description, string $icon, array $modules, array $features) => [
            'id' => $id,
            'name' => $name,
            'description' => $description,
            'icon' => $icon,
            'enabled' => true,
            'builtin' => true,
            'modules' => $modules,
            'plugins_off' => [],
            'features' => array_replace(array_fill_keys(self::FEATURES, true), $features),
        ];

        // Через normalize(): ті самі правила, що й для збережених режимів.
        return array_values(array_filter(array_map(fn (array $item) => $this->normalize($item), [
            $mode('all', 'Усе включено', 'Усе, що вміє GameCon: ігри, кіно, музика, спільноти й історії.', 'layers', $all, []),
            $mode('gamer', 'Геймер', 'Ігри, сервери, клани, пошук паті, завдання й моменти. Без історій і кіно — лише гра.', 'gamepad-2', $without(['cinema']), ['stories' => false]),
            $mode('classic', 'Класика', 'Звична соцмережа: друзі, повідомлення, музика, фото, спільноти й події. Без кіно, ігрових розділів і моментів.', 'sparkles', $without(['cinema', ...self::GAMING]), ['live' => false, 'playing' => false]),
            $mode('adventure', 'Пригоди', 'Музика, кіно, фото, спільноти й події. Без ігрових розділів.', 'compass', $without(self::GAMING), ['live' => false, 'playing' => false]),
            $mode('cinema', 'Кіноман', 'Кіно й перегляд разом, музика, фото та спільноти.', 'clapperboard', $without([...self::GAMING, 'events']), ['live' => false, 'playing' => false]),
            $mode('minimal', 'Мінімал', 'Лише головне: стрічка, друзі, повідомлення, фото й спільноти.', 'feather', ['profile', 'feed', 'friends', 'people', 'messages', 'communities', 'photos'], ['live' => false, 'playing' => false, 'stories' => false]),
        ])));
    }

    /**
     * @return array{default: string, modes: list<Mode>}
     */
    public function config(): array
    {
        $stored = $this->settings->get(self::SETTING);
        // Режими питають десятки разів за запит — розбираємо налаштування один раз, доки їх не змінили.
        if ($this->parsed !== null && $this->parsed[0] === $stored) {
            return $this->parsed[1];
        }
        $config = $this->parse($stored);
        $this->parsed = [$stored, $config];

        return $config;
    }

    /**
     * @return array{default: string, modes: list<Mode>}
     */
    private function parse(mixed $stored): array
    {
        $modes = is_array($stored) && is_array($stored['modes'] ?? null)
            ? array_values(array_filter(array_map(fn ($mode) => $this->normalize($mode), $stored['modes'])))
            : $this->presets();
        // Модулі, що з’явилися після збереження режимів (напр. «Телефон»), видно в усіх режимах,
        // доки адміністратор сам не прибере їх із режиму.
        if (is_array($stored) && is_array($stored['modes'] ?? null)) {
            $known = is_array($stored['known_modules'] ?? null) ? $stored['known_modules'] : array_diff($this->moduleKeys(), self::ADDED_LATER);
            $new = array_values(array_diff($this->moduleKeys(), $known));
            foreach ($modes as $i => $mode) {
                $modes[$i]['modules'] = array_values(array_intersect($this->moduleKeys(), array_unique([...$mode['modules'], ...$new])));
            }
        }
        if ($modes === []) {
            $modes = $this->presets();
        }
        $default = is_array($stored) && is_string($stored['default'] ?? null) ? $stored['default'] : 'all';
        $enabled = array_column(array_filter($modes, fn (array $mode) => $mode['enabled']), 'id');

        return [
            'default' => in_array($default, $enabled, true) ? $default : ($enabled[0] ?? $modes[0]['id']),
            'modes' => $modes,
        ];
    }

    /**
     * @param  array{default: string, modes: list<array<string, mixed>>}  $config
     */
    public function save(array $config): void
    {
        $modes = array_values(array_filter(array_map(fn ($mode) => $this->normalize($mode), $config['modes'])));
        $this->settings->put([self::SETTING => ['default' => $config['default'], 'modes' => $modes, 'known_modules' => $this->moduleKeys()]]);
        $this->modules->flush();
    }

    /**
     * Режими, які людина може обрати.
     *
     * @return list<Mode>
     */
    public function available(): array
    {
        return array_values(array_filter($this->config()['modes'], fn (array $mode) => $mode['enabled']));
    }

    /**
     * Режим людини: її вибір, якщо він ще доступний, інакше типовий.
     *
     * @return Mode
     */
    public function for(?User $user): array
    {
        $config = $this->config();
        // Режим за обставинами (ручне перемикання, правила, пристрій) — поверх вибору людини.
        $id = $user === null ? null : ($this->rules->resolve($user)['id'] ?? $user->pref('network_mode'));
        // A/B-тест пресета: новачок, що ще не обрав режим, бачить свій варіант замість типового.
        if ($user !== null && $id === null) {
            $id = app(Experiments::class)->variant('default_mode', $user);
        }
        if ($user !== null && $id === self::CUSTOM && $this->hasCustom($user)) {
            return $this->withExtras($this->customMode($user), $user);
        }
        $picked = null;
        foreach ($config['modes'] as $mode) {
            if ($mode['enabled'] && $mode['id'] === $id) {
                $picked = $mode;
                break;
            }
        }
        if ($picked === null) {
            foreach ($config['modes'] as $mode) {
                if ($mode['id'] === $config['default']) {
                    $picked = $mode;
                    break;
                }
            }
        }
        $picked ??= $config['modes'][0];

        return $user === null ? $picked : $this->withExtras($this->simplify($picked, $user), $user);
    }

    /**
     * Шлях новачка: з режиму лишається те, що вже відкрилося, і вибраний розділ. Додане людиною — поверх.
     *
     * @param  Mode  $mode
     * @return Mode
     */
    private function simplify(array $mode, User $user): array
    {
        $simple = $this->simple($user);
        if ($simple === null) {
            return $mode;
        }
        $open = [];
        foreach ($this->pathDays() as $day => $keys) {
            if ($day <= $simple['day']) {
                $open = [...$open, ...$keys];
            }
        }
        $modules = array_intersect($mode['modules'], $open);
        // Перший день є завжди, навіть якщо режим за обставинами його ховає: інакше новачкові нема чого показати.
        $first = array_intersect($this->pathDays()[1], $this->moduleKeys());
        $mode['modules'] = array_values(array_unique([...$first, ...array_filter([$simple['section']]), ...$modules]));
        foreach (self::FEATURES as $feature) {
            $mode['features'][$feature] = $mode['features'][$feature] && in_array('feature:'.$feature, $open, true);
        }

        return $mode;
    }

    /**
     * Розклад шляху: день → ключі. Розділи, яких у config/start_path.php немає, — в останній день.
     *
     * @return array<int, list<string>>
     */
    public function pathDays(): array
    {
        $days = [];
        $known = [];
        for ($day = 1; $day <= self::SIMPLE_DAYS; $day++) {
            $days[$day] = array_values(array_filter((array) config("start_path.days.{$day}", []), 'is_string'));
            $known = [...$known, ...$days[$day]];
        }
        $all = [...array_filter($this->moduleKeys(), fn (string $key) => ! $this->isCore($key)), ...array_map(fn (string $f) => 'feature:'.$f, self::FEATURES)];
        $days[self::SIMPLE_DAYS] = [...$days[self::SIMPLE_DAYS], ...array_values(array_diff($all, $known))];

        return $days;
    }

    /**
     * Чи діє шлях новачка, який сьогодні день і доки. Є лише в тих, хто вибрав його після реєстрації, — інших не торкається.
     *
     * @return array{section: string|null, until: string, day: int}|null
     */
    public function simple(User $user): ?array
    {
        $raw = $user->pref('simple_start');
        if (! is_array($raw) || ! is_string($raw['until'] ?? null) || CarbonImmutable::parse($raw['until'])->isPast()) {
            return null;
        }
        // Дні рахуємо за календарем: новий розділ відкривається зранку, а не рівно через добу.
        $first = CarbonImmutable::parse($raw['until'])->setTimezone(ModeRules::TZ)->subDays(self::SIMPLE_DAYS)->startOfDay();
        $today = CarbonImmutable::now(ModeRules::TZ)->startOfDay();
        $day = max(1, min(self::SIMPLE_DAYS, (int) round($first->diffInDays($today)) + 1));

        return ['section' => is_string($raw['section'] ?? null) ? $raw['section'] : null, 'until' => $raw['until'], 'day' => $day];
    }

    /** Шлях новачка пропонуємо лише новим акаунтам. */
    public function simpleOffered(User $user): bool
    {
        return $user->pref('onboarded') === false || $user->created_at?->gt(now()->subDays(self::SIMPLE_DAYS)) === true;
    }

    public function startSimple(User $user, ?string $section, ?string $mode = null): void
    {
        $mode ??= $this->for($user)['id'];
        $user->mergePref(['network_mode' => $mode, 'simple_start' => ['section' => $section, 'until' => now()->addDays(self::SIMPLE_DAYS)->toIso8601String()]]);
        $this->modules->flush();
    }

    /** «Відкрити все»: решта розділів режиму — одразу. */
    public function showAll(User $user): void
    {
        $user->mergePref(['simple_start' => null]);
        $this->modules->flush();
    }

    /** Підписка GameCon+: на шляху новачка — лише після шостого дня. Хто вже має GameCon+, не обмежений. */
    public function plusOpen(?User $user): bool
    {
        $simple = $user === null ? null : $this->simple($user);

        return $simple === null || $simple['day'] >= (int) config('start_path.plus_day', self::SIMPLE_DAYS) || $user->isPlus();
    }

    /**
     * Сім днів для смуги: що відкривається кожного дня (лише те, що є на сайті).
     *
     * @return list<array{day: int, items: list<array{key: string, name: string}>}>
     */
    public function pathPlan(): array
    {
        $names = $this->moduleNames();
        $features = ['stories' => 'Історії', 'live' => 'Ефіри', 'playing' => '«Граю в…» для друзів'];
        $out = [];
        foreach ($this->pathDays() as $day => $keys) {
            $items = [];
            foreach ($keys as $key) {
                if (str_starts_with($key, 'feature:')) {
                    $items[] = ['key' => $key, 'name' => $features[substr($key, 8)] ?? $key];
                } elseif ($this->modules->enabledForSite($key)) {
                    $items[] = ['key' => $key, 'name' => (string) ($names[$key] ?? $key)];
                }
            }
            if ($day === (int) config('start_path.plus_day', self::SIMPLE_DAYS)) {
                $items[] = ['key' => 'plus', 'name' => 'GameCon+'];
            }
            $out[] = ['day' => $day, 'items' => $items];
        }

        return $out;
    }

    /**
     * Розділи, з яких новачок вибирає один.
     *
     * @return list<array{key: string, name: string, description: string, icon: string}>
     */
    public function simpleSections(): array
    {
        $all = $this->modules->all();
        $out = [];
        foreach (self::SIMPLE_SECTIONS as $key) {
            if (isset($all[$key]) && $this->modules->enabledForSite($key)) {
                $out[] = ['key' => $key, 'name' => $all[$key]['name'], 'description' => $all[$key]['description'], 'icon' => $all[$key]['icon']];
            }
        }

        return $out;
    }

    /**
     * Картка шляху в лобі: який сьогодні день, що відкривається далі й що можна відкрити вже зараз.
     *
     * @return array{until: string, day: int, days: list<array{day: int, items: list<array{key: string, name: string}>}>, more: list<array{key: string, name: string, description: string, icon: string}>}|null
     */
    public function simpleCard(User $user): ?array
    {
        $simple = $this->simple($user);
        if ($simple === null) {
            return null;
        }
        $mine = $this->modulesFor($user);

        return ['until' => $simple['until'], 'day' => $simple['day'], 'days' => $this->pathPlan(), 'more' => array_values(array_filter($this->simpleSections(), fn (array $s) => ! in_array($s['key'], $mine, true)))];
    }

    /**
     * Модулі, які бачить людина: увімкнені на сайті ∩ режим (модулі ядра — завжди).
     *
     * @return list<string>
     */
    public function modulesFor(?User $user): array
    {
        $enabled = $this->modules->enabledKeys();
        if ($user === null) {
            return $enabled;
        }
        $mode = $this->for($user);

        return array_values(array_filter($enabled, fn (string $key) => in_array($key, $mode['modules'], true) || $this->isCore($key)));
    }

    /**
     * @return array<string, bool>
     */
    public function pluginsFor(?User $user): array
    {
        $flags = $this->plugins->flags();
        if ($user === null) {
            return $flags;
        }
        $off = $this->for($user)['plugins_off'];
        foreach ($off as $key) {
            if (array_key_exists($key, $flags)) {
                $flags[$key] = false;
            }
        }

        return $flags;
    }

    /**
     * @return array<string, bool>
     */
    public function featuresFor(?User $user): array
    {
        return $user === null ? array_fill_keys(self::FEATURES, true) : $this->for($user)['features'];
    }

    /**
     * Цілі за замовчуванням: «Для чого тобі GameCon?» — кожна вмикає набір розділів і функцій.
     *
     * @return list<array{id: string, name: string, description: string, icon: string, modules: list<string>, features: list<string>}>
     */
    public function defaultGoals(): array
    {
        return [
            ['id' => 'family', 'name' => 'Сім’я та RP', 'description' => 'Сім’ї, звіти, події й сервери — разом із чатами й голосом.', 'icon' => 'users-round', 'modules' => ['families', 'servers', 'events', 'messages', 'phone'], 'features' => ['playing']],
            ['id' => 'social', 'name' => 'Спілкування', 'description' => 'Друзі, чати, дзвінки, голосові кімнати й фото.', 'icon' => 'heart', 'modules' => ['people', 'messages', 'phone', 'photos'], 'features' => ['stories']],
            ['id' => 'gaming', 'name' => 'Ігри й паті', 'description' => 'Ігри, пошук паті, клани, ліги, завдання й моменти.', 'icon' => 'gamepad-2', 'modules' => ['games', 'party', 'clans', 'quests', 'moments', 'servers'], 'features' => ['playing']],
            ['id' => 'music', 'name' => 'Музика', 'description' => 'Музика, радіо й слухати разом.', 'icon' => 'music-2', 'modules' => ['music'], 'features' => []],
            ['id' => 'cinema', 'name' => 'Кіно', 'description' => 'Фільми, серіали й аніме, перегляд разом.', 'icon' => 'clapperboard', 'modules' => ['cinema'], 'features' => []],
            ['id' => 'communities', 'name' => 'Спільноти й події', 'description' => 'Спільноти, події, обговорення й статті.', 'icon' => 'compass', 'modules' => ['communities', 'events', 'discussions', 'articles'], 'features' => []],
            ['id' => 'live', 'name' => 'Ефіри', 'description' => 'LiveCast і GameCast, записи ефірів і моменти.', 'icon' => 'sparkles', 'modules' => ['moments'], 'features' => ['live']],
        ];
    }

    /**
     * Цілі сайту (збережені адміністратором або типові), лише з наявними модулями.
     *
     * @return list<array{id: string, name: string, description: string, icon: string, modules: list<string>, features: list<string>}>
     */
    public function goals(): array
    {
        $stored = $this->settings->get(self::GOALS_SETTING);
        $goals = is_array($stored) && $stored !== [] ? $stored : $this->defaultGoals();
        $modules = $this->moduleKeys();
        $out = [];
        foreach ($goals as $goal) {
            if (! is_array($goal) || ! is_string($goal['id'] ?? null) || preg_match('/^[a-z0-9-]{2,32}$/', $goal['id']) !== 1) {
                continue;
            }
            $out[] = [
                'id' => $goal['id'],
                'name' => mb_substr(trim((string) ($goal['name'] ?? $goal['id'])), 0, 40),
                'description' => mb_substr(trim((string) ($goal['description'] ?? '')), 0, 200),
                'icon' => is_string($goal['icon'] ?? null) && in_array($goal['icon'], self::ICONS, true) ? $goal['icon'] : 'layers',
                'modules' => array_values(array_intersect($modules, array_filter((array) ($goal['modules'] ?? []), 'is_string'))),
                'features' => array_values(array_intersect(self::FEATURES, array_filter((array) ($goal['features'] ?? []), 'is_string'))),
            ];
        }

        return $out;
    }

    /** @param  list<array<string, mixed>>  $goals */
    public function saveGoals(array $goals): void
    {
        $this->settings->put([self::GOALS_SETTING => $goals]);
        $this->settings->put([self::GOALS_SETTING => $this->goals()]);
        $this->modules->flush();
    }

    /**
     * Вибір людини: режим (готовий чи «custom»), обрані цілі й додаткові функції поверх режиму.
     *
     * @return array{mode: string, goals: list<string>, extra: list<string>, hidden: list<string>, look: array{theme: string, motion: bool}}
     */
    public function choice(?User $user): array
    {
        $goals = $user?->pref('network_goals');
        $extra = $user?->pref('network_extra');

        return [
            'mode' => $this->for($user)['id'],
            'goals' => is_array($goals) ? array_values(array_intersect(array_column($this->goals(), 'id'), $goals)) : [],
            'extra' => is_array($extra) ? $this->cleanExtra($extra) : [],
            'hidden' => $this->cleanHidden((array) $user?->pref('network_hidden', [])),
            'look' => $this->look(['id' => self::CUSTOM, 'look' => $user?->pref('network_look')]),
        ];
    }

    /**
     * Дрібні функції для свого вигляду, увімкнені на сайті.
     *
     * @return list<array{key: string, name: string, description: string}>
     */
    public function ownPlugins(): array
    {
        $catalog = array_column($this->plugins->catalog(), null, 'key');
        $out = [];
        foreach (self::OWN_PLUGINS as $key) {
            if (isset($catalog[$key]) && $this->plugins->onSite($key)) {
                $out[] = ['key' => $key, 'name' => (string) $catalog[$key]['name'], 'description' => (string) $catalog[$key]['description']];
            }
        }

        return $out;
    }

    /** Чи зібрала людина свій вигляд: є хоча б одна ціль або доданий розділ. */
    public function hasCustom(User $user): bool
    {
        return (array) $user->pref('network_goals', []) !== [] || $this->cleanExtra((array) $user->pref('network_extra', [])) !== [];
    }

    /**
     * Сховане у своєму вигляді: розділи, можливості («feature:live») і дрібні функції («plugin:streaks»).
     *
     * @param  array<mixed>  $hidden
     * @return list<string>
     */
    public function cleanHidden(array $hidden): array
    {
        $allowed = [
            ...array_filter($this->moduleKeys(), fn (string $key) => ! $this->isCore($key)),
            ...array_map(fn (string $f) => 'feature:'.$f, self::FEATURES),
            ...array_map(fn (string $p) => 'plugin:'.$p, self::OWN_PLUGINS),
        ];

        return array_values(array_unique(array_intersect(array_filter($hidden, 'is_string'), $allowed)));
    }

    /**
     * Додаткові функції: модулі (ключ) і можливості («feature:live»), що є на сайті.
     *
     * @param  array<mixed>  $extra
     * @return list<string>
     */
    public function cleanExtra(array $extra): array
    {
        $allowed = [...$this->moduleKeys(), ...array_map(fn (string $f) => 'feature:'.$f, self::FEATURES)];

        return array_values(array_unique(array_intersect(array_filter($extra, 'is_string'), $allowed)));
    }

    /**
     * Зберегти вибір людини. Режим «custom» — з цілей; готовий — як є. Додаткові функції — поверх.
     * $hidden і $look — лише для свого вигляду; null лишає як було (старі застосунки їх не шлють).
     *
     * @param  list<string>|null  $goals
     * @param  list<string>|null  $extra
     * @param  list<string>|null  $hidden
     * @param  array{theme?: string, motion?: bool}|null  $look
     */
    public function choose(User $user, string $mode, ?array $goals = null, ?array $extra = null, bool $keepSimple = false, ?array $hidden = null, ?array $look = null): void
    {
        // Свій вибір режиму завершує простий старт; доданий розділ — ні.
        $patch = ['network_mode' => $mode, ...($keepSimple ? [] : ['simple_start' => null])];
        if ($goals !== null) {
            $patch['network_goals'] = array_values(array_intersect(array_column($this->goals(), 'id'), $goals));
        }
        if ($extra !== null) {
            $patch['network_extra'] = $this->cleanExtra($extra);
        }
        if ($hidden !== null) {
            $patch['network_hidden'] = $this->cleanHidden($hidden);
        } elseif ($extra !== null) {
            // Доданий розділ більше не схований.
            $patch['network_hidden'] = array_values(array_diff($this->cleanHidden((array) $user->pref('network_hidden', [])), $patch['network_extra']));
        }
        if ($look !== null) {
            $patch['network_look'] = $this->look(['id' => self::CUSTOM, 'look' => $look]);
        }
        $user->mergePref($patch);
        $this->modules->flush();
    }

    /**
     * «Ще в GameCon»: розділи сайту, яких немає в наборі людини, — їх можна додати одним дотиком.
     *
     * @return list<array{key: string, name: string, description: string, icon: string}>
     */
    public function catalog(User $user): array
    {
        $mine = $this->modulesFor($user);
        $out = [];
        foreach ($this->modules->all() as $key => $module) {
            if (in_array($key, $mine, true) || ! $this->modules->enabledForSite($key)) {
                continue;
            }
            $out[] = ['key' => (string) $key, 'name' => (string) $module['name'], 'description' => (string) ($module['description'] ?? ''), 'icon' => (string) ($module['icon'] ?? 'layers')];
        }

        return $out;
    }

    /**
     * Що обирають люди: режими, цілі «Зібрати свій» і розділи, додані поверх режиму. Для адмінки → Режими —
     * щоб пресети відповідали тому, як GameCon використовують насправді. Кешується на 10 хвилин.
     *
     * @return array{total: int, chosen: int, custom: int, with_extra: int, modes: array<string, int>, goals: array<string, int>, extra: array<string, int>, extra_by_mode: array<string, array<string, int>>, misses: array<string, int>, rules: int, devices: int}
     */
    public function stats(): array
    {
        return Cache::remember('network-modes:stats:v2', 600, function (): array {
            $out = ['total' => 0, 'chosen' => 0, 'custom' => 0, 'with_extra' => 0, 'modes' => [], 'goals' => [], 'extra' => [], 'extra_by_mode' => [], 'misses' => [], 'rules' => 0, 'devices' => 0];
            User::query()->select(['id', 'preferences'])->lazyById(1000)->each(function (User $user) use (&$out): void {
                $out['total']++;
                // У що люди впираються (сховані режимом розділи) і хто налаштував режим за обставинами.
                foreach ((array) $user->pref('mode_misses', []) as $key => $n) {
                    if (is_string($key)) {
                        $out['misses'][$key] = ($out['misses'][$key] ?? 0) + 1;
                    }
                }
                if ((array) $user->pref('mode_rules', []) !== []) {
                    $out['rules']++;
                }
                if ((array) $user->pref('device_modes', []) !== []) {
                    $out['devices']++;
                }
                $mode = $user->pref('network_mode');
                if (! is_string($mode)) {
                    return;
                }
                $out['chosen']++;
                $out['modes'][$mode] = ($out['modes'][$mode] ?? 0) + 1;
                if ($mode === self::CUSTOM) {
                    $out['custom']++;
                    foreach ((array) $user->pref('network_goals', []) as $goal) {
                        if (is_string($goal)) {
                            $out['goals'][$goal] = ($out['goals'][$goal] ?? 0) + 1;
                        }
                    }
                }
                $extra = array_filter((array) $user->pref('network_extra', []), 'is_string');
                if ($extra !== []) {
                    $out['with_extra']++;
                }
                foreach ($extra as $key) {
                    $out['extra'][$key] = ($out['extra'][$key] ?? 0) + 1;
                    $out['extra_by_mode'][$mode][$key] = ($out['extra_by_mode'][$mode][$key] ?? 0) + 1;
                }
            });
            foreach (['modes', 'goals', 'extra', 'misses'] as $key) {
                arsort($out[$key]);
            }

            return $out;
        });
    }

    /**
     * Залежності: додає розділи, без яких обрані не мають сенсу (рекурсивно).
     *
     * @param  list<string>  $modules
     * @return list<string>
     */
    public function withDependencies(array $modules): array
    {
        $out = $modules;
        for ($i = 0; $i < count($out); $i++) {
            foreach (self::DEPENDS[$out[$i]] ?? [] as $dep) {
                if (! in_array($dep, $out, true)) {
                    $out[] = $dep;
                }
            }
        }

        return array_values(array_intersect($this->moduleKeys(), $out));
    }

    /**
     * Свій режим із цілей людини.
     *
     * @return Mode
     */
    private function customMode(User $user): array
    {
        $chosen = (array) $user->pref('network_goals', []);
        $modules = [];
        $features = array_fill_keys(self::FEATURES, false);
        foreach ($this->goals() as $goal) {
            if (in_array($goal['id'], $chosen, true)) {
                $modules = [...$modules, ...$goal['modules']];
                foreach ($goal['features'] as $f) {
                    $features[$f] = true;
                }
            }
        }

        return [
            'id' => self::CUSTOM,
            'name' => 'Мій GameCon',
            'description' => 'Зібраний вами.',
            'icon' => 'layers',
            'enabled' => true,
            'builtin' => true,
            'modules' => array_values(array_unique($modules)),
            'plugins_off' => array_values(array_map(fn (string $k) => substr($k, 7), array_filter($this->cleanHidden((array) $user->pref('network_hidden', [])), fn (string $k) => str_starts_with($k, 'plugin:')))),
            'features' => $features,
            'look' => $this->look(['id' => self::CUSTOM, 'look' => $user->pref('network_look')]),
        ];
    }

    /**
     * Режим людини з додатковими функціями й залежностями.
     *
     * @param  Mode  $mode
     * @return Mode
     */
    private function withExtras(array $mode, User $user): array
    {
        $extra = $this->cleanExtra((array) $user->pref('network_extra', []));
        foreach ($extra as $key) {
            if (str_starts_with($key, 'feature:')) {
                $mode['features'][substr($key, 8)] = true;
            } else {
                $mode['modules'][] = $key;
            }
        }
        // Сховане діє лише у своєму вигляді; розділ, без якого інший не працює, повертається з ним.
        if ($mode['id'] === self::CUSTOM) {
            $hidden = $this->cleanHidden((array) $user->pref('network_hidden', []));
            $mode['modules'] = array_diff($mode['modules'], $hidden);
            foreach (self::FEATURES as $feature) {
                $mode['features'][$feature] = $mode['features'][$feature] && ! in_array('feature:'.$feature, $hidden, true);
            }
        }
        $mode['modules'] = $this->withDependencies(array_values(array_unique($mode['modules'])));

        return $mode;
    }

    /**
     * @return list<string>
     */
    public function moduleKeys(): array
    {
        return $this->modules->keys();
    }

    /**
     * Назви модулів для підписів («Є: Ігри, Кіно…»).
     *
     * @return array<string, string>
     */
    public function moduleNames(): array
    {
        return $this->modules->all()->map(fn (array $module) => $module['name'])->all();
    }

    private function isCore(string $key): bool
    {
        return $this->modules->isCore($key);
    }

    /**
     * @return Mode|null
     */
    private function normalize(mixed $mode): ?array
    {
        if (! is_array($mode) || ! is_string($mode['id'] ?? null) || preg_match('/^[a-z0-9-]{2,32}$/', $mode['id']) !== 1) {
            return null;
        }
        $modules = $this->moduleKeys();
        $plugins = $this->plugins->keys();
        $features = is_array($mode['features'] ?? null) ? $mode['features'] : [];
        $icon = is_string($mode['icon'] ?? null) && in_array($mode['icon'], self::ICONS, true) ? $mode['icon'] : 'layers';

        return [
            'id' => $mode['id'],
            'name' => mb_substr(trim((string) ($mode['name'] ?? $mode['id'])), 0, 40),
            'description' => mb_substr(trim((string) ($mode['description'] ?? '')), 0, 200),
            'icon' => $icon,
            'enabled' => (bool) ($mode['enabled'] ?? true),
            'builtin' => (bool) ($mode['builtin'] ?? false),
            'modules' => array_values(array_intersect($modules, array_filter((array) ($mode['modules'] ?? []), 'is_string'))),
            'plugins_off' => array_values(array_intersect($plugins, array_filter((array) ($mode['plugins_off'] ?? []), 'is_string'))),
            'features' => array_combine(self::FEATURES, array_map(fn (string $key) => (bool) ($features[$key] ?? true), self::FEATURES)),
            'look' => $this->look($mode),
        ];
    }

    /**
     * @param  array<mixed>  $mode
     * @return array{theme: string, motion: bool}
     */
    private function look(array $mode): array
    {
        $default = self::LOOKS[$mode['id']] ?? ['theme' => 'auto', 'motion' => true];
        $look = is_array($mode['look'] ?? null) ? $mode['look'] : [];

        return [
            'theme' => is_string($look['theme'] ?? null) && in_array($look['theme'], self::THEMES, true) ? $look['theme'] : $default['theme'],
            'motion' => array_key_exists('motion', $look) ? (bool) $look['motion'] : $default['motion'],
        ];
    }

    /**
     * Вигляд, який зараз діє для людини (або null, якщо вона вимкнула «тема — частина режиму»).
     *
     * @return array{theme: string, motion: bool}|null
     */
    public function lookFor(User $user): ?array
    {
        return $user->pref('mode_look', true) === false ? null : $this->for($user)['look'];
    }

    /**
     * Для перемикача в доці: доступні режими (з тим, що в них є) і чому зараз діє поточний.
     *
     * @return array{current: string, source: string, until: string|null, modes: list<array{id: string, name: string, icon: string, modules: int, look: array{theme: string, motion: bool}, gain: list<string>, lose: list<string>}>}
     */
    public function switcher(User $user): array
    {
        $r = $this->rules->resolve($user);
        $current = $this->modulesFor($user);
        $site = $this->modules->enabledKeys();
        $names = $this->moduleNames();
        $all = $this->available();
        if ($this->hasCustom($user)) {
            $all[] = $this->customMode($user);
        }
        // «Що зміниться»: які розділи з’являться й зникнуть (з урахуванням доданих людиною).
        $modes = array_map(function (array $m) use ($user, $current, $site, $names): array {
            $wanted = array_flip($this->withExtras($m, $user)['modules']);
            $next = array_values(array_filter($site, fn (string $k) => isset($wanted[$k]) || $this->isCore($k)));
            $label = fn (array $keys): array => array_values(array_map(fn (string $k) => (string) ($names[$k] ?? $k), array_slice($keys, 0, 4)));

            return [
                'id' => $m['id'],
                'name' => $m['name'],
                'icon' => $m['icon'],
                'modules' => count($next),
                'look' => $m['look'],
                'gain' => $label(array_values(array_diff($next, $current))),
                'lose' => $label(array_values(array_diff($current, $next))),
            ];
        }, $all);

        return ['current' => $this->for($user)['id'], 'source' => $r['source'], 'until' => $r['until'], 'modes' => $modes];
    }

    /**
     * Перемикач у доці: якщо режим зараз вирішують правила чи пристрій — тимчасово (на кілька годин),
     * інакше — це й є новий вибір людини.
     */
    public function quickSwitch(User $user, string $mode): void
    {
        if ($this->rules->automatic($user)) {
            $user->mergePref(['mode_override' => ['mode' => $mode, 'until' => now()->addHours(ModeRules::OVERRIDE_HOURS)->toIso8601String()]]);
        } else {
            $user->mergePref(['network_mode' => $mode, 'mode_override' => null, 'simple_start' => null]);
        }
        $this->modules->flush();
    }

    /**
     * Адміну: які пресети варто перекроїти — розділ, який додає собі помітна частка людей цього режиму.
     *
     * @return list<array{mode: string, name: string, module: string, module_name: string, users: int, share: int}>
     */
    public function suggestions(): array
    {
        $stats = $this->stats();
        $names = $this->moduleNames();
        $modes = array_column($this->config()['modes'], null, 'id');
        $out = [];
        foreach ($stats['extra_by_mode'] as $mode => $extras) {
            $total = $stats['modes'][$mode] ?? 0;
            if ($total < 3 || ! isset($modes[$mode])) {
                continue;
            }
            foreach ($extras as $module => $count) {
                $share = (int) round($count / $total * 100);
                if ($count >= 3 && $share >= 20 && ! in_array($module, $modes[$mode]['modules'], true)) {
                    $out[] = ['mode' => $mode, 'name' => $modes[$mode]['name'], 'module' => $module, 'module_name' => (string) ($names[$module] ?? $module), 'users' => $count, 'share' => $share];
                }
            }
        }
        usort($out, fn (array $a, array $b) => $b['share'] <=> $a['share']);

        return array_slice($out, 0, 10);
    }
}
