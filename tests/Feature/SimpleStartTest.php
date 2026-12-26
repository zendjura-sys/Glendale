<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\NetworkModes;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Простий старт (T6): новачок перший тиждень бачить головне й один вибраний розділ. */
class SimpleStartTest extends TestCase
{
    use RefreshDatabase;

    private function newcomer(): User
    {
        $user = User::factory()->create();
        $user->mergePref(['onboarded' => false]);

        return $user->refresh();
    }

    /** @return list<string> */
    private function sees(User $user): array
    {
        return app(NetworkModes::class)->modulesFor($user->refresh());
    }

    public function test_a_newcomer_sees_only_the_essentials_and_one_chosen_section_for_a_week(): void
    {
        $this->withoutVite();
        $user = $this->newcomer();
        $this->actingAs($user)->get('/start/mode')->assertInertia(fn (Assert $page) => $page->has('simpleSections.0.name'));
        // Далі — вибір ігор: «його гра» є в простому старті завжди.
        $this->actingAs($user)->post('/start/mode', ['simple' => true, 'section' => 'music'])->assertRedirect('/start');
        $this->assertEqualsCanonicalizing(['profile', 'feed', 'friends', 'people', 'messages', 'games', 'music'], $this->sees($user));
        $this->actingAs($user)->post('/start/skip');

        $this->actingAs($user)->get('/music')->assertOk();
        $this->actingAs($user)->get('/families')->assertForbidden()->assertInertia(fn (Assert $page) => $page->component('section-hidden'));
        $this->actingAs($user)->get('/feed')->assertInertia(fn (Assert $page) => $page
            ->where('simpleStart.more', fn ($more) => collect($more)->pluck('key')->contains('families') && ! collect($more)->pluck('key')->contains('music'))
            // Кроки новачка не ведуть у розділи, яких він не бачить.
            ->where('newcomer.steps', fn ($steps) => collect($steps)->pluck('key')->contains('friend') && ! collect($steps)->pluck('key')->contains('community')));

        // Додав сім’ї — разом із подіями, без яких вони не працюють; простий старт триває.
        $this->actingAs($user)->post('/settings/sections/add', ['key' => 'families']);
        $this->assertContains('families', $this->sees($user));
        $this->assertNotContains('clans', $this->sees($user));

        $this->travel(NetworkModes::SIMPLE_DAYS)->days();
        $this->travel(1)->minutes();
        $this->assertContains('clans', $this->sees($user));
        $this->actingAs($user)->get('/feed')->assertInertia(fn (Assert $page) => $page->where('simpleStart', null));
    }

    public function test_show_all_and_an_own_mode_end_it_at_once(): void
    {
        $user = $this->newcomer();
        $this->actingAs($user)->post('/start/mode', ['simple' => true])->assertSessionHasNoErrors();
        $this->assertNotContains('music', $this->sees($user));
        $this->actingAs($user)->delete('/settings/sections/simple');
        $this->assertContains('music', $this->sees($user));

        app(NetworkModes::class)->startSimple($user, null);
        $this->actingAs($user)->post('/settings/sections/switch', ['mode' => 'classic']);
        $this->assertContains('music', $this->sees($user));
        $this->assertNull(app(NetworkModes::class)->simple($user));
    }

    public function test_existing_people_are_not_touched_and_cannot_fall_into_it(): void
    {
        $user = User::factory()->create(['created_at' => now()->subMonths(2)]);
        $before = $this->sees($user);
        $this->actingAs($user)->putJson('/settings/sections/simple', ['section' => 'music'])->assertForbidden();
        $this->actingAs($user)->post('/start/mode', ['simple' => true, 'section' => 'music'])->assertSessionHasErrors('mode');
        $this->assertSame($before, $this->sees($user));
        $this->assertContains('clans', $before);
    }

    public function test_the_app_offers_the_same_start(): void
    {
        $user = $this->newcomer();
        $this->withToken(app(ApiTokens::class)->issue($user, 'android'));
        $this->getJson('/api/v1/site/settings/sections')->assertOk()->assertJsonPath('simple', null)->assertJsonStructure(['simple_sections' => [['key', 'name', 'description']]]);
        $this->putJson('/api/v1/site/settings/sections/simple', ['section' => 'nope'])->assertUnprocessable();
        $this->putJson('/api/v1/site/settings/sections/simple', ['section' => 'families'])->assertOk();
        $this->assertSame('interests', $this->getJson('/api/v1/me')->json('user.onboarding'));
        $this->assertContains('families', $this->getJson('/api/v1/me')->json('user.modules'));
        $this->assertNotContains('music', $this->getJson('/api/v1/me')->json('user.modules'));
        $this->assertNotNull($this->getJson('/api/v1/feed')->json('simple_start.until'));
        $this->deleteJson('/api/v1/site/settings/sections/simple')->assertOk();
        $this->assertContains('music', $this->getJson('/api/v1/me')->json('user.modules'));
    }
}
