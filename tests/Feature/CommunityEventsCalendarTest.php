<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\CommunityMember;
use App\Models\User;
use App\Notifications\EventReminder;
use App\Services\CommunityService;
use App\Services\EventCalendar;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Події спільнот у спільному календарі: «Буду», нагадування, .ics і звіт явки. */
class CommunityEventsCalendarTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $fan;

    private Community $community;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = User::factory()->create();
        $this->community = app(CommunityService::class)->create($this->owner, ['name' => 'Рейдери', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
        $this->fan = User::factory()->create();
        CommunityMember::query()->create(['community_id' => $this->community->id, 'user_id' => $this->fan->id, 'role' => 'member', 'status' => CommunityMember::STATUS_ACTIVE]);
    }

    private function event(int $minutes = 60 * 24 * 3): CommunityEvent
    {
        return CommunityEvent::query()->create(['community_id' => $this->community->id, 'user_id' => $this->owner->id, 'title' => 'Нічний рейд', 'kind' => 'online', 'starts_at' => now()->addMinutes($minutes)]);
    }

    public function test_member_sees_event_in_calendar_and_toggles_going(): void
    {
        $event = $this->event();
        $base = "/c/{$this->community->slug}/events/{$event->id}/rsvp";

        $item = collect($this->actingAs($this->fan)->getJson('/events?kind=community')->assertOk()->json('events'))->firstWhere('key', 'community:'.$event->id);
        $this->assertNotNull($item);
        $this->assertFalse($item['can_decline']);
        $this->assertNull($item['status']);
        $this->assertSame($base, $item['rsvp_url']);

        // Картка календаря шле перемикач {going}.
        $this->actingAs($this->fan)->post($base, ['going' => true])->assertRedirect();
        $this->assertSame(1, $event->fresh()?->going_count);
        $item = collect($this->actingAs($this->fan)->getJson('/events')->json('events'))->firstWhere('key', 'community:'.$event->id);
        $this->assertSame('going', $item['status']);
        $this->actingAs($this->fan)->post($base, ['going' => false])->assertRedirect();
        $this->assertSame(0, $event->fresh()?->going_count);

        // Чужим — ні в календарі, ні у файлі .ics.
        $stranger = User::factory()->create();
        $this->assertNull(collect($this->actingAs($stranger)->getJson('/events')->json('events'))->firstWhere('key', 'community:'.$event->id));
        $this->actingAs($stranger)->get("/events/community/{$event->id}.ics")->assertNotFound();
        $this->actingAs($this->fan)->get("/events/community/{$event->id}.ics")->assertOk()->assertSee('Рейдери: Нічний рейд');
    }

    public function test_reminder_goes_once_to_going_and_maybe(): void
    {
        Notification::fake();
        $event = $this->event(20);
        $maybe = User::factory()->create();
        $silent = User::factory()->create();
        foreach ([$maybe, $silent] as $user) {
            CommunityMember::query()->create(['community_id' => $this->community->id, 'user_id' => $user->id, 'role' => 'member', 'status' => CommunityMember::STATUS_ACTIVE]);
        }
        $base = "/c/{$this->community->slug}/events/{$event->id}/rsvp";
        $this->actingAs($this->fan)->post($base, ['status' => 'going']);
        $this->actingAs($maybe)->post($base, ['status' => 'maybe']);

        $this->assertSame(1, app(EventCalendar::class)->remind());
        $this->assertSame(0, app(EventCalendar::class)->remind());
        Notification::assertSentTo($this->fan, EventReminder::class, fn (EventReminder $n) => str_contains($n->text, 'Нічний рейд'));
        Notification::assertSentTo($maybe, EventReminder::class);
        Notification::assertNotSentTo($silent, EventReminder::class);
    }

    public function test_attendance_report_for_managers_only(): void
    {
        $event = $this->event();
        $this->actingAs($this->fan)->post("/c/{$this->community->slug}/events/{$event->id}/rsvp", ['status' => 'going']);
        $url = "/c/{$this->community->slug}/events/{$event->id}/attendees";

        $this->actingAs($this->fan)->getJson($url)->assertForbidden();
        $this->actingAs($this->owner)->getJson($url)->assertOk()
            ->assertJsonPath('going.0.user.id', $this->fan->id)->assertJsonCount(0, 'maybe');
        $csv = $this->actingAs($this->owner)->get($url.'?format=csv')->assertOk()->streamedContent();
        $this->assertStringContainsString('Буду', $csv);
        $this->assertStringContainsString($this->fan->username, $csv);
    }
}
