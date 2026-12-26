<?php

namespace App\Services\Partners;

use App\Models\Clan;
use App\Models\User;
use App\Services\Billing\Catalog;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;

/**
 * Платні пакети «Студія+» (людина) і «Клан+» (клан чи гільдія): оплата карткою через банк
 * (товари studio_month і clan_month у каталозі, Shop::apply продовжує пакет після оплати).
 * Партнерська програма з відповідною групою функцій відкриває їх безкоштовно.
 */
class Packs
{
    /** @return array{label: string, product: string, price: int, days: int, enabled: bool, features: list<string>} */
    public static function pack(string $key): array
    {
        $pack = (array) config("partners.packs.{$key}");
        $product = (array) app(Catalog::class)->get((string) ($pack['product'] ?? ''));

        return [
            'label' => (string) ($pack['label'] ?? $key),
            'product' => (string) ($pack['product'] ?? ''),
            'price' => (int) ($product['price'] ?? 0),
            'days' => (int) ($product['days'] ?? 30),
            'enabled' => (bool) ($product['enabled'] ?? false),
            'features' => array_values(array_map('strval', (array) ($pack['features'] ?? []))),
        ];
    }

    public static function limit(string $key, bool $paid): int
    {
        $pair = (array) config("partners.limits.{$key}");

        return (int) ($pair[$paid ? 1 : 0] ?? 0);
    }

    public static function studioUntil(User $user): ?Carbon
    {
        $value = $user->pref('studio_plus_until');

        return is_string($value) ? Carbon::parse($value) : null;
    }

    public static function studio(?User $user): bool
    {
        return $user !== null && ((self::studioUntil($user)?->isFuture() ?? false) || Partners::has($user, 'studio'));
    }

    public static function clan(Clan $clan): bool
    {
        return ($clan->plus_until?->isFuture() ?? false) || Partners::has($clan->owner_id, 'clan');
    }

    /** Після оплати карткою: продовжити «Студія+» (з поточної дати завершення, якщо ще діє). */
    public function extendStudio(User $user, int $days): CarbonInterface
    {
        $from = self::studioUntil($user);
        $until = ($from !== null && $from->isFuture() ? $from : now())->copy()->addDays($days);
        $user->mergePref(['studio_plus_until' => $until->toIso8601String()]);
        Log::info('packs: studio extended', ['user' => $user->id, 'until' => $until->toIso8601String()]);

        return $until;
    }

    public function extendClan(Clan $clan, int $days): CarbonInterface
    {
        $from = $clan->plus_until;
        $until = ($from !== null && $from->isFuture() ? $from : now())->copy()->addDays($days);
        $clan->update(['plus_until' => $until]);
        Log::info('packs: clan extended', ['clan' => $clan->id, 'until' => $until->toIso8601String()]);

        return $until;
    }

    /** Кошти повернули — відняти оплачені дні. */
    public function shortenStudio(User $user, int $days): void
    {
        $until = self::studioUntil($user);
        if ($until !== null && $until->isFuture()) {
            $user->mergePref(['studio_plus_until' => $until->copy()->subDays($days)->max(now())->toIso8601String()]);
        }
    }

    public function shortenClan(Clan $clan, int $days): void
    {
        if ($clan->plus_until !== null && $clan->plus_until->isFuture()) {
            $clan->update(['plus_until' => $clan->plus_until->copy()->subDays($days)->max(now())]);
        }
    }

    /** @return array<string, mixed> */
    public static function studioCard(?User $user): array
    {
        $pack = self::pack('studio');

        return [...$pack, 'active' => self::studio($user), 'until' => $user ? self::studioUntil($user)?->toIso8601String() : null, 'by_partner' => Partners::has($user, 'studio')];
    }

    /** @return array<string, mixed> */
    public static function clanCard(Clan $clan): array
    {
        $pack = self::pack('clan');

        return [...$pack, 'active' => self::clan($clan), 'until' => $clan->plus_until?->toIso8601String(), 'by_partner' => Partners::has($clan->owner_id, 'clan')];
    }
}
