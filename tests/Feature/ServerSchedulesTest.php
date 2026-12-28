<?php

namespace Tests\Feature;

use App\Models\GtaServer;
use App\Models\Save;
use App\Models\ServerChronicleEntry;
use App\Models\ServerSchedule;
use App\Models\User;
use App\Services\Servers\ServerSchedules;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** Рестарти й вайпи за планом: відлік, нагадування лише охочим, хроніка, переведення годинників. */
class ServerSchedulesTest extends TestCase
{
    use RefreshDatabase;

    private function server(User $owner, bool $verified = true): GtaServer
    {
        $server = GtaServer::query()->create(['slug' => 'nova-rp', 'name' => 'Nova RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $server->forceFill(['owner_id' => $owner->id, 'verified_at' => $verified ? now() : null])->save();

        return $server;
    }

    public function test_only_verified_owner_manages_the_schedule(): void
    {
        $owner = User::factory()->create();
        $server = $this->server($owner, false);
        $body = ['kind' => 'wipe', 'repeats' => 'once', 'at' => now()->addDay()->toIso8601String()];

        $this->actingAs(User::factory()->create())->postJson('/servers/nova-rp/schedule', $body)->assertForbidden();
        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', $body)->assertInvalid(['at']);
        $server->forceFill(['verified_at' => now()])->save();
        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', $body)->assertCreated()->assertJsonPath('schedule.items.0.kind', 'wipe');
        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', ['repeats' => 'daily'] + $body)->assertInvalid(['repeats']);
        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', ['at' => now()->subHour()->toIso8601String()] + $body)->assertInvalid(['at']);

        // Сервер змінив власника — старий розклад зникає.
        $server->forceFill(['owner_id' => User::factory()->create()->id])->save();
        $this->assertSame([], app(ServerSchedules::class)->card($server->fresh(), $owner)['items'] ?? null);
    }

    public function test_reminder_goes_once_and_only_to_those_who_agreed(): void
    {
        $this->travelTo('2026-12-10 10:00:00');
        $owner = User::factory()->create();
        $server = $this->server($owner);
        [$agreed, $saved, $changed] = User::factory()->count(3)->create()->all();
        $this->actingAs($agreed)->postJson('/servers/nova-rp/schedule/alerts', ['on' => true])->assertJsonPath('schedule.alerts', true);
        $this->assertTrue(Save::query()->where('user_id', $agreed->id)->where('kind', Save::SERVER)->exists());
        Save::query()->create(['user_id' => $saved->id, 'kind' => Save::SERVER, 'subject_id' => $server->id]);
        $this->actingAs($changed)->postJson('/servers/nova-rp/schedule/alerts', ['on' => true]);
        Save::query()->where('user_id', $changed->id)->delete();

        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', ['kind' => 'wipe', 'repeats' => 'once', 'at' => '2026-12-10T12:00:00Z', 'note' => 'Новий сезон'])->assertCreated();
        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', ['kind' => 'restart', 'repeats' => 'daily', 'at' => '2026-12-10T12:00:00Z'])->assertCreated();
        $schedules = app(ServerSchedules::class);
        $this->assertSame(0, $schedules->tick());
        $this->travelTo('2026-12-10 11:31:00');
        $this->assertSame(1, $schedules->tick());
        $this->assertSame(0, $schedules->tick());
        $this->assertSame('Через 29 хв вайп на Nova RP', $agreed->notifications()->first()->data['text']);
        $this->assertSame(0, $saved->notifications()->count() + $changed->notifications()->count());

        $this->travelTo('2026-12-10 12:01:00');
        $schedules->tick();
        $schedules->tick();
        $entry = ServerChronicleEntry::query()->sole();
        $this->assertSame(['wipe', 'approved', 'Новий сезон'], [$entry->kind, $entry->status, $entry->body]);
        $this->assertSame(1, $agreed->notifications()->count());
        $items = $schedules->card($server->fresh(), $owner)['items'] ?? [];
        $this->assertSame(['restart'], array_column($items, 'kind'));
    }

    public function test_move_and_cancel_tell_only_those_already_warned(): void
    {
        $this->travelTo('2026-12-10 10:00:00');
        $owner = User::factory()->create();
        $server = $this->server($owner);
        $fan = User::factory()->create();
        app(ServerSchedules::class)->setAlerts($server, $fan, true);
        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', ['kind' => 'wipe', 'repeats' => 'once', 'at' => '2026-12-10T12:00:00Z']);
        $row = ServerSchedule::query()->sole();
        $url = '/servers/nova-rp/schedule/'.$row->id;

        $this->actingAs($owner)->putJson($url, ['kind' => 'wipe', 'repeats' => 'once', 'at' => '2026-12-10T10:20:00Z'])->assertOk();
        $this->assertSame(0, $fan->notifications()->count());
        app(ServerSchedules::class)->tick();
        $this->actingAs($owner)->putJson($url, ['kind' => 'wipe', 'repeats' => 'once', 'at' => '2026-12-10T13:00:00Z'])->assertOk();
        $this->assertSame(1, $fan->notifications()->get()->filter(fn ($n) => str_contains($n->data['text'], 'перенесено'))->count());
        $this->actingAs($fan)->deleteJson($url)->assertForbidden();
        $this->actingAs($owner)->deleteJson($url)->assertOk()->assertJsonPath('schedule.items', []);
        $this->assertSame(2, $fan->notifications()->count());

        $this->travelTo('2026-12-10 13:30:00');
        app(ServerSchedules::class)->tick();
        $this->assertSame(0, ServerChronicleEntry::query()->count());
    }

    public function test_repeat_keeps_local_hour_across_clock_change(): void
    {
        // 25 жовтня 2026 Київ переходить на зимовий час: 06:00 — це вже 04:00 UTC, а не 03:00.
        $this->travelTo('2026-10-24 04:00:00');
        $next = ServerSchedules::following(Carbon::parse('2026-10-24 03:00:00', 'UTC'), 'daily', 'Europe/Kyiv');
        $this->assertSame('2026-10-25 04:00', $next?->format('Y-m-d H:i'));
        $this->travelTo('2026-10-30 12:00:00');
        $next = ServerSchedules::following(Carbon::parse('2026-10-20 03:00:00', 'UTC'), 'weekly', 'Europe/Kyiv');
        $this->assertSame('2026-11-03 04:00', $next?->format('Y-m-d H:i'));
        $this->assertNull(ServerSchedules::following(now(), 'once', 'Europe/Kyiv'));
    }

    public function test_plugin_off(): void
    {
        $owner = User::factory()->create();
        $server = $this->server($owner);
        app(Plugins::class)->set('server_schedule', false);
        $this->actingAs($owner)->postJson('/servers/nova-rp/schedule', ['kind' => 'restart', 'repeats' => 'daily', 'at' => now()->addDay()->toIso8601String()])->assertNotFound();
        $this->assertNull(app(ServerSchedules::class)->card($server, $owner));
    }
}
