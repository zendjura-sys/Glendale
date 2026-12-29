<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\PlayerPath;
use App\Models\User;
use App\Services\Clans\ClanService;
use App\Services\Families\FamilyService;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** «Шлях гравця»: власник вмикає сам, рядки можна ховати, періоди не губляться. */
class PlayerPathTest extends TestCase
{
    use RefreshDatabase;

    private function family(User $owner, string $name = 'Moretti', string $tag = 'MRT'): Family
    {
        $server = GtaServer::query()->firstOrCreate(['slug' => 'nova-rp'], ['name' => 'Nova RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);

        return app(FamilyService::class)->create($owner, ['server_id' => $server->id, 'name' => $name, 'tag' => $tag, 'rp_nickname' => 'Wo_Lf', 'static_id' => '7']);
    }

    private function join(Family $family, User $user): FamilyMember
    {
        return FamilyMember::query()->create(['family_id' => $family->id, 'user_id' => $user->id, 'rp_nickname' => 'To_Ny', 'static_id' => '9', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
    }

    /** @return list<array<string, mixed>>|null */
    private function path(User $user, User $viewer): ?array
    {
        $this->app->forgetScopedInstances();

        return $this->actingAs($viewer)->getJson("/u/{$user->username}/social")->assertOk()->json('path');
    }

    public function test_block_is_off_until_the_person_turns_it_on(): void
    {
        $user = User::factory()->create();
        $friend = User::factory()->create();
        $this->join($this->family($friend), $user);

        $this->assertNull($this->path($user, $friend));
        $this->actingAs($user)->patchJson('/settings/social', ['show_path' => true])->assertOk();
        $rows = $this->path($user->fresh(), $friend);
        $this->assertCount(1, $rows);
        $this->assertSame('Moretti', $rows[0]['name']);
        $this->assertNull($rows[0]['to']);
        $this->assertArrayNotHasKey('hidden', $rows[0]);

        $this->actingAs($friend)->patchJson('/settings/social/path/'.$rows[0]['id'], ['hidden' => true])->assertNotFound();
        $this->actingAs($user->fresh())->patchJson('/settings/social/path/'.$rows[0]['id'], ['hidden' => true])->assertOk();
        $this->assertNull($this->path($user->fresh(), $friend));
        $this->actingAs($user->fresh())->getJson('/settings/social')->assertJsonPath('path.on', true)->assertJsonPath('path.items.0.hidden', true);
    }

    public function test_return_keeps_both_periods_with_last_rank(): void
    {
        $this->travelTo('2026-03-01 12:00:00');
        $user = User::factory()->create();
        $leader = User::factory()->create();
        $family = $this->family($leader);
        $member = $this->join($family, $user);
        $member->update(['rank' => 5]);
        $this->travelTo('2026-05-01 12:00:00');
        $member->update(['status' => FamilyMember::STATUS_KICKED, 'left_at' => now()]);
        $this->travelTo('2026-08-01 12:00:00');
        $member->update(['status' => FamilyMember::STATUS_ACTIVE, 'rank' => 1, 'joined_at' => now(), 'left_at' => null]);
        $user->mergePref(['show_path' => true]);

        $rows = $this->path($user->fresh(), $leader);
        $this->assertCount(2, $rows);
        $this->assertNull($rows[0]['to']);
        $this->assertSame($family->rankTitle(1), $rows[0]['rank']);
        $this->assertSame($family->rankTitle(5), $rows[1]['rank']);
        $this->assertStringStartsWith('2026-05-01', $rows[1]['to']);
        $this->assertStringNotContainsString('kick', (string) json_encode($rows));
    }

    public function test_deleted_family_keeps_its_name_without_a_link(): void
    {
        $user = User::factory()->create();
        $leader = User::factory()->create();
        $family = $this->family($leader);
        $this->join($family, $user);
        $user->mergePref(['show_path' => true]);
        $family->delete();

        $rows = $this->path($user->fresh(), $leader);
        $this->assertSame('Moretti', $rows[0]['name']);
        $this->assertNull($rows[0]['url']);
        $this->assertNotNull($rows[0]['to']);
    }

    public function test_stranger_sees_closed_family_without_name(): void
    {
        $user = User::factory()->create();
        $leader = User::factory()->create();
        $stranger = User::factory()->create();
        $family = $this->family($leader);
        $family->update(['is_recruiting' => false]);
        $this->join($family, $user);
        $user->mergePref(['show_path' => true]);

        $this->assertSame('Moretti', $this->path($user->fresh(), $leader)[0]['name']);
        $rows = $this->path($user->fresh(), $stranger);
        $this->assertTrue($rows[0]['closed']);
        $this->assertStringNotContainsString('Moretti', (string) json_encode($rows, JSON_UNESCAPED_UNICODE));
        $this->assertStringNotContainsString($family->slug, (string) json_encode($rows));

        $family->update(['settings' => ['public' => ['page' => true]]]);
        $this->assertSame('Moretti', $this->path($user->fresh(), $stranger)[0]['name']);
    }

    public function test_private_profile_and_clans(): void
    {
        $user = User::factory()->create(['is_private' => true]);
        $stranger = User::factory()->create();
        app(ClanService::class)->create($user, ['type' => 'clan', 'name' => 'Night Shift', 'tag' => 'NS', 'game_id' => Game::query()->create(['name' => 'Dota 2', 'slug' => 'dota-2', 'letter' => 'D', 'category' => 'moba', 'is_published' => true])->id, 'features' => [], 'join_mode' => 'open'], null);
        $user->mergePref(['show_path' => true]);

        $this->assertNull($this->path($user->fresh(), $stranger));
        $user->update(['is_private' => false]);
        $rows = $this->path($user->fresh(), $stranger);
        $this->assertSame('clan', $rows[0]['kind']);
        $this->assertSame('Night Shift', $rows[0]['name']);
        $this->assertSame(1, PlayerPath::query()->count());
    }

    public function test_plugin_off_hides_block_and_settings(): void
    {
        $user = User::factory()->create();
        $this->family($user);
        $user->mergePref(['show_path' => true]);
        app(Plugins::class)->set('player_path', false);

        $this->assertNull($this->path($user->fresh(), $user->fresh()));
        $this->actingAs($user->fresh())->getJson('/settings/social')->assertJsonPath('path', null);
    }
}
