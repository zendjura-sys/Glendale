<?php

namespace Tests\Feature;

use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\FriendRecovery;
use App\Services\Families\FamilyService;
use App\Services\FriendshipService;
use App\Services\Notify\NotifyActions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Група 13: перевірка безпеки, «Це не я», 2FA для лідерів, відновлення через друзів. */
class AccountSecurityCenterTest extends TestCase
{
    use RefreshDatabase;

    private function befriend(User $a, User $b): void
    {
        $friends = app(FriendshipService::class);
        $friends->request($a, $b);
        $friends->accept($b, $a);
    }

    public function test_security_check_and_not_me(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/settings/security-check')->assertOk()
            ->assertJsonPath('items.2.key', 'second_factor')
            ->assertJsonPath('items.2.ok', false);
        $this->assertSame('not_me', NotifyActions::for(['kind' => 'new_login'])[0]['key']);
        $this->actingAs($user)->postJson('/settings/security/not-me')->assertOk()->assertJsonStructure(['message', 'revoked']);
    }

    public function test_leader_needs_two_factor_for_destroying_family(): void
    {
        $server = GtaServer::query()->create([
            'slug' => 'quant', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, [
            'server_id' => $server->id, 'name' => 'Safe Family', 'tag' => 'SAF', 'rp_nickname' => 'Lead_Er', 'static_id' => '1',
        ]);
        $this->actingAs($leader)->getJson('/settings/security-check')->assertJsonPath('items.2.level', 'danger');
        $this->actingAs($leader)->deleteJson("/f/{$family->slug}")->assertStatus(403)->assertJsonValidationErrors('two_factor');
    }

    public function test_recovery_through_trusted_friends(): void
    {
        $user = User::factory()->create(['username' => 'lostone', 'email' => 'lost@example.com']);
        $friends = User::factory()->count(3)->create();
        foreach ($friends as $f) {
            $this->befriend($user, $f);
        }
        $stranger = User::factory()->create();
        $this->actingAs($user)->putJson('/settings/trusted-friends', ['contacts' => [$friends[0]->id, $friends[1]->id]])->assertStatus(422);
        $this->actingAs($user)->putJson('/settings/trusted-friends', ['contacts' => [$friends[0]->id, $friends[1]->id, $stranger->id]])->assertStatus(422);
        $this->actingAs($user)->putJson('/settings/trusted-friends', ['contacts' => $friends->pluck('id')->all()])->assertOk()->assertJsonPath('ready', true);

        auth()->logout();
        $token = $this->postJson('/account-recovery', ['login' => 'lostone'])->assertOk()->json('token');
        $this->assertNotNull($token);
        $requestId = (int) DB::table('recovery_requests')->value('id');

        // Друг бачить запит, код — лише після явного «показати».
        $this->actingAs($friends[0])->getJson("/recovery/vouch/{$requestId}")->assertOk()->assertJsonPath('code', null);
        $this->actingAs($stranger)->getJson("/recovery/vouch/{$requestId}")->assertStatus(422);
        $codes = [];
        foreach ($friends as $f) {
            $codes[] = $this->actingAs($f)->postJson("/recovery/vouch/{$requestId}")->assertOk()->json('code');
        }
        auth()->logout();

        $this->postJson("/account-recovery/{$token}", ['codes' => [$codes[0], $codes[1]]])->assertStatus(422);
        $url = $this->postJson("/account-recovery/{$token}", ['codes' => $codes])->assertOk()->json('reset_url');
        $this->assertStringContainsString('/reset-password/', (string) $url);
        // Повторно той самий запит не працює.
        $this->postJson("/account-recovery/{$token}", ['codes' => $codes])->assertStatus(422);
        $this->assertNotEmpty(Crypt::encryptString('x'));
        $this->assertSame(3, count(app(FriendRecovery::class)->contactIds($user)));
    }
}
