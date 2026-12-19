<?php

namespace App\Services\Search;

use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;

/**
 * Дії для командного пошуку Ctrl+K (сайт, ПК, застосунок): «Новий запис», «Почати ефір», «Знайти паті»…
 * Лише з розділів і функцій поточного режиму людини — ModuleManager / Plugins уже враховують режим.
 */
class QuickActions
{
    public function __construct(private readonly ModuleManager $modules, private readonly Plugins $plugins) {}

    /**
     * @return list<array{id: string, label: string, hint: string, href: string, icon: string}>
     */
    public function for(string $q = ''): array
    {
        $all = [
            ['id' => 'post', 'label' => 'Створити запис', 'hint' => 'Новини', 'href' => '/feed', 'icon' => 'pen', 'module' => 'feed'],
            ['id' => 'live', 'label' => 'Почати ефір', 'hint' => 'LiveCast', 'href' => '/livecast', 'icon' => 'radio', 'plugin' => 'livecast'],
            ['id' => 'party', 'label' => 'Знайти паті', 'hint' => 'Пошук паті', 'href' => '/party', 'icon' => 'swords', 'module' => 'party'],
            ['id' => 'teammates', 'label' => 'Підібрати тімейтів', 'hint' => 'Пошук паті', 'href' => '/party/match', 'icon' => 'users', 'module' => 'party'],
            ['id' => 'message', 'label' => 'Написати повідомлення', 'hint' => 'Повідомлення', 'href' => '/messages', 'icon' => 'message', 'module' => 'messages'],
            ['id' => 'family', 'label' => 'Створити сім’ю', 'hint' => 'Сім’ї', 'href' => '/families/create', 'icon' => 'shield', 'module' => 'families'],
            ['id' => 'community', 'label' => 'Створити спільноту', 'hint' => 'Спільноти', 'href' => '/communities', 'icon' => 'users', 'module' => 'communities'],
            ['id' => 'event', 'label' => 'Створити подію', 'hint' => 'Події', 'href' => '/events', 'icon' => 'calendar', 'module' => 'events'],
            ['id' => 'photo', 'label' => 'Завантажити фото', 'hint' => 'Фотографії', 'href' => '/photos', 'icon' => 'camera', 'module' => 'photos'],
            ['id' => 'movie', 'label' => 'Що подивитися', 'hint' => 'Кіно', 'href' => '/cinema', 'icon' => 'film', 'module' => 'cinema'],
            ['id' => 'music', 'label' => 'Увімкнути музику', 'hint' => 'Музика', 'href' => '/music', 'icon' => 'music', 'module' => 'music'],
            ['id' => 'server', 'label' => 'Знайти сервер', 'hint' => 'Сервери GTA', 'href' => '/servers', 'icon' => 'server', 'module' => 'servers'],
            ['id' => 'quests', 'label' => 'Завдання дня', 'hint' => 'Завдання', 'href' => '/quests', 'icon' => 'sparkles', 'module' => 'quests'],
            ['id' => 'settings', 'label' => 'Налаштування', 'hint' => 'Акаунт і вигляд', 'href' => '/settings/profile', 'icon' => 'settings'],
        ];
        $needle = mb_strtolower(trim($q));
        $out = [];
        foreach ($all as $action) {
            if (isset($action['module']) && ! $this->modules->enabled($action['module'])) {
                continue;
            }
            if (isset($action['plugin']) && ! $this->plugins->on($action['plugin'])) {
                continue;
            }
            if ($needle !== '' && ! str_contains(mb_strtolower($action['label'].' '.$action['hint']), $needle)) {
                continue;
            }
            unset($action['module'], $action['plugin']);
            $out[] = $action;
        }

        return $out;
    }
}
