<?php

namespace App\Support;

use App\Models\User;
use App\Support\Modules\ModuleManager;

class ProfileBlocks
{
    /**
     * Звичний порядок: спершу про людину, далі ігри й решта.
     *
     * @var list<string>
     */
    public const ORDER = ['about', 'friends', 'photos', 'achievements', 'games', 'track', 'platforms', 'audio', 'cards', 'steam', 'steam_achievements', 'matches', 'inventory', 'setup', 'stream_schedule', 'cinema_stats', 'characters'];

    /** Блоки, що належать розділу: без розділу в режимі глядача їх не видно (порядок зберігається). */
    public const MODULES = ['track' => 'music', 'platforms' => 'games', 'steam' => 'games', 'steam_achievements' => 'games', 'matches' => 'games', 'inventory' => 'games', 'games' => 'games', 'audio' => 'music', 'photos' => 'photos', 'characters' => 'servers', 'cards' => 'quests', 'cinema_stats' => 'cinema'];

    /**
     * Збережений порядок лише з блоками, розділи яких є в режимі глядача.
     *
     * @return list<string>
     */
    public static function visible(mixed $stored): array
    {
        $modules = app(ModuleManager::class);

        return array_values(array_filter(self::normalize($stored), fn (string $key) => ! isset(self::MODULES[$key]) || $modules->enabled(self::MODULES[$key])));
    }

    /**
     * Блоки, які справді стоять на сторінці: без прибраних власником.
     *
     * @return list<string>
     */
    public static function shown(User $user): array
    {
        return array_values(array_diff(self::visible($user->pref('profile_blocks')), self::hidden($user)));
    }

    /** @return list<string> */
    public static function hidden(User $user): array
    {
        return array_values(array_intersect(self::ORDER, (array) $user->pref('profile_hidden', [])));
    }

    /**
     * @return list<string>
     */
    public static function normalize(mixed $stored): array
    {
        $picked = [];
        if (is_array($stored)) {
            foreach ($stored as $key) {
                if (is_string($key) && in_array($key, self::ORDER, true) && ! in_array($key, $picked, true)) {
                    $picked[] = $key;
                }
            }
        }
        foreach (self::ORDER as $key) {
            if (! in_array($key, $picked, true)) {
                $picked[] = $key;
            }
        }

        return $picked;
    }

    /**
     * Новий порядок видимих блоків, а приховані режимом лишаються на своїх місцях.
     *
     * @return list<string>
     */
    public static function merge(mixed $stored, mixed $visible): array
    {
        $old = self::normalize($stored);
        $allowed = self::visible($stored);
        $shown = array_values(array_filter(self::normalize($visible), fn (string $key) => in_array($key, $allowed, true)));
        $result = [];
        foreach ($old as $key) {
            $result[] = in_array($key, $allowed, true) ? array_shift($shown) : $key;
        }

        return self::normalize($result);
    }
}
