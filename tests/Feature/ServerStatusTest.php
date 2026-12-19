<?php

namespace Tests\Feature;

use App\Models\Follow;
use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Servers\ServerOAuth;
use App\Services\Servers\ServerUptime;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class ServerStatusTest extends TestCase
{
    use RefreshDatabase;

    private function server(User $owner): GtaServer
    {
        $server = GtaServer::query()->create([
            'slug' => 'nova-rp', 'name' => 'Nova RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'connect' => '1.2.3.4:22005',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $server->forceFill(['owner_id' => $owner->id])->save();

        return $server;
    }

    public function test_uptime_history_back_online_alert_and_public_card(): void
    {
        $owner = User::factory()->create();
        $fan = User::factory()->create();
        $server = $this->server($owner);
        Follow::query()->create(['user_id' => $fan->id, 'kind' => Follow::SERVER, 'subject_id' => $server->id]);
        $uptime = app(ServerUptime::class);

        // Одне невдале опитування — ще не падіння; два поспіль — падіння.
        $uptime->polled($server, true);
        Carbon::setTestNow(now()->addHour());
        $uptime->polled($server->fresh(), false);
        $this->assertTrue($server->fresh()->is_up);
        $uptime->polled($server->fresh(), false);
        $this->assertFalse($server->fresh()->is_up);
        $this->assertSame(0, $fan->notifications()->count());

        // Через 30 хв сервер сам шле sync → піднявся, підписник дізнається.
        Carbon::setTestNow(now()->addMinutes(30));
        [$client, $secret] = app(ServerOAuth::class)->createClient($server, $owner, 'Nova', ['https://nova.example/cb']);
        $this->withBasicAuth($client->client_id, $secret)->postJson('/api/oauth/server/sync', ['online' => 120, 'max' => 500, 'queue' => 14])->assertOk();
        $this->assertTrue($server->fresh()->is_up);
        $this->assertSame(1, $fan->notifications()->count());
        $this->assertSame('server_up', $fan->notifications()->first()->data['kind']);
        $this->actingAs($fan)->getJson(route('lobby.now'))->assertJsonPath('server_hub.0.kind', 'uptime')->assertJsonPath('server_hub.0.up', true);

        $hub = $this->actingAs($fan)->getJson(route('servers.community', $server))->assertOk()->json();
        $this->assertSame(1, $hub['uptime']['downs_7d']);
        $this->assertGreaterThan(0, $hub['uptime']['percent']);
        $this->assertLessThan(100, $hub['uptime']['percent']);

        // Публічна картка: без входу, CORS, черга.
        auth()->logout();
        $this->getJson('/api/servers/nova-rp/card')->assertOk()->assertHeader('Access-Control-Allow-Origin', '*')
            ->assertJsonPath('status', 'online')->assertJsonPath('online', 120)->assertJsonPath('queue', 14);
        $this->get('/servers/nova-rp/card')->assertOk()->assertSee('Nova RP')->assertSee('Черга: 14')->assertHeader('Content-Security-Policy', 'frame-ancestors *');
        Carbon::setTestNow();
    }

    public function test_ping_reports_summary_and_owner_daily(): void
    {
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $players = User::factory()->count(3)->create();
        foreach ([[40, 0], [60, 5], [200, 20]] as $i => [$ping, $loss]) {
            $this->actingAs($players[$i])->postJson(route('servers.ping', $server), ['ping_ms' => $ping, 'loss_pct' => $loss])->assertOk();
        }
        // Повтор у ту саму годину оновлює, а не додає.
        $this->actingAs($players[0])->postJson(route('servers.ping', $server), ['ping_ms' => 50])->assertOk()->assertJsonPath('summary.mine.ping', 50);
        $this->actingAs($players[0])->postJson(route('servers.ping', $server), ['ping_ms' => 0])->assertInvalid(['ping_ms']);

        $ping = $this->actingAs($players[1])->getJson(route('servers.community', $server))->json('ping');
        $this->assertSame(3, $ping['players']);
        $this->assertSame(60, $ping['median']);
        $this->assertNull($ping['daily']);
        $daily = $this->actingAs($owner)->getJson(route('servers.community', $server))->json('ping.daily');
        $this->assertSame(3, end($daily)['players']);

        $token = app(ApiTokens::class)->issue($players[2], 'pc');
        $this->withToken($token)->postJson('/api/v1/site/servers/nova-rp/ping', ['ping_ms' => 180, 'loss_pct' => 10])->assertOk();
    }
}
