<?php

namespace Tests\Feature;

use App\Models\GtaServer;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Notify\NotifyActions;
use App\Services\Servers\ServerDirectory;
use App\Services\Servers\ServerSlots;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** «Сповістити, коли буде місце» (T32). */
class ServerSlotTest extends TestCase
{
    use RefreshDatabase;

    private function server(int $online = 100, int $max = 100): GtaServer
    {
        $server = GtaServer::query()->create([
            'slug' => 'nova-rp', 'name' => 'Nova RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'connect' => '1.2.3.4:22005',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $server->forceFill(['players_online' => $online, 'players_max' => $max, 'stats_updated_at' => now()])->save();

        return $server;
    }

    public function test_one_notice_when_the_next_ordinary_poll_sees_a_free_slot(): void
    {
        $this->travelTo(now()->setTimezone('Europe/Kyiv')->setTime(19, 42));
        $server = $this->server();
        $me = User::factory()->create();
        $this->actingAs($me)->postJson('/servers/nova-rp/slot')->assertOk()->assertJsonPath('slot.full', true);
        $this->actingAs($me)->postJson('/servers/nova-rp/slot')->assertOk();
        $this->assertSame(1, DB::table('server_slot_waits')->count());

        $players = 100;
        Http::fake(['cdn.rage.mp/*' => function () use (&$players) {
            return Http::response(['1.2.3.4:22005' => ['name' => 'Nova RP', 'players' => $players, 'maxplayers' => 100, 'peak' => 100]]);
        }]);
        app(ServerDirectory::class)->refreshStats();
        $this->assertSame(0, $me->notifications()->count());
        cache()->clear();
        $players = 97;
        app(ServerDirectory::class)->refreshStats();
        app(ServerDirectory::class)->refreshStats();

        $notice = $me->notifications()->sole()->data;
        $this->assertSame('server_slot', $notice['kind']);
        $this->assertSame('Було вільно о 19:42 · місць: 3', $notice['excerpt']);
        $this->assertSame([['OPEN', '/servers/nova-rp']], array_map(fn (array $a) => [$a['method'], $a['path']], NotifyActions::for($notice)));
        $this->assertSame(0, DB::table('server_slot_waits')->count());
        $this->assertSame('rage://v/connect?ip=1.2.3.4:22005', $server->joinUrl());
    }

    public function test_old_numbers_a_queue_and_an_expired_request_say_nothing(): void
    {
        $server = $this->server();
        $slots = app(ServerSlots::class);
        $me = User::factory()->create();
        $slots->wait($server, $me);

        $server->forceFill(['players_online' => 90, 'stats_updated_at' => now()->subHour()])->save();
        $this->assertSame(0, $slots->measured($server));
        $server->forceFill(['stats_updated_at' => now(), 'players_queue' => 10])->save();
        $this->assertSame(0, $slots->measured($server));

        $this->travel(ServerSlots::HOURS)->hours();
        $server->forceFill(['stats_updated_at' => now(), 'players_queue' => 0])->save();
        $this->assertSame(0, $slots->measured($server));
        $slots->prune();
        $this->assertSame(0, DB::table('server_slot_waits')->count());
        $this->assertSame(0, $me->notifications()->count());
    }

    public function test_the_app_can_ask_and_change_its_mind(): void
    {
        $this->server();
        $me = User::factory()->create();
        $this->withToken(app(ApiTokens::class)->issue($me, 'android'));
        $this->postJson('/api/v1/site/servers/nova-rp/slot')->assertOk();
        $this->getJson('/api/v1/site/servers/nova-rp')->assertOk()->assertJsonPath('slot.full', true);
        $this->deleteJson('/api/v1/site/servers/nova-rp/slot')->assertOk()->assertJsonPath('slot.until', null);

        GtaServer::query()->update(['players_online' => 5]);
        $this->postJson('/api/v1/site/servers/nova-rp/slot')->assertStatus(422);
        $this->getJson('/api/v1/site/servers/nova-rp')->assertOk()->assertJsonPath('slot', null);
    }
}
