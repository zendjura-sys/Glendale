<?php

namespace Tests\Feature;

use App\Models\PlusPayment;
use App\Models\User;
use App\Models\UserCosmetic;
use App\Services\Billing\Shop;
use App\Services\Billing\Wallet;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** №255: магазин оформлення — назавжди, оплата карткою (не GC Coin), одразу вдягається, без дублів і без боргу. */
class CosmeticsShopTest extends TestCase
{
    use RefreshDatabase;

    /** Оплата пройшла (карткою чи Google Play) — магазин видає товар тим самим Shop. */
    private function paid(User $user, string $product): void
    {
        $shop = app(Shop::class);
        $target = $shop->target($user, $product, []);
        $payment = PlusPayment::query()->create(['provider' => 'monobank', 'provider_id' => 'inv-'.$product, 'user_id' => $user->id, 'product' => $product,
            'target_type' => $shop->targetType($target), 'target_id' => $target->id, 'amount' => 7900, 'currency' => 'UAH', 'status' => PlusPayment::PAID]);
        $shop->grantPaid($payment, $user, $target);
    }

    public function test_buy_by_card_equip_and_limits(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->get('/shop')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('shop/index')->missing('balance')
                ->where('items.0.owned', false)->where('items.0.product', 'cosmetic_frame_shop_neon')->where('items.0.price', 79));

        // GC Coin на оформлення не витрачаються: без згоди — помилка, з балансом — однаково лише картка.
        app(Wallet::class)->credit($user, 10_000, 'topup', 'Тест');
        $this->actingAs($user)->post('/shop/buy', ['key' => 'frame:shop_neon'])->assertSessionHasErrors('consent');
        $this->actingAs($user)->post('/shop/buy', ['key' => 'frame:shop_neon', 'consent' => true])->assertSessionHasErrors('product');
        $this->assertSame(10_000, (int) $user->fresh()->balance);
        $this->assertSame(0, UserCosmetic::query()->count());

        $this->paid($user, 'cosmetic_frame_shop_neon');
        $this->assertSame('shop_neon', $user->fresh()->cosmetics['frame']);
        $this->assertNotNull($user->fresh()->toCard()['cosmetics']['frame']);

        // Удруге те саме — ні; нагороду сезону купити не можна.
        $this->actingAs($user)->post('/shop/buy', ['key' => 'frame:shop_neon', 'consent' => true])->assertSessionHasErrors('item');
        $this->actingAs($user)->post('/shop/buy', ['key' => 'frame:pass_gold', 'consent' => true])->assertSessionHasErrors();

        // Зняти й вдягнути знову; чуже не вдягнеш.
        $this->actingAs($user)->post('/shop/equip', ['type' => 'frame', 'value' => null])->assertRedirect();
        $this->assertArrayNotHasKey('frame', (array) $user->fresh()->cosmetics);
        $this->actingAs($user)->post('/shop/equip', ['type' => 'frame', 'value' => 'shop_lava'])->assertSessionHasErrors('value');
    }
}
