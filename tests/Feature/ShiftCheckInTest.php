<?php

namespace Tests\Feature;

use App\Models\FamilyMember;
use App\Models\FamilyShift;
use App\Models\GtaServer;
use App\Models\User;
use App\Notifications\EventReminder;
use App\Services\Families\FamilyService;
use App\Services\Shifts\ShiftReminders;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class ShiftCheckInTest extends TestCase
{
    use RefreshDatabase;

    public function test_check_in_reminder_and_check_out_with_worked_time(): void
    {
        Notification::fake();
        $server = GtaServer::query()->create([
            'slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed',
        ]);
        $leader = User::factory()->create();
        $family = app(FamilyService::class)->create($leader, [
            'server_id' => $server->id, 'name' => 'Scaletta Family', 'tag' => 'SCL',
            'rp_nickname' => 'Marco_Scaletta', 'static_id' => '10001',
        ]);
        $member = FamilyMember::query()->where('family_id', $family->id)->where('user_id', $leader->id)->firstOrFail();
        $shift = FamilyShift::query()->create(['family_id' => $family->id, 'member_id' => $member->id, 'title' => 'Патруль', 'starts_at' => now()->addMinutes(10), 'ends_at' => now()->addHours(2)]);
        $other = FamilyShift::query()->create(['family_id' => $family->id, 'member_id' => null, 'title' => 'Склад', 'starts_at' => now(), 'ends_at' => now()->addHour()]);

        $this->actingAs($leader)->postJson("/f/{$family->slug}/shifts/{$other->id}/check-in")->assertForbidden();
        $this->actingAs($leader)->postJson("/f/{$family->slug}/shifts/{$shift->id}/check-out")->assertStatus(422);
        $this->actingAs($leader)->postJson("/f/{$family->slug}/shifts/{$shift->id}/check-in")
            ->assertOk()->assertJsonPath('shift.id', $shift->id);
        $this->assertNotNull($shift->fresh()->checked_in_at);

        // За 10 хв до кінця — одне нагадування.
        $this->travel(1)->hours();
        $this->travel(55)->minutes();
        app(ShiftReminders::class)->remind();
        app(ShiftReminders::class)->remind();
        Notification::assertSentToTimes($leader, EventReminder::class, 1);

        $this->actingAs($leader)->postJson("/f/{$family->slug}/shifts/{$shift->id}/check-out")
            ->assertOk()->assertJsonPath('shift.worked_minutes', 115);
        Notification::assertSentTo($leader, EventReminder::class, fn (EventReminder $n) => str_contains(json_encode($n->toArray($leader), JSON_UNESCAPED_UNICODE) ?: '', 'відпрацьовано 1 год 55 хв'));
    }
}
