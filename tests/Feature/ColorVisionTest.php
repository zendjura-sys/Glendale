<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Auth\ApiTokens;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Режим для дальтоників: вибір на сайті й через міст, палітра на <html data-cvd>. */
class ColorVisionTest extends TestCase
{
    use RefreshDatabase;

    public function test_site_saves_mode_and_renders_it_on_html(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->get('/settings/appearance')->assertOk()->assertSee('data-cvd="none"', false);

        $this->actingAs($user)->patch('/settings/color-vision', ['color_vision' => 'deuteranopia'])->assertRedirect();
        $this->assertSame('deuteranopia', $user->refresh()->pref('color_vision'));
        $this->actingAs($user)->get('/settings/appearance')->assertSee('data-cvd="deuteranopia"', false);

        $this->actingAs($user)->patch('/settings/color-vision', ['color_vision' => 'rainbow'])->assertSessionHasErrors('color_vision');
    }

    public function test_app_sets_mode_through_bridge_and_sees_it_in_prefs(): void
    {
        $user = User::factory()->create();
        $token = app(ApiTokens::class)->issue($user, 'android');

        $this->withToken($token)->patchJson('/api/v1/site/settings/color-vision', ['color_vision' => 'protanopia'])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.prefs.color_vision', 'protanopia');
    }
}
