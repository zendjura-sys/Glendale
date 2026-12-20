<?php

namespace App\Support\Developer;

use App\Services\Developer\DeveloperWebhooks;
use App\Services\Developer\OAuthServer;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Route;

final class ApiCatalog
{
    public const VERSION = '1.3.0';

    public const PREFIX = 'api/developer/v1/';

    private const DESCRIPTIONS = [
        'GET catalog' => 'Довідник API, пакетів та прав доступу',
        'GET status' => 'Стан API й вебхуків просто зараз (без ключа)',
        'GET me/capabilities' => 'Доступні користувачу модулі й плагіни',
        'GET groups/families/forum' => 'Теми GameCon Family. Фільтри category, sort, q, page',
        'GET bell' => 'Лічильник сповіщень віджета за підписаним параметром t',
        'GET me' => 'Власник токена та надані права. Пошта вимагає email',
        'GET userinfo' => 'Профіль GC ID для входу через OAuth',
        'GET users/{username}' => 'Профіль за ніком',
        'GET me/friends' => 'Список друзів з курсором next_cursor',
        'GET me/posts' => 'Публікації користувача',
        'POST me/posts' => 'Створити допис з body і visibility',
        'PUT me/status' => 'Установити статус гри з kind, id, note та hours',
        'DELETE me/status' => 'Прибрати статус гри',
        'GET me/notifications' => 'Кількість непрочитаних сповіщень',
        'POST voice/rooms/{key}/join' => 'Увійти до голосової кімнати застосунку. Підтримує listen_only',
        'GET chat/conversations' => 'Бесіди користувача',
        'GET chat/conversations/{conversation}/messages' => 'Повідомлення бесіди. Пагінація через before',
        'GET chat/conversations/{conversation}/search' => 'Пошук у бесіді за текстом, назвою файла чи розшифровкою. Параметри q та type (all, image, file). До 30 повідомлень',
        'POST chat/conversations/{conversation}/messages' => 'Написати у бесіду з body і необов’язковим reply_to',
        'POST chat/direct/{username}' => 'Відкрити особисту бесіду',
        'GET groups' => 'Сім’ї, клани та гільдії користувача',
        'GET groups/clans/{clan}/members' => 'Учасники клану або гільдії',
        'GET groups/families/{family}/members' => 'Учасники сім’ї',
        'POST groups/clans/{clan}/members/{member}' => 'Ранг, виключення або рішення щодо заявки',
        'GET music/now' => 'Поточний трек та стан відтворення',
        'POST music/command' => 'Передати команду плеєру GameCon Connect',
        'GET overlay/prefs' => 'Отримати налаштування оверлею',
        'PUT overlay/prefs' => 'Зберегти налаштування оверлею',
        'DELETE overlay/prefs' => 'Скинути налаштування оверлею',
        'GET friends/online' => 'Друзі онлайн',
        'PUT presence' => 'Оновити активність у грі',
        'POST invites' => 'Запросити друга до лобі',
        'GET achievements' => 'Досягнення гравця',
        'POST achievements/{key}/unlock' => 'Відкрити досягнення з клієнта',
        'GET leaderboards/{board}' => 'Переглянути таблицю лідерів',
        'POST leaderboards/{board}/scores' => 'Передати результат з клієнта',
        'GET sdk/config/{clientId}' => 'Публічна конфігурація SDK застосунку',
        'PUT server/achievements/{key}' => 'Створити чи змінити досягнення',
        'POST server/achievements/{key}/unlock' => 'Підтвердити досягнення на сервері гри',
        'POST server/leaderboards/{board}/scores' => 'Передати підтверджений результат гри',
        'POST server/notify' => 'Надіслати сповіщення гри за згодою notify',
        'POST server/ai/reply' => 'Відповідь ШІ для застосунку Dev Pro',
        'GET public/app' => 'Дані застосунку за ключем',
        'GET public/users/{username}' => 'Відкритий профіль',
        'GET public/users/{username}/posts' => 'Відкриті дописи користувача',
    ];

    /** Методи Web SDK з токеном користувача. Серверні секрети у браузер не передаємо. */
    private const SDK_METHODS = [
        'GET me/capabilities' => 'capabilities',
        'GET groups/families/forum' => 'groups.forum',
        'GET me' => 'account.me',
        'GET userinfo' => 'account.userinfo',
        'GET users/{username}' => 'account.profile',
        'GET me/friends' => 'account.friends',
        'GET me/posts' => 'posts.list',
        'POST me/posts' => 'posts.create',
        'PUT me/status' => 'account.setStatus',
        'DELETE me/status' => 'account.clearStatus',
        'GET me/notifications' => 'account.notifications',
        'POST voice/rooms/{key}/join' => 'joinVoice',
        'GET chat/conversations' => 'chat.conversations',
        'GET chat/conversations/{conversation}/messages' => 'chat.messages',
        'GET chat/conversations/{conversation}/search' => 'chat.search',
        'POST chat/conversations/{conversation}/messages' => 'chat.send',
        'POST chat/direct/{username}' => 'chat.direct',
        'GET groups' => 'groups.list',
        'GET groups/clans/{clan}/members' => 'groups.clanMembers',
        'GET groups/families/{family}/members' => 'groups.familyMembers',
        'POST groups/clans/{clan}/members/{member}' => 'groups.manageClanMember',
        'GET music/now' => 'music.now',
        'POST music/command' => 'music.command',
        'GET overlay/prefs' => 'overlay.get',
        'PUT overlay/prefs' => 'overlay.save',
        'DELETE overlay/prefs' => 'overlay.reset',
        'GET friends/online' => 'onlineFriends',
        'PUT presence' => 'setPresence',
        'POST invites' => 'invite',
        'GET achievements' => 'achievements',
        'POST achievements/{key}/unlock' => 'unlockAchievement',
        'GET leaderboards/{board}' => 'leaderboard',
        'POST leaderboards/{board}/scores' => 'submitScore',
    ];

    /** @return list<array{method:string,path:string,access:string,sdk_method:string|null,description:string,throttles:list<string>}> */
    public static function operations(): array
    {
        $rows = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! str_starts_with($route->uri(), self::PREFIX)) {
                continue;
            }
            $path = substr($route->uri(), strlen(self::PREFIX));
            $access = match (true) {
                str_starts_with($path, 'server/') => 'HTTP Basic',
                $path === 'bell' => 'bell_token',
                default => 'public',
            };
            $limits = [];
            foreach ($route->middleware() as $middleware) {
                if (! is_string($middleware)) {
                    continue;
                }
                if (str_starts_with($middleware, 'oauth:')) {
                    $access = substr($middleware, 6);
                } elseif ($middleware === 'oauth') {
                    $access = 'Bearer';
                } elseif ($middleware === 'appkey') {
                    $access = 'Bot / X-GameCon-Key';
                } elseif (str_starts_with($middleware, 'throttle:')) {
                    $limits[] = substr($middleware, 9);
                }
            }
            foreach (array_diff($route->methods(), ['HEAD', 'OPTIONS']) as $method) {
                $rows[] = [
                    'method' => $method, 'path' => '/'.$path, 'access' => $access,
                    'sdk_method' => self::SDK_METHODS[$method.' '.$path] ?? null,
                    'description' => self::DESCRIPTIONS[$method.' '.$path] ?? '',
                    'throttles' => $limits,
                ];
            }
        }

        return $rows;
    }

    /** @return array<string,mixed> */
    public static function features(ModuleManager $modules, Plugins $plugins): array
    {
        $available = $modules->all()->filter(fn (array $row) => $modules->enabled($row['key']))
            ->map(fn (array $row) => Arr::only($row, ['key', 'name', 'description']))->values();

        return [
            'modules' => $available,
            'plugins' => $plugins->availableCatalog(),
            'family_forum' => $modules->enabled('families') && $modules->enabled('discussions'),
        ];
    }

    /** Public integration metadata only. No account, rollout or administrative state.
     * @return array<string,mixed>
     */
    public static function reference(): array
    {
        return [
            'version' => self::VERSION, 'base' => '/'.self::PREFIX,
            'operations' => self::operations(), 'scopes' => OAuthServer::SCOPES,
            'webhooks' => DeveloperWebhooks::EVENTS,
            'packages' => array_map(static fn (array $p) => ['name' => $p['name'], 'kind' => $p['kind'], 'version' => CmsPlugins::VERSION], CmsPlugins::all()),
        ];
    }
}
