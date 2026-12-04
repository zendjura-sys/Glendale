<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** «Мій GameCon»: пресет або свій набір із цілей, додаткові функції поверх, залежності, «Ще в GameCon». */
class NetworkSectionsTest extends TestCase
{
    use RefreshDatabase;

    private function modulesOf(User $user): array
    {
        app(ModuleManager::class)->flush();

        return app(NetworkModes::class)->modulesFor($user->fresh());
    }

    public function test_family_goal_brings_chats_and_events_but_not_cinema(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/sections', ['mode' => 'custom', 'goals' => ['family']])
            ->assertOk()->assertJsonPath('choice.mode', 'custom');

        $mods = $this->modulesOf($user);
        $this->assertContains('families', $mods);
        $this->assertContains('messages', $mods);
        $this->assertContains('events', $mods);
        $this->assertNotContains('cinema', $mods);
        $this->assertNotContains('music', $mods);
    }

    public function test_extra_sections_work_on_top_of_a_preset(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/sections', ['mode' => 'classic', 'extra' => ['cinema', 'feature:live']])->assertOk();
        $user = $user->fresh();
        $this->assertContains('cinema', $this->modulesOf($user));
        $this->assertTrue(app(NetworkModes::class)->featuresFor($user)['live']);
        $this->assertNotContains('games', $this->modulesOf($user));
    }

    public function test_more_in_gamecon_lists_hidden_sections_and_adds_one_from_the_app(): void
    {
        $user = User::factory()->create();
        $user->mergePref(['network_mode' => 'minimal']);
        $token = app(ApiTokens::class)->issue($user, 'android');

        $state = $this->withToken($token)->getJson('/api/v1/site/settings/sections')->assertOk();
        $this->assertContains('music', array_column($state->json('catalog'), 'key'));

        $this->withToken($token)->postJson('/api/v1/site/settings/sections/add', ['key' => 'music'])->assertOk()
            ->assertJsonPath('choice.extra', ['music']);
        $this->assertContains('music', $this->modulesOf($user));
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.network_chosen', true);
    }

    public function test_custom_without_goals_is_rejected_and_start_step_accepts_goals(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/sections', ['mode' => 'custom'])->assertStatus(422);
        $this->actingAs($user)->post('/start/mode', ['mode' => 'custom', 'goals' => ['music', 'social']])->assertRedirect();
        $mods = $this->modulesOf($user);
        $this->assertContains('music', $mods);
        $this->assertContains('messages', $mods);
        $this->assertNotContains('families', $mods);
    }

    public function test_admin_edits_goals_and_people_get_them(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $this->actingAs(User::factory()->create())->put('/admin/modes/goals', ['goals' => []])->assertForbidden();
        $this->actingAs($admin)->get('/admin/modes')->assertOk()->assertInertia(fn ($page) => $page->has('goals', 7));

        $this->actingAs($admin)->put('/admin/modes/goals', ['goals' => [
            ['id' => 'radio', 'name' => 'Радіо', 'description' => '', 'icon' => 'music-2', 'modules' => ['music'], 'features' => []],
        ]])->assertSessionHasNoErrors();
        $this->assertSame(['radio'], array_column(app(NetworkModes::class)->goals(), 'id'));

        $this->actingAs($admin)->post('/admin/modes/goals/reset')->assertSessionHasNoErrors();
        $this->assertCount(7, app(NetworkModes::class)->goals());
    }

    public function test_hidden_section_offers_to_add_it_instead_of_not_found(): void
    {
        $this->withoutVite();
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/sections', ['mode' => 'custom', 'goals' => ['family']])->assertOk();
        $user = $user->fresh();

        $this->actingAs($user)->get('/music')->assertForbidden()
            ->assertInertia(fn ($page) => $page->component('section-hidden')->where('section.key', 'music'));
        $this->actingAs($user)->getJson('/music')->assertForbidden()
            ->assertJsonPath('code', 'section_hidden')->assertJsonPath('section.key', 'music');

        $this->actingAs($user)->postJson('/settings/sections/add', ['key' => 'music'])->assertOk();
        $this->actingAs($user->fresh())->get('/music')->assertOk();
    }

    public function test_admin_sees_what_people_choose(): void
    {
        $a = User::factory()->create();
        $this->actingAs($a)->putJson('/settings/sections', ['mode' => 'custom', 'goals' => ['music', 'family']])->assertOk();
        $b = User::factory()->create();
        $this->actingAs($b)->putJson('/settings/sections', ['mode' => 'classic', 'extra' => ['cinema']])->assertOk();
        User::factory()->create();

        $stats = app(NetworkModes::class)->stats();
        $this->assertSame(3, $stats['total']);
        $this->assertSame(2, $stats['chosen']);
        $this->assertSame(1, $stats['custom']);
        $this->assertSame(1, $stats['with_extra']);
        $this->assertSame(1, $stats['goals']['music']);
        $this->assertSame(1, $stats['extra']['cinema']);
        $this->assertSame(1, $stats['modes']['classic']);
    }

    public function test_watch_pulse_works_in_any_mode(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/sections', ['mode' => 'custom', 'goals' => ['music']])->assertOk();
        $this->assertNotContains('families', $this->modulesOf($user->fresh()));
        $token = app(ApiTokens::class)->issue($user->fresh(), 'watch');
        $this->withToken($token)->getJson('/api/v1/me/pulse-widget')->assertOk()->assertJsonStructure(['friends_online', 'notifications']);
        // Лобі «Зараз», меню й рейка в застосунку — без «Ігор».
        $this->assertNotContains('games', $this->modulesOf($user->fresh()));
        $this->withToken($token)->getJson('/api/v1/site/me/now')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/me/hub')->assertOk();
        $this->withToken($token)->getJson('/api/v1/site/me/rail')->assertOk();
        // «Граю в…» з ПК — теж без «Сім’ї».
        $this->withToken($token)->postJson('/api/v1/me/playing/pc', ['title' => 'Counter-Strike 2'])->assertOk();
    }
}
