<?php

namespace App\Services\Billing;

use App\Models\User;
use App\Models\UserCosmetic;
use App\Services\Quests\SeasonPass;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Магазин оформлення (№255): рамки, кольори ніку, значки й ефекти шапки — назавжди, оплата
 * карткою через банк (товари cosmetic_* у Catalog). Куплене лягає в той самий інвентар, що й нагороди сезону (UserCosmetic), і вдягається
 * так само. Лише сайт: у застосунку купують тільки через Google Play.
 */
class CosmeticsShop
{
    public function __construct(private readonly SeasonPass $season) {}

    /**
     * Вітрина з цінами, «куплено» й «вдягнуто».
     *
     * @return list<array<string, mixed>>
     */
    public function catalog(?User $user): array
    {
        $owned = $user ? UserCosmetic::query()->where('user_id', $user->id)->get(['type', 'value'])
            ->map(fn (UserCosmetic $c) => $c->type.':'.$c->value)->all() : [];
        $equipped = $user && is_array($user->cosmetics) ? $user->cosmetics : [];
        $out = [];
        foreach ((array) config('shop.items') as $key => $price) {
            [$type, $value] = explode(':', (string) $key, 2) + [1 => ''];
            $item = $this->season->reward(['type' => $type, 'value' => $value]);
            if ($item === null) {
                continue;
            }
            $out[] = [
                ...$item,
                'key' => (string) $key,
                'product' => self::product((string) $key),
                // Ціна в гривнях — з каталогу (адмін може змінити в Білінг → Товари).
                'price' => (int) (app(Catalog::class)->get(self::product((string) $key))['price'] ?? $price),
                'owned' => in_array($key, $owned, true),
                'equipped' => ($equipped[$type] ?? null) === $value,
            ];
        }

        return $out;
    }

    /** Товар каталогу для предмета «тип:значення» (cosmetic_frame_shop_neon). */
    public static function product(string $item): string
    {
        return 'cosmetic_'.str_replace(':', '_', $item);
    }

    /** Предмет «тип:значення» за товаром каталогу або null. */
    public static function itemOf(string $product): ?string
    {
        foreach (array_keys((array) config('shop.items')) as $item) {
            if (self::product((string) $item) === $product) {
                return (string) $item;
            }
        }

        return null;
    }

    /** Перевірка перед оплатою карткою: такий предмет є в магазині, і його ще немає в людини. */
    public function assertBuyable(User $user, string $product): void
    {
        $item = self::itemOf($product);
        [$type, $value] = explode(':', (string) $item, 2) + [1 => ''];
        if ($item === null || $this->season->reward(['type' => $type, 'value' => $value]) === null) {
            throw ValidationException::withMessages(['item' => 'Такого оформлення в магазині немає.']);
        }
        if (UserCosmetic::query()->where('user_id', $user->id)->where('type', $type)->where('value', $value)->exists()) {
            throw ValidationException::withMessages(['item' => 'Це оформлення вже у вас є.']);
        }
    }

    /** Після оплати карткою (чи Google Play): предмет в інвентар і одразу вдягнути. */
    public function grant(User $user, string $product): void
    {
        $item = self::itemOf($product);
        if ($item === null) {
            return;
        }
        [$type, $value] = explode(':', $item, 2) + [1 => ''];
        DB::transaction(function () use ($user, $type, $value) {
            UserCosmetic::query()->firstOrCreate(['user_id' => $user->id, 'type' => $type, 'value' => $value], ['source' => 'shop']);
        });
        $this->season->equip($user, $type, $value);
    }

    /** Кошти повернули — предмет зникає з інвентаря й знімається. */
    public function takeBack(User $user, string $product): void
    {
        $item = self::itemOf($product);
        if ($item === null) {
            return;
        }
        [$type, $value] = explode(':', $item, 2) + [1 => ''];
        UserCosmetic::query()->where('user_id', $user->id)->where('type', $type)->where('value', $value)->where('source', 'shop')->delete();
        $equipped = is_array($user->cosmetics) ? $user->cosmetics : [];
        if (($equipped[$type] ?? null) === $value) {
            unset($equipped[$type]);
            $user->forceFill(['cosmetics' => $equipped ?: null])->save();
        }
    }
}
