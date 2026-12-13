<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\AndroidCarousel;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AndroidCarouselTest extends TestCase
{
    use RefreshDatabase;

    public function test_carousel_enforces_admin_order_and_account_permissions(): void
    {
        $url = '/admin/android/carousel';
        $cards = ['music', 'tournaments', 'families', 'ready', 'games'];
        $this->actingAs(User::factory()->create())->putJson($url, compact('cards'))->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        foreach ([['cinema'], ['games', 'games'], ['https://example.org']] as $bad) {
            $this->putJson($url, ['cards' => $bad])->assertUnprocessable();
        }
        $this->put($url, compact('cards'))->assertRedirect();
        $this->assertSame($cards, AndroidCarousel::selected());
        $this->assertSame(['music', 'games'], AndroidCarousel::visible(['games', 'music', 'servers'], []));
        $this->assertSame(['tournaments', 'ready', 'games'], AndroidCarousel::visible(['games', 'servers'], ['ready_to_play' => true, 'server_tournaments' => true]));
        $this->put($url, ['cards' => []])->assertRedirect();
        $this->assertSame([], AndroidCarousel::selected());
    }

    public function test_android_settings_are_restricted_and_do_not_overwrite_other_store_links(): void
    {
        $this->actingAs(User::factory()->create())->get('/admin/android')->assertForbidden();
        $this->actingAs(User::factory()->admin()->create())->get('/admin/android')->assertOk()->assertInertia(fn ($page) => $page->component('admin/android')->has('providers', 2)->has('cards', 11));
        $url = '/admin/design/app-links';
        $this->put($url, ['scope' => 'other', 'windows' => 'https://example.org/pc'])->assertRedirect();
        $this->put($url, ['scope' => 'android', 'apk' => 'https://example.org/a', 'windows' => 'https://example.org/other'])->assertRedirect();
        $settings = app(SiteSettings::class);
        $this->assertSame('https://example.org/pc', $settings->appLinks()['windows']);
        $this->put($url, ['scope' => 'other', 'windows' => null])->assertRedirect();
        $this->assertSame(['apk' => 'https://example.org/a'], $settings->appLinks());
    }
}
