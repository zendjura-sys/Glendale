<?php

namespace Tests\Feature;

use App\Models\NearbyProfile;
use App\Models\User;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Перевірка приватності: ті самі налаштування, що й на інших сторінках, і поради лише по ділу. */
class PrivacyCheckTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    /** @return array<string, array<string, mixed>> картки за ключем */
    private function cards(User $user): array
    {
        $groups = $this->actingAs($user)->getJson('/settings/privacy-check')->assertOk()->json('groups');

        return collect($groups)->flatMap(fn (array $group) => $group['cards'])->keyBy('key')->all();
    }

    private function person(array $over = []): User
    {
        return User::factory()->create([...['is_private' => false, 'city' => 'Львів', 'birthday' => '1995-05-05'], ...$over]);
    }

    public function test_page_opens_and_guests_go_to_login(): void
    {
        $this->get('/settings/privacy-check')->assertRedirect('/login');
        $this->getJson('/api/v1/site/settings/privacy-check')->assertUnauthorized();
        $this->actingAs($this->person())->get('/settings/privacy-check')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('settings/privacy-check')->has('groups', 3)->where('tips', 1));
    }

    public function test_switches_write_the_existing_settings(): void
    {
        $user = $this->person();
        $this->actingAs($user)->putJson('/settings/privacy-check', [
            'private' => true, 'online' => false, 'messages' => 'friends', 'calls' => 'nobody', 'groups' => 'nobody', 'listening' => false,
        ])->assertOk();
        $user->refresh();
        $this->assertTrue($user->is_private);
        $this->assertSame('friends', $user->message_privacy);
        $this->assertSame(['invisible', 'nobody', 'nobody', false], [$user->pref('presence'), $user->pref('call_privacy'), $user->pref('group_add'), $user->pref('show_listening')]);

        $this->putJson('/settings/privacy-check', ['online' => true])->assertOk();
        $this->assertSame('online', $user->refresh()->pref('presence'));
        // «Не турбувати» вже видиме: перемикач його не скидає.
        $user->mergePref(['presence' => 'dnd']);
        $this->putJson('/settings/privacy-check', ['online' => true])->assertOk();
        $this->assertSame('dnd', $user->refresh()->pref('presence'));

        $this->putJson('/settings/privacy-check', ['calls' => 'aliens'])->assertUnprocessable();
    }

    public function test_tips_appear_only_when_there_is_something_to_improve(): void
    {
        $user = $this->person();
        $cards = $this->cards($user);
        $this->assertNull($cards['profile']['tip']);
        $this->assertNull($cards['city']['tip']);
        $this->assertNotNull($cards['second_factor']['tip']);

        $user->forceFill(['is_private' => true, 'two_factor_confirmed_at' => now()])->save();
        $cards = $this->cards($user);
        $this->assertNotNull($cards['city']['tip']);
        $this->assertNull($cards['second_factor']['tip']);
        $this->assertStringContainsString('сторінки немає', $cards['search']['state']);
    }

    public function test_private_profile_is_not_indexed_and_invisible_person_leaks_no_time(): void
    {
        $user = $this->person(['username' => 'quiet', 'last_seen_at' => now()->subHour(), 'preferences' => ['presence' => 'invisible']]);
        $this->get('/quiet')->assertOk()->assertSee('content="index, follow', false)
            ->assertInertia(fn (Assert $page) => $page->where('profile.last_seen_at', null));
        $user->update(['is_private' => true]);
        $this->get('/quiet')->assertOk()->assertSee('content="noindex, follow"', false);
    }

    public function test_safe_mode_keeps_messages_for_friends(): void
    {
        $teen = $this->person(['birthday' => now()->subYears(14)->toDateString(), 'message_privacy' => 'everyone']);
        $cards = $this->cards($teen);
        $this->assertNotNull($cards['profile']['tip']);
        $this->assertSame([], $cards['messages']['controls']);
        $this->assertSame('Безпечний режим увімкнено.', $cards['parental']['state']);
        $this->putJson('/settings/privacy-check', ['messages' => 'everyone'])->assertUnprocessable();

        $parent = $this->person();
        $this->assertArrayNotHasKey('parental', $this->cards($parent));
        DB::table('parent_links')->insert(['parent_id' => $parent->id, 'teen_id' => $teen->id, 'status' => 'active', 'rules' => '{}', 'created_at' => now(), 'updated_at' => now()]);
        $this->assertSame('Підключено дітей: 1.', $this->cards($parent)['parental']['state']);
    }

    public function test_disabled_modules_and_plugins_hide_their_cards_and_fields(): void
    {
        $user = $this->person();
        app(Plugins::class)->set('players_nearby', true);
        NearbyProfile::query()->create(['user_id' => $user->id, 'city' => 'Львів', 'district' => 'Сихів', 'meetups' => false]);
        $cards = $this->cards($user);
        $this->assertStringContainsString('Львів, Сихів', $cards['nearby']['state']);
        $this->putJson('/settings/privacy-check', ['nearby' => true])->assertUnprocessable();
        $this->putJson('/settings/privacy-check', ['nearby' => false])->assertOk();
        $this->assertSame(0, NearbyProfile::query()->count());

        app(Plugins::class)->set('players_nearby', false);
        foreach (['messages', 'music'] as $module) {
            app(ModuleManager::class)->set($module, false);
        }
        $cards = $this->cards($user);
        foreach (['nearby', 'messages', 'calls', 'groups', 'listening', 'phone'] as $key) {
            $this->assertArrayNotHasKey($key, $cards);
        }
        $this->putJson('/settings/privacy-check', ['calls' => 'nobody', 'listening' => false])->assertOk();
        $this->assertSame('everyone', $user->refresh()->pref('call_privacy', 'everyone'));
        $this->assertTrue($user->showsListening());
    }
}
