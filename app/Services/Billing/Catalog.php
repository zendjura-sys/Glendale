<?php

namespace App\Services\Billing;

use App\Models\User;
use App\Services\Phones\PhoneNumbers;
use App\Support\Settings\SiteSettings;

/**
 * Тарифи й товари: базові з config/plus.php, поверх них — правки з адмінки (ціна, строк, назва,
 * «стара» ціна для знижки, позначка, порядок, автопродовження, продаж) і власні тарифи адміністратора.
 * Тут же — правила підписок (коли продовжувати, скільки разів повторювати невдалу оплату).
 */
class Catalog
{
    public const KINDS = ['plus', 'family', 'household', 'gift', 'promo', 'phone', 'balance', 'studio', 'clan', 'dev', 'community', 'cosmetic'];

    /**
     * Що можна оплатити GC Coin (🪙, баланс GameCon): лише GameCon+. Усе інше — напряму карткою через банк.
     * Ще очки йдуть на платні подяки й платну підписку на автора (AuthorSubscriptions, GiftPacks).
     */
    public const POINTS_KINDS = ['plus', 'family', 'household', 'gift'];

    public function payableWithPoints(string $key): bool
    {
        return in_array($this->get($key)['kind'] ?? null, self::POINTS_KINDS, true);
    }

    /**
     * Що застосунок продає разовими товарами Google Play (Монетизація → Разові продукти).
     * ID товару в Play Console = ключ товару тут (studio_month, clan_month…). GameCon+ — окремо підпискою,
     * номери — своїм потоком (phone_*). Ціну в застосунку показує Google Play, не сайт.
     */
    public const PLAY_KINDS = ['family', 'household', 'gift', 'studio', 'clan', 'dev', 'promo', 'balance', 'community', 'cosmetic'];

    /** @return array<string, array{key: string, kind: string, name: string, price: int, days: int}> */
    public function playItems(): array
    {
        $out = [];
        foreach ($this->products() as $key => $p) {
            if ($p['enabled'] && in_array($p['kind'], self::PLAY_KINDS, true) && preg_match('/^[a-z0-9][a-z0-9_.]{0,39}$/', $key) === 1) {
                $out[$key] = ['key' => $key, 'kind' => $p['kind'], 'name' => $p['name'], 'price' => $p['price'], 'days' => $p['days']];
            }
        }

        return $out;
    }

    public const PROMOS = ['top', 'highlight', 'banner'];

    /** Правила підписок за замовчуванням (Адмінка → Білінг → «Тарифи й підписки»). */
    public const RULES = [
        // За скільки годин до кінця періоду списувати продовження.
        'renew_before_hours' => 24,
        // Через скільки годин повторити невдале продовження і скільки разів пробувати.
        'retry_hours' => 24,
        'retry_max' => 3,
        // Скільки годин чекає неоплачене замовлення.
        'order_hours' => 72,
        // Продовжувати збереженою карткою, коли на рахунку не вистачає коштів.
        'card_renewals' => true,
        // Пропонувати зберегти картку під час оплати (для автопродовження).
        'offer_save_card' => true,
        // Пробний період GameCon+ на сайті, днів (0 — вимкнено). Один раз на акаунт, без картки.
        'trial_days' => 7,
        // Значки способів оплати внизу сайту (лише ті, що реально приймає еквайринг).
        'badges' => ['plata', 'visa', 'mastercard', 'apple_pay', 'google_pay'],
    ];

    /** Значки, які можна показати: Visa, Mastercard, Maestro, ПРОСТІР, Apple Pay, Google Pay. */
    public const BADGES = ['plata', 'visa', 'mastercard', 'maestro', 'prostir', 'apple_pay', 'google_pay'];

    public function __construct(private readonly SiteSettings $settings) {}

    /**
     * Усі товари з урахуванням правок адмінки, у порядку показу.
     *
     * @return array<string, array{key: string, kind: string, promo: string|null, name: string, price: int, old_price: int|null, days: int, recurring: bool, enabled: bool, badge: string|null, position: int, custom: bool}>
     */
    public function products(): array
    {
        $overrides = (array) $this->settings->get('billing_products', []);
        $disabled = (array) $this->settings->get('plus_disabled', []);
        $out = [];
        $position = 0;
        foreach ((array) config('plus.products') as $key => $base) {
            $out[(string) $key] = $this->row((string) $key, (array) $base, (array) ($overrides[$key] ?? []), $position++, false, $disabled);
        }
        // Магазин оформлення (config/shop.php): кожен предмет — окремий товар, назавжди, оплата карткою.
        foreach ((array) config('shop.items') as $item => $price) {
            $key = CosmeticsShop::product((string) $item);
            $base = ['kind' => 'cosmetic', 'name' => 'Оформлення · '.str_replace(['shop_', '_'], ['', ' '], (string) $item), 'price' => (int) $price, 'days' => 1];
            $out[$key] = $this->row($key, $base, (array) ($overrides[$key] ?? []), $position++, false, $disabled);
        }
        foreach ($overrides as $key => $row) {
            $row = (array) $row;
            if (isset($out[$key]) || ! in_array($row['kind'] ?? null, self::KINDS, true)) {
                continue;
            }
            $out[(string) $key] = $this->row((string) $key, $row, [], $position++, true, $disabled);
        }
        uasort($out, fn (array $a, array $b) => $a['position'] <=> $b['position']);

        return $out;
    }

    /**
     * @return array{key: string, kind: string, promo: string|null, name: string, price: int, old_price: int|null, days: int, recurring: bool, enabled: bool, badge: string|null, position: int, custom: bool}|null
     */
    public function get(string $key): ?array
    {
        return $this->products()[$key] ?? null;
    }

    /** Ціна в копійках. */
    public function price(string $key): int
    {
        return (int) ($this->get($key)['price'] ?? 0) * 100;
    }

    /**
     * Знижка на GameCon+ для сім’ї, якщо платник (лідер) сам має GameCon+: %, 0 — без знижки.
     * Типово 50 % — так власний GameCon+ лідера окупається, а сім’я отримує бонуси дешевше.
     */
    public function familyPlusDiscount(): int
    {
        return max(0, min(90, (int) $this->settings->get('family_plus_discount', 50)));
    }

    /**
     * Ціна для покупця (копійки): номери з GameCon+ — зі знижкою з Адмінка → Номери;
     * GameCon+ для сім’ї лідеру з власним GameCon+ — зі знижкою familyPlusDiscount().
     */
    public function priceFor(?User $user, string $key): int
    {
        $price = $this->price($key);
        $kind = $this->get($key)['kind'] ?? null;
        $discount = 0;
        if ($user !== null && $user->isPlus()) {
            $discount = match ($kind) {
                'phone' => app(PhoneNumbers::class)->config()['plus_discount'],
                'family' => $this->familyPlusDiscount(),
                default => 0,
            };
        }
        if ($discount > 0) {
            $price = (int) (round($price * (100 - $discount) / 100 / 100) * 100);
        }

        return $price;
    }

    public function enabled(string $key): bool
    {
        return (bool) ($this->get($key)['enabled'] ?? false);
    }

    public function label(string $key): string
    {
        return (string) ($this->get($key)['name'] ?? $key);
    }

    /**
     * Тарифи, які можна продовжувати автоматично: GameCon+ людини чи сім’ї з дозволеним автопродовженням.
     *
     * @return list<string>
     */
    public function renewable(): array
    {
        return array_keys(array_filter(
            $this->products(),
            fn (array $p) => in_array($p['kind'], ['plus', 'family'], true) && $p['recurring'],
        ));
    }

    /**
     * @return array{renew_before_hours: int, retry_hours: int, retry_max: int, order_hours: int, card_renewals: bool, offer_save_card: bool, trial_days: int, badges: list<string>}
     */
    public function rules(): array
    {
        $saved = (array) $this->settings->get('billing_rules', []);
        $int = fn (string $key, int $default): int => array_key_exists($key, $saved) ? max(0, (int) $saved[$key]) : $default;
        $bool = fn (string $key, bool $default): bool => array_key_exists($key, $saved) ? (bool) $saved[$key] : $default;

        return [
            'renew_before_hours' => $int('renew_before_hours', self::RULES['renew_before_hours']),
            'retry_hours' => $int('retry_hours', self::RULES['retry_hours']),
            'retry_max' => $int('retry_max', self::RULES['retry_max']),
            'order_hours' => $int('order_hours', self::RULES['order_hours']),
            'card_renewals' => $bool('card_renewals', self::RULES['card_renewals']),
            'offer_save_card' => $bool('offer_save_card', self::RULES['offer_save_card']),
            'trial_days' => $int('trial_days', self::RULES['trial_days']),
            'badges' => array_key_exists('badges', $saved) ? array_values(array_intersect(self::BADGES, (array) $saved['badges'])) : self::RULES['badges'],
        ];
    }

    /**
     * @param  array<string, mixed>  $base
     * @param  array<string, mixed>  $override
     * @param  array<int|string, mixed>  $disabled
     * @return array{key: string, kind: string, promo: string|null, name: string, price: int, old_price: int|null, days: int, recurring: bool, enabled: bool, badge: string|null, position: int, custom: bool}
     */
    private function row(string $key, array $base, array $override, int $position, bool $custom, array $disabled): array
    {
        $value = fn (string $field, mixed $default = null) => array_key_exists($field, $override) && $override[$field] !== null ? $override[$field] : ($base[$field] ?? $default);
        $kind = (string) $base['kind'];
        $oldPrice = $value('old_price');

        return [
            'key' => $key,
            'kind' => $kind,
            'promo' => $kind === 'promo' ? (string) ($base['promo'] ?? 'top') : null,
            'name' => (string) $value('name', $key),
            'price' => max(1, (int) $value('price', 0)),
            'old_price' => is_numeric($oldPrice) && (int) $oldPrice > 0 ? (int) $oldPrice : null,
            'days' => max(1, (int) $value('days', 30)),
            // Автопродовження має сенс лише для власного GameCon+ і GameCon+ сім’ї.
            // (поле recurring у config/plus.php лишилося від старих платіжних сервісів — його не читаємо).
            'recurring' => in_array($kind, ['plus', 'family'], true) && (! array_key_exists('recurring', $override) || (bool) $override['recurring']),
            'enabled' => (bool) $value('enabled', true) && ! in_array($key, $disabled, true),
            'badge' => is_string($value('badge')) && trim((string) $value('badge')) !== '' ? trim((string) $value('badge')) : null,
            'position' => (int) $value('position', $position),
            'custom' => $custom,
        ];
    }
}
