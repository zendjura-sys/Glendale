<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\User;
use App\Services\CommunityService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Група 15: офлайн-зустрічі — реєстрація з QR-квитком, місткість, відмітка на вході, альбом. */
class CommunityMeetupTest extends TestCase
{
    use RefreshDatabase;

    public function test_meetup_tickets_capacity_and_check_in(): void
    {
        [$owner, $alice, $bob, $carol] = User::factory()->count(4)->create();
        $community = app(CommunityService::class)->create($owner, ['name' => 'LAN Київ', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games']);
        foreach ([$alice, $bob, $carol] as $member) {
            $this->actingAs($member)->post(route('communities.join', $community))->assertRedirect();
        }

        // Офлайн-зустріч без адреси не створити.
        $this->actingAs($owner)->post("/c/{$community->slug}/events", ['title' => 'LAN-вечірка', 'kind' => 'meetup', 'starts_at' => now()->addDays(3)->toIso8601String()])->assertSessionHasErrors('address');
        $this->actingAs($owner)->post("/c/{$community->slug}/events", ['title' => 'LAN-вечірка', 'kind' => 'meetup', 'address' => 'Київ, вул. Хрещатик, 1', 'capacity' => 2, 'starts_at' => now()->addDays(3)->toIso8601String()])->assertRedirect();
        $event = CommunityEvent::query()->firstOrFail();
        $this->assertSame('meetup', $event->kind);
        $base = "/c/{$community->slug}/events/{$event->id}/meetup";

        $ticket = $this->actingAs($alice)->postJson("{$base}/register")->assertOk()->json('ticket');
        $this->assertMatchesRegularExpression('/^[A-Z0-9]{8}$/', $ticket['code']);
        $this->assertSame("gamecon-ticket:{$event->id}:{$ticket['code']}", $ticket['qr']);
        // Повторна реєстрація — той самий квиток.
        $this->actingAs($alice)->postJson("{$base}/register")->assertOk()->assertJsonPath('ticket.code', $ticket['code']);
        // «Піду» в календарі теж реєструє з квитком.
        $this->actingAs($bob)->post("/c/{$community->slug}/events/{$event->id}/rsvp", ['status' => 'going'])->assertRedirect();
        $this->actingAs($bob)->getJson($base)->assertOk()->assertJsonPath('event.full', true)->assertJsonPath('ticket.checked_in', false);
        $this->actingAs($carol)->postJson("{$base}/register")->assertStatus(422)->assertJsonPath('message', 'Місць більше немає.');

        // Відмітка на вході: лише організатор, за QR чи кодом; двічі не пропускає.
        $this->actingAs($alice)->postJson("{$base}/check-in", ['code' => $ticket['code']])->assertForbidden();
        $this->actingAs($owner)->postJson("{$base}/check-in", ['code' => $ticket['qr']])->assertOk()->assertJsonPath('user.id', $alice->id);
        $this->actingAs($owner)->postJson("{$base}/check-in", ['code' => strtolower($ticket['code'])])->assertStatus(422);
        $this->actingAs($owner)->postJson("{$base}/check-in", ['code' => 'gamecon-ticket:999:'.$ticket['code']])->assertStatus(422);
        $this->assertDatabaseHas('community_logs', ['action' => 'meetup.check_in', 'target_user_id' => $alice->id]);

        $guests = $this->actingAs($owner)->getJson($base)->assertOk()->json('guests');
        $this->assertCount(2, $guests);
        $this->assertTrue(collect($guests)->firstWhere('user.id', $alice->id)['checked_in']);

        // Боб скасував — місце звільнилось для Керол; той, хто вже пройшов, скасувати не може.
        $this->actingAs($bob)->deleteJson("{$base}/register")->assertOk();
        $this->actingAs($carol)->postJson("{$base}/register")->assertOk();
        $this->actingAs($alice)->deleteJson("{$base}/register")->assertOk();
        $this->assertSame(2, $event->fresh()->going_count);

        $album = $this->actingAs($owner)->postJson("{$base}/album")->assertOk()->json('album.id');
        $this->assertSame($album, $event->fresh()->photo_album_id);
        $this->actingAs($owner)->postJson("{$base}/album")->assertOk()->assertJsonPath('album.id', $album);
        $this->actingAs($alice)->getJson($base)->assertJsonPath('album.id', $album);
    }
}
