<?php

namespace App\Services\Auth;

use App\Models\ApiToken;
use App\Models\Clan;
use App\Models\Community;
use App\Models\DeveloperApp;
use App\Models\DeveloperToken;
use App\Models\Family;
use App\Models\GtaServer;
use App\Models\LoginEvent;
use App\Models\User;
use App\Models\UserSession;
use App\Services\Developer\OAuthServer;
use App\Support\Plugins\Plugins;

/**
 * Перевірка безпеки акаунта одним екраном: пароль, пошта, 2FA чи ключ доступу, сесії,
 * підключені застосунки, невдалі входи й довірені друзі. Лідерам сімей і власникам серверів
 * двофакторний захист обов’язковий для небезпечних дій (видалення, передача).
 */
class SecurityCheck
{
    /** Чи захищений акаунт другим фактором: 2FA або ключ доступу (passkey). */
    public static function hasSecondFactor(User $user): bool
    {
        return $user->two_factor_confirmed_at !== null || $user->passkeys()->exists();
    }

    /** Від скількох учасників клан чи спільнота вважається великою. */
    public const BIG_GROUP = 10;

    /** Лідер сім’ї, великого клану чи спільноти або власник сервера — для них 2FA обов’язковий на небезпечних діях. */
    public static function isLeader(User $user): bool
    {
        return Family::query()->where('owner_id', $user->id)->exists()
            || Clan::query()->where('owner_id', $user->id)->where('members_count', '>=', self::BIG_GROUP)->exists()
            || Community::query()->where('owner_id', $user->id)->where('members_count', '>=', self::BIG_GROUP)->exists()
            || GtaServer::query()->where('owner_id', $user->id)->exists();
    }

    /** Від скількох підключених людей чи груп з ботом застосунок вважається «бойовим». */
    public const LIVE_APP_USERS = 10;

    /**
     * Ключі «бойового» застосунку (багато людей, бот у групах чи в каталозі) змінюють лише з 2FA:
     * укравши пароль, не можна забрати токени чи підмінити вебхук.
     */
    public static function developerNeeds2fa(User $user, DeveloperApp $app): bool
    {
        if (! app(Plugins::class)->on('developer_2fa') || self::hasSecondFactor($user)) {
            return false;
        }

        return self::liveApp($app);
    }

    public static function liveApp(DeveloperApp $app): bool
    {
        return $app->bot_listed
            || $app->botInstalls()->where('target_type', '!=', 'user')->count() >= 3
            || DeveloperToken::query()->where('developer_app_id', $app->id)->whereNull('revoked_at')->distinct()->count('user_id') >= self::LIVE_APP_USERS;
    }

    public static function leaderNeeds2fa(User $user): bool
    {
        return app(Plugins::class)->on('leader_2fa') && self::isLeader($user) && ! self::hasSecondFactor($user);
    }

    /**
     * @return array{score: int, total: int, items: list<array{key: string, label: string, ok: bool, level: string, hint: string, href: string}>}
     */
    public function for(User $user): array
    {
        $leader = self::isLeader($user);
        $second = self::hasSecondFactor($user);
        $sessions = UserSession::query()->where('user_id', $user->id)->count() + ApiToken::query()->where('user_id', $user->id)->count();
        $failed = LoginEvent::query()->where('user_id', $user->id)->where('success', false)->where('created_at', '>=', now()->subDays(7))->count();
        $apps = count(app(OAuthServer::class)->connected($user));
        $trusted = count(app(FriendRecovery::class)->contactIds($user));

        $items = [
            ['key' => 'password', 'label' => 'Пароль', 'ok' => $user->password !== null && $user->password !== '',
                'level' => 'warn', 'hint' => 'Задайте пароль — він знадобиться, якщо вхід через Google чи Discord стане недоступним.', 'href' => '/settings/security'],
            ['key' => 'email', 'label' => 'Пошта підтверджена', 'ok' => $user->hasVerifiedEmail(),
                'level' => 'warn', 'hint' => 'Підтвердьте пошту — на неї приходять листи про нові входи й відновлення.', 'href' => '/settings/profile'],
            ['key' => 'second_factor', 'label' => $leader ? 'Двофакторний захист (обов’язково для лідерів)' : 'Двофакторний захист або ключ доступу', 'ok' => $second,
                'level' => $leader ? 'danger' : 'warn', 'hint' => $leader ? 'Ви лідер сім’ї чи власник сервера: без 2FA не вийде видалити чи передати їх.' : 'Код із застосунку чи ключ доступу захистить, навіть якщо пароль вкрадуть.', 'href' => '/settings/security'],
            ['key' => 'sessions', 'label' => "Активні входи: {$sessions}", 'ok' => $sessions <= 5,
                'level' => 'warn', 'hint' => 'Завершіть входи, які не впізнаєте.', 'href' => '/settings/account'],
            ['key' => 'failed', 'label' => $failed > 0 ? "Невдалі спроби входу за тиждень: {$failed}" : 'Невдалих спроб входу немає', 'ok' => $failed < 3,
                'level' => 'warn', 'hint' => 'Хтось підбирав пароль — змініть його й увімкніть 2FA.', 'href' => '/settings/security'],
            ['key' => 'apps', 'label' => "Підключені застосунки: {$apps}", 'ok' => true,
                'level' => 'ok', 'hint' => 'Перегляньте, кому дали доступ, і відключіть зайві.', 'href' => '/settings/connected-apps'],
        ];
        if (app(Plugins::class)->on('friend_recovery')) {
            $items[] = ['key' => 'trusted', 'label' => "Довірені друзі для відновлення: {$trusted}", 'ok' => $trusted >= FriendRecovery::MIN,
                'level' => 'warn', 'hint' => 'Оберіть 3–5 друзів — вони допоможуть повернути акаунт, якщо забудете пароль.', 'href' => '/settings/security#trusted'];
        }

        return [
            'score' => count(array_filter($items, fn (array $i) => $i['ok'])),
            'total' => count($items),
            'items' => array_values(array_map(fn (array $i) => [...$i, 'level' => $i['ok'] ? 'ok' : $i['level']], $items)),
        ];
    }
}
