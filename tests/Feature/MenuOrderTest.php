<?php

namespace Tests\Feature;

use App\Http\Controllers\Settings\NavigationController;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** «Лобі v2»: свій порядок розділів у меню — однаковий на сайті, в застосунку й ПК. */
class MenuOrderTest extends TestCase
{
    use RefreshDatabase;

    public function test_apply_order_keeps_unknown_sections_near_their_neighbours(): void
    {
        $items = array_map(fn (string $k) => ['key' => $k], ['profile', 'feed', 'messages', 'friends', 'games']);
        $sorted = NavigationController::applyOrder($items, ['games', 'feed', 'profile']);

        $this->assertSame(['games', 'feed', 'messages', 'friends', 'profile'], array_column($sorted, 'key'));
        $this->assertSame($items, NavigationController::applyOrder($items, []));
    }

    public function test_user_reorders_menu_and_resets(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->put('/settings/navigation/order', ['order' => ['nope']])->assertSessionHasErrors('order.0');
        $this->actingAs($user)->put('/settings/navigation/order', ['order' => ['friends', 'profile']])->assertSessionHasNoErrors();
        $this->assertSame(['friends', 'profile'], $user->fresh()->pref('menu_order'));

        $this->actingAs($user)->get('/settings/navigation')->assertOk()->assertInertia(function (Assert $page) {
            $keys = array_column($page->toArray()['props']['nav'], 'key');
            $this->assertLessThan(array_search('profile', $keys, true), array_search('friends', $keys, true));
        });

        $this->actingAs($user)->put('/settings/navigation/order', ['order' => []])->assertSessionHasNoErrors();
        $this->assertSame([], NavigationController::menuOrder($user->fresh()));
    }
}
