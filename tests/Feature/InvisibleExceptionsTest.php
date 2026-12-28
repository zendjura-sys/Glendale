<?php

namespace Tests\Feature;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Families\FamilyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * «Невидимка» з винятками: для всіх офлайн, а близькі друзі чи сім’я однаково бачать онлайн.
 */
class InvisibleExceptionsTest extends TestCase
{
    use RefreshDatabase;

    private function invisible(string $except, array $close = []): User
    {
        $user = User::factory()->create(['last_seen_at' => now()]);
        $user->mergePref(['presence' => 'invisible', 'invisible_except' => $except, 'close_friends' => $close]);

        return $user->refresh();
    }

    public function test_invisible_is_offline_for_everyone_by_default(): void
    {
        $me = $this->invisible('nobody');
        $other = User::factory()->create();

        $this->assertTrue($me->hiddenFrom($other));
        $this->assertSame('offline', $me->presence($other));
        $this->assertFalse($me->hiddenFrom($me), 'Себе людина бачить завжди.');
    }

    public function test_close_friends_see_through_invisible(): void
    {
        $friend = User::factory()->create();
        $stranger = User::factory()->create();
        $me = $this->invisible('close', [$friend->id]);

        $this->assertSame('online', $me->presence($friend));
        $this->assertSame('offline', $me->presence($stranger));
    }

    public function test_family_members_see_through_invisible(): void
    {
        Storage::fake('public');
        $server = GtaServer::query()->create([
            'slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $me = $this->invisible('family');
        $family = app(FamilyService::class)->create($me, [
            'server_id' => $server->id, 'name' => 'Scaletta', 'tag' => 'SCL',
            'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001',
        ]);
        $mate = User::factory()->create();
        $family->members()->create(['user_id' => $mate->id, 'rp_nickname' => 'Tony_Moretti', 'static_id' => '20002', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $stranger = User::factory()->create();

        $this->assertInstanceOf(Family::class, $family);
        $this->assertSame('online', $me->presence($mate));
        $this->assertSame('offline', $me->presence($stranger));
    }

    public function test_presence_endpoint_saves_exceptions_on_site_and_bridge(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->putJson('/me/presence', ['presence' => 'invisible', 'invisible_except' => 'close_family'])
            ->assertOk()->assertJsonPath('invisible_except', 'close_family');
        $this->assertSame('close_family', $user->refresh()->pref('invisible_except'));

        $this->actingAs($user)->putJson('/me/presence', ['presence' => 'invisible', 'invisible_except' => 'everyone'])
            ->assertUnprocessable();
    }

    public function test_card_respects_viewer(): void
    {
        $friend = User::factory()->create();
        $me = $this->invisible('close', [$friend->id]);

        $this->actingAs($friend);
        $this->assertTrue($me->toCard()['is_online']);

        $this->actingAs(User::factory()->create());
        $this->assertFalse($me->fresh()->toCard()['is_online']);
    }

    public function test_family_leaders_do_not_see_when_an_invisible_member_was_online(): void
    {
        $this->withoutVite();
        Storage::fake('public');
        $server = GtaServer::query()->create([
            'slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, [
            'server_id' => $server->id, 'name' => 'Scaletta', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001',
        ]);
        $me = $this->invisible('nobody');
        $me->forceFill(['last_seen_at' => now()->subDays(20)])->save();
        $member = FamilyMember::query()->create(['family_id' => $family->id, 'user_id' => $me->id, 'rp_nickname' => 'Joe_Barbaro', 'static_id' => '10002', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $row = fn () => collect($this->actingAs($leader)->get("/f/{$family->slug}/members")->assertOk()->inertiaProps('members'))->firstWhere('id', $member->id);

        $this->assertNull($row()['last_seen_at']);
        $this->assertFalse($row()['away'], 'Навіть «давно не заходив» видає час входу.');
        $this->postJson("/f/{$family->slug}/members/{$member->id}/nudge")->assertUnprocessable();

        $me->mergePref(['invisible_except' => 'family']);
        $this->assertNotNull($row()['last_seen_at']);
        $this->assertTrue($row()['away']);
    }
}
