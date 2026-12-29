<?php

namespace App\Support;

use App\Models\User;
use App\Models\VideoBackground;
use App\Support\Settings\SiteSettings;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;

/**
 * Фон сайту (Налаштування → Вигляд): жива сцена за інтерфейсом, вимикач руху й — для GameCon+ —
 * відеофон з бібліотеки, яку наповнює адміністрація (окремі файли для смартфона й ПК/планшета).
 * У налаштуваннях людини зберігаємо лише ID відеофону. Фірмовий фон (`custom`) —
 * картинки, завантажені в Адмінка → Дизайн: окремо для комп'ютера й для телефона.
 */
class Backgrounds
{
    public const DEFAULT = 'aurora';

    /** Сцени в порядку показу в налаштуваннях; `none` — однотонне тло без сцени. */
    public const PRESETS = ['dune', 'aurora', 'night', 'ocean', 'mesh', 'none'];

    /** Фірмовий фон з адмінки; доступний, лише коли завантажено хоч одну картинку. */
    public const CUSTOM = 'custom';

    /** Налаштування сайту: {desktop: шлях|null, mobile: шлях|null, default: bool}. */
    public const SETTING = 'background_image';

    /** Власні фони GameCon для застосунку (scripts/wallpapers.py, ліцензія — docs/WALLPAPERS.md): набір => [файл => назва]. */
    public const COLLECTION = [
        'Нічне місто' => ['city_rain' => 'Вечірні вогні', 'city_moon' => 'Повний місяць', 'city_dawn' => 'Світанок', 'city_street' => 'Канал', 'city_bridge' => 'Міст', 'city_snow' => 'Перший сніг'],
        'Гори й море' => ['sea_sunset' => 'Захід сонця', 'alps' => 'Сині гори', 'aurora_lake' => 'Північне сяйво', 'mist' => 'Ранковий туман', 'night_peaks' => 'Чумацький Шлях', 'cove' => 'Бухта'],
        'Неон' => ['neon_grid' => 'Ретрохвиля', 'neon_arcs' => 'Кільця', 'neon_waves' => 'Хвилі', 'neon_hex' => 'Стільники', 'neon_rain' => 'Вогники', 'neon_orbit' => 'Орбіта'],
        'Спокійні' => ['ab_silk_blue' => 'Синій шовк', 'ab_silk_rose' => 'Рожевий шовк', 'ab_sand' => 'Дюни', 'ab_ink' => 'Графіт', 'ab_mint' => 'М’ята', 'ab_peach' => 'Персик'],
    ];

    /** Чи відкрито колекцію для всіх (Адмінка → Дизайн); команда бачить її завжди. */
    public const COLLECTION_SETTING = 'wallpapers_open';

    public static function collectionOpen(): bool
    {
        return (bool) app(SiteSettings::class)->get(self::COLLECTION_SETTING);
    }

    public static function wallpaper(string $id, string $suffix = ''): ?string
    {
        foreach (self::COLLECTION as $items) {
            if (isset($items[$id])) {
                return asset("images/wallpapers/{$id}{$suffix}.webp");
            }
        }

        return null;
    }

    /**
     * Набори фонів, які людина може обрати в застосунку.
     *
     * @return list<array{name: string, items: list<array{id: string, name: string, url: string|null, thumb: string|null}>}>
     */
    public static function collection(?User $user): array
    {
        if (! self::collectionOpen() && ! $user?->isStaff()) {
            return [];
        }

        $groups = [];
        foreach (self::COLLECTION as $name => $wallpapers) {
            $items = [];
            foreach ($wallpapers as $id => $title) {
                $items[] = ['id' => $id, 'name' => $title, 'url' => self::wallpaper($id), 'thumb' => self::wallpaper($id, '-s')];
            }
            $groups[] = ['name' => $name, 'items' => $items];
        }

        return $groups;
    }

    /**
     * Що приймає сервер: сцени, а для застосунку — ще й фони колекції.
     *
     * @return list<string>
     */
    public static function choices(?User $user, bool $app): array
    {
        $ids = self::presets();
        foreach ($app ? self::collection($user) : [] as $group) {
            array_push($ids, ...array_column($group['items'], 'id'));
        }

        return $ids;
    }

    /**
     * Фірмовий фон: адреси картинок і чи це типовий фон сайту; null — не завантажено.
     *
     * @return array{desktop: string|null, mobile: string|null, default: bool}|null
     */
    public static function image(): ?array
    {
        $stored = self::stored();
        if ($stored['desktop'] === null && $stored['mobile'] === null) {
            return null;
        }
        $url = fn (?string $path) => $path === null ? null : Storage::disk('public')->url($path);

        return ['desktop' => $url($stored['desktop']), 'mobile' => $url($stored['mobile']), 'default' => $stored['default']];
    }

    /**
     * @return array{desktop: string|null, mobile: string|null, default: bool}
     */
    public static function stored(): array
    {
        $value = app(SiteSettings::class)->get(self::SETTING);
        $value = is_array($value) ? $value : [];
        $path = fn (string $key) => is_string($value[$key] ?? null) && $value[$key] !== '' ? $value[$key] : null;

        return ['desktop' => $path('desktop'), 'mobile' => $path('mobile'), 'default' => (bool) ($value['default'] ?? false)];
    }

    /**
     * Сцени, які можна обрати зараз (фірмовий — першим, якщо завантажений).
     *
     * @return list<string>
     */
    public static function presets(): array
    {
        return self::image() === null ? self::PRESETS : [self::CUSTOM, ...self::PRESETS];
    }

    /** Фон для гостей і тих, хто не обирав свій. */
    public static function defaultPreset(): string
    {
        return (self::image()['default'] ?? false) ? self::CUSTOM : self::DEFAULT;
    }

    /**
     * Активні відеофони бібліотеки (кеш — масиви, не моделі).
     *
     * @return list<array{id: int, title: string, mobile: string|null, desktop: string|null, poster: string|null}>
     */
    public static function videos(): array
    {
        return array_values(Cache::remember('backgrounds.videos', 600, fn () => VideoBackground::query()->where('is_active', true)
            ->orderBy('position')->orderBy('id')->get()->map->card()->values()->all()));
    }

    public static function forgetVideos(): void
    {
        Cache::forget('backgrounds.videos');
    }

    /**
     * Відеофон бібліотеки за ID з налаштувань (старі ID YouTube — рядки — більше не діють).
     *
     * @return array{id: int, title: string, mobile: string|null, desktop: string|null, poster: string|null}|null
     */
    public static function video(mixed $id): ?array
    {
        if (! is_numeric($id)) {
            return null;
        }
        foreach (self::videos() as $video) {
            if ($video['id'] === (int) $id) {
                return $video;
            }
        }

        return null;
    }

    /**
     * Preserve the previous shared selection when either client first changes it.
     *
     * @param  array<string, mixed>  $patch
     */
    public static function save(User $user, array $patch, bool $app): void
    {
        $keys = array_flip(['background', 'background_motion', 'background_video']);
        $changes = array_intersect_key($patch, $keys);
        if ($changes !== []) {
            $previous = $user->pref('app_background', array_intersect_key($user->preferences ?? [], $keys));
            if ($app) {
                $patch = array_diff_key($patch, $keys);
            }
            $patch['app_background'] = $app ? array_replace($previous, $changes) : $previous;
        }
        $user->mergePref($patch);
    }

    public static function videoId(User $user, bool $app): mixed
    {
        return $app ? ($user->pref('app_background', $user->preferences)['background_video'] ?? null) : $user->pref('background_video');
    }

    /**
     * @return array{preset: string, motion: bool, video: array{id: int, title: string, mobile: string|null, desktop: string|null, poster: string|null}|null, photo?: string, wallpaper?: string}
     */
    public static function for(User $user, bool $app = false): array
    {
        $prefs = $app ? $user->pref('app_background', $user->preferences) : $user->preferences;
        $default = self::defaultPreset();
        $preset = (string) ($prefs['background'] ?? $default);
        $photo = $app ? null : $user->pref('web_wallpaper');
        $wallpaper = $app ? self::wallpaper($preset) : null;

        return [
            'preset' => $wallpaper !== null || in_array($preset, self::presets(), true) ? $preset : $default,
            'motion' => (bool) ($prefs['background_motion'] ?? true),
            'video' => $user->isPlus() ? self::video(self::videoId($user, $app)) : null,
            ...($wallpaper ? ['wallpaper' => $wallpaper] : []),
            ...($photo ? ['photo' => '/settings/appearance/photo/'.basename($photo)] : []),
        ];
    }
}
