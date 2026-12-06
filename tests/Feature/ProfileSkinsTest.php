<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Plus\Plus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Скіни профілю: безкоштовні, за рівнем, у GameCon+; що бачать гості сторінки. */
class ProfileSkinsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    public function test_catalog_marks_locked_skins_and_free_skin_applies_to_profile(): void
    {
        $user = User::factory()->create();
        $viewer = User::factory()->create();

        $catalog = $this->actingAs($user)->getJson('/settings/profile-skin')->assertOk()
            ->assertJsonPath('selected', null)->assertJsonPath('level', 0)->json('skins');
        $locked = array_column($catalog, 'locked', 'id');
        $this->assertFalse($locked['ocean']);
        $this->assertTrue($locked['neon']);
        $this->assertTrue($locked['royal']);
        $this->assertFalse($locked['gta6']);
        // У кожного скіна є картинка й мініатюра для кнопки вибору — і файли справді лежать у public.
        foreach ($catalog as $skin) {
            $this->assertNotNull($skin['thumb'], $skin['id']);
            $this->assertFileExists(public_path('images/skins/'.$skin['id'].'.webp'));
            $this->assertFileExists(public_path('images/skins/'.$skin['id'].'-thumb.webp'));
        }

        $this->actingAs($user)->putJson('/settings/profile-skin', ['skin' => 'ocean'])->assertOk()->assertJsonPath('selected', 'ocean');
        $this->actingAs($viewer)->withHeader('X-Inertia-Partial-Component', 'profile/show')->get(route('profile.show', $user))
            ->assertInertia(fn (Assert $page) => $page
                ->where('profile.accent', config('profile_skins.skins.ocean.colors'))
                ->where('profile.pattern', 'waves')
                ->where('profile.skin_image', asset('images/skins/ocean.webp')));

        $this->actingAs($user)->putJson('/settings/profile-skin', ['skin' => null])->assertOk();
        $this->assertNull($user->fresh()->pref('profile_skin'));
        $this->actingAs($user)->putJson('/settings/profile-skin', ['skin' => 'rainbow'])->assertUnprocessable();
    }

    public function test_level_skin_opens_with_profile_level(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/profile-skin', ['skin' => 'sunset'])
            ->assertUnprocessable()->assertJsonPath('errors.skin.0', 'Цей скін відкривається з 10 рівня профілю.');

        $user->mergePref(['level_seen' => 12]);
        $this->actingAs($user)->putJson('/settings/profile-skin', ['skin' => 'sunset'])->assertOk();
        $this->actingAs(User::factory()->create())->withHeader('X-Inertia-Partial-Component', 'profile/show')->get(route('profile.show', $user))
            ->assertInertia(fn (Assert $page) => $page->where('profile.header_fx', 'aurora'));

        // Рівень упав — скін просто не діє, вибір не стирається.
        $user->mergePref(['level_seen' => 3]);
        $this->actingAs(User::factory()->create())->withHeader('X-Inertia-Partial-Component', 'profile/show')->get(route('profile.show', $user->fresh()))
            ->assertInertia(fn (Assert $page) => $page->where('profile.header_fx', null));
        $this->assertSame('sunset', $user->fresh()->pref('profile_skin'));
    }

    public function test_plus_skin_needs_gamecon_plus(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/profile-skin', ['skin' => 'void'])
            ->assertUnprocessable()->assertJsonPath('errors.skin.0', 'Цей скін — у GameCon+.');

        app(Plus::class)->grant($user, 30, 'admin');
        $this->actingAs($user->fresh())->putJson('/settings/profile-skin', ['skin' => 'void'])->assertOk();
    }
}
