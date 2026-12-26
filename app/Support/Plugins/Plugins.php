<?php

namespace App\Support\Plugins;

use App\Models\User;
use App\Services\Ai\AiClient;
use App\Services\Analytics\FeatureUses;
use App\Services\Geo\CountryRestrictions;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use App\Support\Settings\SiteSettings;

/**
 * Інтегровані функції сайту. Меню ними не керує: для розділів є модулі.
 *
 * Кожна функція належить розділу (модулю): за групою в config/plugins.php або явним 'module'.
 * Немає розділу на сайті чи в режимі людини («Класика» без ігор, «Мінімал»…) — немає й функції:
 * ні кнопок, ні блоків, ні згадок. Функція може залежати й від можливості режиму ('feature': історії…).
 */
class Plugins
{
    /** Розділ функції за групою, якщо в config/plugins.php не вказано 'module'. */
    private const GROUP_MODULES = [
        'Кіно' => 'cinema',
        'Музика' => 'music',
        'Сервери' => 'servers',
        'Ігри' => 'games',
        'Сім’ї' => 'families',
        'Чати' => 'messages',
    ];

    private static mixed $source = null;

    /** @var array{list: list<array{key: string, group: string, name: string, description: string, module: string|null, feature: string|null, default: bool}>, byKey: array<string, array{key: string, group: string, name: string, description: string, module: string|null, feature: string|null, default: bool}>}|null */
    private static ?array $parsed = null;

    public function __construct(private readonly SiteSettings $settings) {}

    /**
     * Функція доступна зараз: увімкнена на сайті, не закрита для країни, а її розділ і можливість
     * є і на сайті, і в режимі людини, що зайшла (у фонових задачах — лише налаштування сайту).
     */
    public function on(string $key): bool
    {
        return $this->decide($key, null);
    }

    /**
     * @param  array{plugins_off: list<string>, features: array<string, bool>}|null  $mode  режим людини, якщо вже пораховано (flags() — один раз на всі функції)
     */
    private function decide(string $key, ?array $mode): bool
    {
        $item = $this->find($key);
        if ($item === null) {
            return false;
        }
        // Функції ШІ (ключі ai_*) працюють лише тоді, коли адміністрація додала ключ провайдера.
        if (str_starts_with($key, 'ai_') && ! app(AiClient::class)->configured()) {
            return false;
        }

        // Функцію вимкнено для країни відвідувача (Адмінка → Країни → Обмеження).
        if (! $this->onSite($key) || app(CountryRestrictions::class)->pluginBlocked($key)) {
            return false;
        }
        if ($item['module'] !== null && ! app(ModuleManager::class)->enabled($item['module'])) {
            return false;
        }
        $user = self::viewer();
        // Поступове ввімкнення (5% → 50% → усім): гості бачать функцію лише на 100%.
        if (! $this->inRollout($key, $user)) {
            return false;
        }
        if ($user === null) {
            return true;
        }
        $mode ??= app(NetworkModes::class)->for($user);
        if (in_array($key, $mode['plugins_off'], true)) {
            return false;
        }

        return $item['feature'] === null || ($mode['features'][$item['feature']] ?? true);
    }

    /** Увімкнено адміністратором для всього сайту (без режиму людини й країни) — для адмінки. */
    public function onForSite(string $key): bool
    {
        return $this->find($key) !== null && $this->onSite($key);
    }

    /** Назва плагіна або null, якщо такого вже немає. */
    public function name(string $key): ?string
    {
        return $this->find($key)['name'] ?? null;
    }

    /** Людина поточного запиту (сайт чи застосунок); у консолі й черзі — ніхто. */
    public static function viewer(): ?User
    {
        if (app()->runningInConsole() && ! app()->runningUnitTests()) {
            return null;
        }
        $user = request()->user() ?? auth()->user();

        return $user instanceof User ? $user : null;
    }

    public function ensure(string $key): void
    {
        if ($this->find($key) !== null && $this->onSite($key) && app(CountryRestrictions::class)->pluginBlocked($key)) {
            abort(403, CountryRestrictions::MESSAGE);
        }
        abort_unless($this->on($key), 404);
        app(FeatureUses::class)->touch(FeatureUses::PLUGIN, $key);
    }

    /** Увімкнено для всього сайту (без урахування країни). */
    private function onSite(string $key): bool
    {
        $stored = $this->settings->get('plugins');
        if (! is_array($stored) || ! array_key_exists($key, $stored)) {
            // Поки адміністратор не вирішив — стан із config/plugins.php ('default' => false — вимкнено).
            return $this->find($key)['default'] ?? true;
        }

        return (bool) $stored[$key];
    }

    public function set(string $key, bool $enabled): void
    {
        abort_unless($this->find($key) !== null, 404);
        $stored = $this->settings->get('plugins');
        $stored = is_array($stored) ? $stored : [];
        $stored[$key] = $enabled;
        $this->settings->put(['plugins' => $stored]);
    }

    /** Сходинки поступового ввімкнення, у відсотках людей. */
    public const ROLLOUT_STEPS = [5, 10, 25, 50, 100];

    /** Відсоток людей, яким функцію вже ввімкнено (100 — усім). */
    public function rollout(string $key): int
    {
        $stored = $this->settings->get('plugin_rollout');
        $value = is_array($stored) && isset($stored[$key]) ? (int) $stored[$key] : 100;

        return in_array($value, self::ROLLOUT_STEPS, true) ? $value : 100;
    }

    /**
     * Чи потрапляє людина у відсоток: стабільний кошик 0–99 від ключа й id, тож при переході
     * 5% → 50% ті, хто вже мав функцію, її не втрачають. Персонал бачить завжди; фонові задачі — теж.
     */
    public function inRollout(string $key, ?User $user): bool
    {
        $percent = $this->rollout($key);
        if ($percent >= 100) {
            return true;
        }
        if ($user === null) {
            return app()->runningInConsole() && ! app()->runningUnitTests();
        }

        return $user->isStaff() || self::bucket($key, $user->id) < $percent;
    }

    public static function bucket(string $key, int $userId): int
    {
        return (int) (crc32('rollout|'.$key.'|'.$userId) % 100);
    }

    public function setRollout(string $key, int $percent): void
    {
        abort_unless($this->find($key) !== null && in_array($percent, self::ROLLOUT_STEPS, true), 404);
        $stored = $this->settings->get('plugin_rollout');
        $stored = is_array($stored) ? $stored : [];
        if ($percent >= 100) {
            unset($stored[$key]);
        } else {
            $stored[$key] = $percent;
        }
        $this->settings->put(['plugin_rollout' => $stored]);
    }

    /**
     * Ключі всіх функцій (без перевірки стану) — для налаштувань режимів.
     *
     * @return list<string>
     */
    public function keys(): array
    {
        return array_column($this->items(), 'key');
    }

    /**
     * @return array<string, bool>
     */
    public function flags(): array
    {
        $user = self::viewer();
        $mode = $user === null ? null : app(NetworkModes::class)->for($user);
        $flags = [];
        foreach ($this->items() as $item) {
            $flags[$item['key']] = $this->decide($item['key'], $mode);
        }

        return $flags;
    }

    /** @return list<array{key:string,name:string,group:string,description:string,module:?string}> */
    public function availableCatalog(): array
    {
        $out = [];
        foreach ($this->items() as $item) {
            if ($this->on($item['key'])) {
                unset($item['feature'], $item['default']);
                $out[] = $item;
            }
        }

        return $out;
    }

    /**
     * @return list<array{key: string, group: string, name: string, description: string, enabled: bool, rollout: int}>
     */
    public function catalog(): array
    {
        return array_map(fn (array $item) => [
            'key' => $item['key'], 'group' => $item['group'], 'name' => $item['name'], 'description' => $item['description'],
            'enabled' => $this->onForSite($item['key']),
            'rollout' => $this->rollout($item['key']),
        ], $this->items());
    }

    /**
     * @return list<array{key: string, group: string, name: string, description: string, module: string|null, feature: string|null, default: bool}>
     */
    private function items(): array
    {
        return self::index()['list'];
    }

    /**
     * Розібраний config/plugins.php: список і пошук за ключем. Пам'ятаємо, доки конфіг той самий
     * (порівняння того самого масиву — миттєве), бо flags() питає кожну функцію по черзі.
     *
     * @return array{list: list<array{key: string, group: string, name: string, description: string, module: string|null, feature: string|null, default: bool}>, byKey: array<string, array{key: string, group: string, name: string, description: string, module: string|null, feature: string|null, default: bool}>}
     */
    private static function index(): array
    {
        $items = config('plugins');
        if (self::$parsed !== null && self::$source === $items) {
            return self::$parsed;
        }
        $out = [];
        foreach (is_array($items) ? $items : [] as $item) {
            if (is_array($item) && is_string($item['key'] ?? null) && is_string($item['group'] ?? null) && is_string($item['name'] ?? null) && is_string($item['description'] ?? null)) {
                $module = array_key_exists('module', $item) ? $item['module'] : (self::GROUP_MODULES[$item['group']] ?? null);
                $out[] = [
                    'key' => $item['key'], 'group' => $item['group'], 'name' => $item['name'], 'description' => $item['description'],
                    'module' => is_string($module) ? $module : null,
                    'feature' => is_string($item['feature'] ?? null) ? $item['feature'] : null,
                    'default' => (bool) ($item['default'] ?? true),
                ];
            }
        }
        $byKey = [];
        foreach ($out as $item) {
            $byKey[$item['key']] ??= $item;
        }
        self::$source = $items;

        return self::$parsed = ['list' => $out, 'byKey' => $byKey];
    }

    /**
     * @return array{key: string, group: string, name: string, description: string, module: string|null, feature: string|null, default: bool}|null
     */
    private function find(string $key): ?array
    {
        return self::index()['byKey'][$key] ?? null;
    }
}
