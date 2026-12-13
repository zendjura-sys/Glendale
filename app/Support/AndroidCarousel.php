<?php

namespace App\Support;

use App\Support\Settings\SiteSettings;

final class AndroidCarousel
{
    public const STORES = ['apk', 'google_play', 'app_gallery', 'galaxy_store', 'amazon', 'xiaomi'];

    public const CARDS = [
        'ready' => 'Пограємо?',
        'games' => 'Ігри',
        'families' => 'Сім’ї',
        'music' => 'Музика',
        'communities' => 'Спільноти',
        'tournaments' => 'Турніри',
        'events' => 'Події',
        'party' => 'Пошук паті',
        'servers' => 'Сервери',
        'clans' => 'Клани',
        'discussions' => 'Обговорення',
    ];

    /** @return list<string> */
    public static function selected(): array
    {
        $saved = app(SiteSettings::class)->get('android_carousel', ['ready', 'party', 'servers', 'clans']);

        return array_values(array_unique(array_intersect($saved, array_keys(self::CARDS))));
    }

    /**
     * @param  list<string>  $modules
     * @param  array<string, bool>  $plugins
     * @return list<string>
     */
    public static function visible(array $modules, array $plugins): array
    {
        return array_values(array_filter(self::selected(), static fn (string $key) => match ($key) {
            'ready' => in_array('games', $modules, true) && ($plugins['ready_to_play'] ?? false),
            'tournaments' => in_array('servers', $modules, true) && ($plugins['server_tournaments'] ?? false),
            default => in_array($key, $modules, true),
        }));
    }
}
