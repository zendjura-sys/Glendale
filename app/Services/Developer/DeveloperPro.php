<?php

namespace App\Services\Developer;

use App\Http\Middleware\AuthenticateOAuthToken;
use App\Models\DeveloperApp;
use App\Models\User;
use App\Services\Billing\Catalog;
use App\Services\Bots\BotBuilder;
use App\Services\Partners\Partners;
use App\Support\Settings\SiteSettings;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

/**
 * Платний пакет для розробників GameCon Dev Pro (№305): 30 днів, оплата карткою через банк (товар dev_pro_month). Що входить,
 * ціну й ліміти адміністратор обирає в Інтеграціях («Пакет для розробників»):
 * більше застосунків, вищий ліміт API, ШІ-відповіді для форумів і ботів (з місячною квотою),
 * пріоритет у підтримці.
 */
class DeveloperPro
{
    /** Функції пакета → налаштування-перемикач в адмінці й опис для порталу. */
    public const FEATURES = [
        'apps' => ['setting' => 'dev_pro_f_apps', 'label' => 'Більше застосунків'],
        'rate' => ['setting' => 'dev_pro_f_rate', 'label' => 'Вищий ліміт запитів API'],
        'ai' => ['setting' => 'dev_pro_f_ai', 'label' => 'ШІ-відповіді для форуму й ботів'],
        'support' => ['setting' => 'dev_pro_f_support', 'label' => 'Пріоритет у підтримці'],
        'bots' => ['setting' => 'dev_pro_f_bots', 'label' => 'Конструктор ботів: більше команд, розклад, випадкові й ШІ-відповіді'],
    ];

    public const DAYS = 30;

    public const PRODUCT = 'dev_pro_month';

    public function __construct(private readonly SiteSettings $settings) {}

    /** Пакет продається (увімкнено в адмінці й є хоч одна функція). */
    public function offered(): bool
    {
        return $this->settings->get('dev_pro_enabled') === true && $this->features() !== [] && $this->price() > 0 && app(Catalog::class)->enabled(self::PRODUCT);
    }

    /** Ціна за 30 днів, ₴ — товар каталогу (оплата карткою через банк, не балансом). */
    public function price(): int
    {
        return max(0, (int) (app(Catalog::class)->get(self::PRODUCT)['price'] ?? 0));
    }

    /** @return list<string> увімкнені адміністратором функції */
    public function features(): array
    {
        return array_values(array_filter(array_keys(self::FEATURES), fn (string $key) => $this->settings->get(self::FEATURES[$key]['setting']) === true));
    }

    public function until(User $user): ?Carbon
    {
        $value = $user->pref('dev_pro_until');

        return is_string($value) ? Carbon::parse($value) : null;
    }

    public function active(User $user): bool
    {
        return ($this->until($user)?->isFuture() ?? false) || Partners::has($user, 'dev');
    }

    /** Людина з Pro має цю функцію (функцію вимкнули в адмінці — діє одразу для всіх). */
    public function has(User $user, string $feature): bool
    {
        return in_array($feature, $this->features(), true) && $this->active($user);
    }

    public function appsLimit(User $user): int
    {
        return $this->has($user, 'apps') ? max(DeveloperApp::MAX_PER_USER, (int) ($this->settings->get('dev_pro_apps') ?: 30)) : DeveloperApp::MAX_PER_USER;
    }

    /** Ліміт запитів API за хвилину для застосунків власника (кеш на хвилину — без зайвих запитів у БД). */
    public function rateFor(int $ownerId, int $base): int
    {
        return (int) Cache::remember("devpro.rate.{$ownerId}", 60, function () use ($ownerId, $base) {
            $owner = User::query()->find($ownerId);

            return $owner !== null && $this->has($owner, 'rate') ? max($base, (int) ($this->settings->get('dev_pro_rate') ?: 600)) : $base;
        });
    }

    public function aiQuota(): int
    {
        return max(0, (int) ($this->settings->get('dev_pro_ai_quota') ?: 1000));
    }

    /** Скільки ШІ-відповідей власник уже використав цього місяця. */
    public function aiUsed(User $owner): int
    {
        return (int) Cache::get($this->aiKey($owner), 0);
    }

    /** Списати одну ШІ-відповідь із квоти; false — квота вичерпана. */
    public function takeAi(User $owner): bool
    {
        $key = $this->aiKey($owner);
        Cache::add($key, 0, now()->endOfMonth()->addDay());
        if ((int) Cache::get($key, 0) >= $this->aiQuota()) {
            return false;
        }
        Cache::increment($key);

        return true;
    }

    /** Після оплати карткою: продовжити пакет (з поточної дати завершення, якщо ще діє). */
    public function extend(User $user, int $days = self::DAYS): CarbonInterface
    {
        $from = $this->until($user);
        $until = ($from !== null && $from->isFuture() ? $from : now())->copy()->addDays($days);
        $user->mergePref(['dev_pro_until' => $until->toIso8601String()]);
        Cache::forget("devpro.rate.{$user->id}");
        Log::info('developers: pro extended', ['user' => $user->id, 'until' => $until->toIso8601String()]);

        return $until;
    }

    /** Кошти повернули — відняти оплачені дні. */
    public function shorten(User $user, int $days): void
    {
        $until = $this->until($user);
        if ($until !== null && $until->isFuture()) {
            $user->mergePref(['dev_pro_until' => $until->copy()->subDays($days)->max(now())->toIso8601String()]);
            Cache::forget("devpro.rate.{$user->id}");
        }
    }

    /**
     * Для порталу: що входить, ціна, чи діє й до коли.
     *
     * @return array<string, mixed>
     */
    public function card(?User $user): array
    {
        $features = $this->features();

        return [
            'offered' => $this->offered(),
            'price' => $this->price(),
            'product' => self::PRODUCT,
            'days' => self::DAYS,
            'features' => array_map(fn (string $key) => ['key' => $key, 'label' => self::FEATURES[$key]['label']], $features),
            'apps' => in_array('apps', $features, true) ? max(DeveloperApp::MAX_PER_USER, (int) ($this->settings->get('dev_pro_apps') ?: 30)) : null,
            'rate' => in_array('rate', $features, true) ? (int) ($this->settings->get('dev_pro_rate') ?: 600) : null,
            'ai_quota' => in_array('ai', $features, true) ? $this->aiQuota() : null,
            'active' => $user !== null && $this->active($user),
            'until' => $user !== null ? $this->until($user)?->toIso8601String() : null,
            'ai_used' => $user !== null ? $this->aiUsed($user) : 0,
            // Для порівняння «Безкоштовно / Pro» на сторінці оплати.
            'free' => ['apps' => DeveloperApp::MAX_PER_USER, 'rate' => AuthenticateOAuthToken::PER_MINUTE, 'bots' => BotBuilder::FREE],
            'bots' => in_array('bots', $features, true) ? BotBuilder::PRO : null,
        ];
    }

    private function aiKey(User $owner): string
    {
        return 'devpro.ai.'.$owner->id.'.'.now()->format('Y-m');
    }
}
