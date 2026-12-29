<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\ModeRules;
use App\Support\NetworkModes;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Група 1: режим за обставинами, свій режим на пристрій, ручне перемикання, підказка, вигляд, поділитися. */
class ModeRulesTest extends TestCase
{
    use RefreshDatabase;

    private function user(array $prefs = []): User
    {
        $user = User::factory()->create();
        $user->mergePref(['network_mode' => 'classic', ...$prefs]);
        $user->save();

        return $user->refresh();
    }

    public function test_time_rule_switches_mode_and_handles_midnight(): void
    {
        $user = $this->user(['mode_rules' => [['when' => 'time', 'mode' => 'cinema', 'days' => [5], 'from' => '22:00', 'to' => '02:00']]]);
        $rules = app(ModeRules::class);

        // П’ятниця 23:00 — правило діє; субота 01:00 — ще діє (ніч за п’ятницею); субота 03:00 — ні.
        $this->assertSame('cinema', $rules->matching($user, CarbonImmutable::parse('2026-12-04 23:00', ModeRules::TZ))['mode'] ?? null);
        $this->assertNotNull($rules->matching($user, CarbonImmutable::parse('2026-12-05 01:00', ModeRules::TZ)));
        $this->assertNull($rules->matching($user, CarbonImmutable::parse('2026-12-05 03:00', ModeRules::TZ)));
        $this->assertNull($rules->matching($user, CarbonImmutable::parse('2026-12-03 23:00', ModeRules::TZ)));
    }

    public function test_game_rule_applies_while_playing(): void
    {
        $user = $this->user(['mode_rules' => [['when' => 'game', 'mode' => 'gamer']]]);
        $modes = app(NetworkModes::class);
        $this->assertSame('classic', $modes->for($user)['id']);

        $user->forceFill(['playing_kind' => 'game', 'playing_label' => 'CS2', 'playing_until' => now()->addMinutes(10)])->save();
        $this->assertSame('gamer', $modes->for($user->refresh())['id']);
    }

    public function test_device_mode_follows_header(): void
    {
        $user = $this->user(['device_modes' => ['watch' => 'minimal']]);

        $this->actingAs($user)->getJson('/settings/sections')->assertJsonPath('context.mode', 'classic');
        $this->actingAs($user)->withHeader('X-GameCon-Device', 'watch')->getJson('/settings/sections')
            ->assertJsonPath('context.mode', 'minimal')->assertJsonPath('context.source', 'device');
    }

    public function test_manual_switch_is_temporary_when_rules_decide_and_resume_clears_it(): void
    {
        $user = $this->user(['device_modes' => ['phone' => 'minimal']]);

        $this->actingAs($user)->withHeader('X-GameCon-Device', 'phone')->postJson('/settings/sections/switch', ['mode' => 'cinema'])
            ->assertOk()->assertJsonPath('context.mode', 'cinema')->assertJsonPath('context.source', 'manual');
        $this->assertSame('classic', $user->refresh()->pref('network_mode'), 'Ручне перемикання поверх правил не змінює звичайний вибір.');
        $this->assertNotNull($user->pref('mode_override'));

        $this->actingAs($user)->withHeader('X-GameCon-Device', 'phone')->deleteJson('/settings/sections/switch')
            ->assertOk()->assertJsonPath('context.mode', 'minimal');
    }

    public function test_switch_without_rules_changes_the_choice(): void
    {
        $user = $this->user();
        $this->actingAs($user)->postJson('/settings/sections/switch', ['mode' => 'cinema'])->assertOk();
        $this->assertSame('cinema', $user->refresh()->pref('network_mode'));
        $this->actingAs($user)->postJson('/settings/sections/switch', ['mode' => 'nope'])->assertUnprocessable();
    }

    public function test_misses_lead_to_a_hint_that_can_be_dismissed(): void
    {
        $user = $this->user(['mode_misses' => ['games' => 3, 'party' => 2]]);
        $hint = app(ModeRules::class)->hint($user, app(NetworkModes::class));
        $this->assertNotNull($hint);
        $this->assertNotSame('classic', $hint['mode']);

        $this->actingAs($user)->postJson('/settings/sections/hint/dismiss')->assertOk()->assertJsonPath('hint', null);
    }

    public function test_hidden_section_is_counted_as_a_miss(): void
    {
        $user = $this->user();
        $this->withoutVite();
        $this->actingAs($user)->get('/games')->assertForbidden();
        $this->assertSame(1, (int) ($user->refresh()->pref('mode_misses')['games'] ?? 0));
    }

    public function test_look_follows_mode_and_can_be_turned_off(): void
    {
        $user = $this->user(['network_mode' => 'cinema']);
        $this->assertSame('dark', app(NetworkModes::class)->lookFor($user)['theme'] ?? null);

        $this->actingAs($user)->putJson('/settings/sections/look', ['on' => false])->assertOk();
        $this->assertNull(app(NetworkModes::class)->lookFor($user->refresh()));
    }

    public function test_share_and_import_by_link(): void
    {
        $owner = $this->user(['network_mode' => 'cinema', 'network_extra' => ['music']]);
        $code = $this->actingAs($owner)->getJson('/settings/sections/share')->assertOk()->json('code');

        $friend = $this->user();
        $this->actingAs($friend)->getJson('/settings/sections/shared/'.$code)->assertOk()->assertJsonPath('preview.mode', 'cinema');
        $this->actingAs($friend)->postJson('/settings/sections/import', ['code' => $code])->assertOk();
        $this->assertSame('cinema', $friend->refresh()->pref('network_mode'));
        $this->actingAs($friend)->postJson('/settings/sections/import', ['code' => 'broken!'])->assertUnprocessable();
    }
}
