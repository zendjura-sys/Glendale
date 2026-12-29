<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\CommunityVerification;
use App\Models\Family;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** «Лобі v2»: нова спільнота працює одразу, значок — окремо, за заявкою. */
class CommunityVerificationTest extends TestCase
{
    use RefreshDatabase;

    private function family(User $owner): Family
    {
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);

        return app(FamilyService::class)->create($owner, ['server_id' => $server->id, 'name' => 'Scaletta', 'tag' => 'SCL', 'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001']);
    }

    private function game(): int
    {
        return Game::query()->create(['slug' => 'wow', 'name' => 'WoW', 'letter' => 'W', 'category' => 'pc', 'is_published' => true])->id;
    }

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Http::preventStrayRequests();
    }

    public function test_new_family_works_without_verification(): void
    {
        $owner = User::factory()->create();
        $family = $this->family($owner);

        $this->assertSame(Family::STATUS_ACTIVE, $family->status);
        $this->assertTrue($family->isActive());
        $this->assertFalse($family->isVerified());
        $this->assertNotNull($family->fresh()->conversation_id);

        $applicant = User::factory()->create();
        $this->actingAs($applicant)->post(route('families.apply', $family), ['rp_nickname' => 'Luca_Brasi', 'static_id' => '777'])->assertSessionHasNoErrors();
    }

    public function test_owner_requests_badge_and_admin_approves_with_log(): void
    {
        $owner = User::factory()->create();
        $family = $this->family($owner);

        $this->actingAs(User::factory()->create())->postJson("/communities/family/{$family->id}/verification", ['kind' => 'streamer', 'link' => 'https://twitch.tv/x'])->assertForbidden();
        $this->actingAs($owner)->postJson("/communities/family/{$family->id}/verification", ['kind' => 'esports'])->assertUnprocessable();
        $this->actingAs($owner)->postJson("/communities/family/{$family->id}/verification", ['kind' => 'streamer'])->assertJsonValidationErrors('link');
        $this->actingAs($owner)->postJson("/communities/family/{$family->id}/verification", ['kind' => 'streamer', 'link' => 'https://twitch.tv/x'])
            ->assertOk()->assertJsonPath('request.status', 'pending')->assertJsonPath('verified', false);
        $this->actingAs($owner)->postJson("/communities/family/{$family->id}/verification", ['kind' => 'streamer', 'link' => 'https://twitch.tv/x'])->assertUnprocessable();

        $request = CommunityVerification::query()->firstOrFail();
        $admin = User::factory()->admin()->create();
        $this->actingAs($owner)->post(route('admin.community-verifications.approve', $request))->assertForbidden();
        $this->actingAs($admin)->get(route('admin.community-verifications.index'))->assertOk();
        $this->actingAs($admin)->post(route('admin.community-verifications.approve', $request))->assertRedirect();

        $family->refresh();
        $this->assertTrue($family->isVerified());
        $this->assertSame('streamer', $family->verification_kind);
        $this->assertSame(1, $owner->notifications()->count());

        $this->actingAs($admin)->post(route('admin.community-verifications.revoke', ['type' => 'family', 'id' => $family->id]), ['note' => 'Канал закрито'])->assertRedirect();
        $this->assertTrue($family->fresh()->isActive());
        $this->assertFalse($family->fresh()->isVerified());
    }

    public function test_plus_owner_gets_guild_badge_instantly_through_bridge(): void
    {
        $owner = User::factory()->create(['plus_until' => now()->addMonth()]);
        $guild = Clan::query()->create(['game_id' => $this->game(), 'slug' => 'raiders', 'type' => 'guild', 'name' => 'Raiders', 'tag' => 'RDR', 'owner_id' => $owner->id, 'features' => [], 'join_mode' => 'open']);
        $token = app(ApiTokens::class)->issue($owner, 'android');

        $this->withToken($token)->getJson("/api/v1/site/communities/guild/{$guild->id}/verification")
            ->assertOk()->assertJsonPath('verified', false)->assertJsonStructure(['kinds' => ['plus', 'raid', 'streamer']]);
        $this->withToken($token)->postJson("/api/v1/site/communities/guild/{$guild->id}/verification", ['kind' => 'plus'])
            ->assertOk()->assertJsonPath('verified', true)->assertJsonPath('kind', 'plus');
        $this->assertNotNull($guild->fresh()->verified_at);
        $this->assertTrue($guild->fresh()->toCard()['verified']);
    }

    public function test_plus_badge_needs_plus(): void
    {
        $owner = User::factory()->create();
        $guild = Clan::query()->create(['game_id' => $this->game(), 'slug' => 'raiders', 'type' => 'clan', 'name' => 'Raiders', 'tag' => 'RDR', 'owner_id' => $owner->id, 'features' => [], 'join_mode' => 'open']);
        $this->actingAs($owner)->postJson("/communities/clan/{$guild->id}/verification", ['kind' => 'plus'])->assertJsonValidationErrors('kind');
    }
}
