<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\SnoozedNotification;
use App\Models\User;
use App\Services\Notify\SnoozedNotifications;
use App\Services\Push\PushNotifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Mockery\MockInterface;
use Tests\TestCase;

/** «Нагадати пізніше»: зникає, повертається новим один раз, не будить у тихі години. */
class SnoozedNotificationsTest extends TestCase
{
    use RefreshDatabase;

    /** @param array<string, mixed> $data */
    private function notice(User $user, array $data = []): string
    {
        return (string) $user->notifications()->create(['id' => (string) Str::uuid(), 'type' => 'x', 'data' => ['kind' => 'friend_request', 'text' => 'хоче дружити', 'url' => '/friends', ...$data]])->id;
    }

    public function test_it_leaves_the_list_and_comes_back_once(): void
    {
        $this->travelTo(now()->setTimezone('Europe/Kyiv')->setTime(14, 0));
        $me = User::factory()->create();
        $other = User::factory()->create();
        $id = $this->notice($me);
        $this->actingAs($me)->getJson('/notifications')->assertJsonPath('notifications.0.can_snooze', true);

        $this->actingAs($other)->postJson("/notifications/{$id}/snooze", ['preset' => 'hour'])->assertNotFound();
        $this->actingAs($me)->postJson("/notifications/{$id}/snooze", ['preset' => 'hour'])->assertOk()->assertJsonPath('unread', 0);
        // Другий пристрій зі старим списком.
        $this->actingAs($me)->postJson("/notifications/{$id}/snooze", ['preset' => 'hour'])->assertNotFound();
        $this->actingAs($me)->getJson('/notifications')->assertJsonCount(0, 'notifications')->assertJsonPath('snoozed', 1);
        $this->actingAs($me)->getJson('/notifications/snoozed')->assertJsonPath('items.0.text', 'хоче дружити');
        $this->actingAs($other)->deleteJson("/notifications/snoozed/{$id}")->assertNotFound();

        $this->mock(PushNotifier::class, fn (MockInterface $m) => $m->shouldReceive('notification')->once());
        $snoozed = app(SnoozedNotifications::class);
        $this->assertSame(0, $snoozed->tick());
        $this->travel(61)->minutes();
        $this->assertSame(1, $snoozed->tick());
        $this->assertSame(0, $snoozed->tick());
        $this->assertSame(1, $me->unreadNotifications()->count());
    }

    public function test_quiet_hours_deleted_posts_and_urgent_kinds(): void
    {
        $this->travelTo(now()->setTimezone('Europe/Kyiv')->setTime(14, 0));
        $me = User::factory()->create();
        $me->mergePref(['quiet_enabled' => true, 'quiet_from' => '18:00', 'quiet_to' => '08:00']);
        // «Увечері» припало б на тишу — нагадаємо, щойно вона закінчиться.
        $this->actingAs($me)->postJson('/notifications/'.$this->notice($me).'/snooze', ['preset' => 'evening'])->assertOk();
        $this->assertSame('08:00', SnoozedNotification::query()->firstOrFail()->remind_at->setTimezone('Europe/Kyiv')->format('H:i'));
        SnoozedNotification::query()->delete();

        // Свій час у тишу поважаємо, але телефон мовчить.
        $this->actingAs($me)->postJson('/notifications/'.$this->notice($me).'/snooze', ['at' => now()->setTimezone('Europe/Kyiv')->setTime(23, 0)->toIso8601String()])->assertOk();
        $post = Post::factory()->create(['author_id' => $me->id]);
        $this->actingAs($me)->postJson('/notifications/'.$this->notice($me, ['kind' => 'post_like', 'post_id' => $post->id]).'/snooze', ['preset' => 'hour'])->assertOk();
        $post->delete();
        $this->mock(PushNotifier::class, fn (MockInterface $m) => $m->shouldNotReceive('notification'));
        $this->travel(10)->hours();
        $this->assertSame(1, app(SnoozedNotifications::class)->tick());

        foreach (['air_alert', 'new_login', 'missed_call', 'family_rally'] as $kind) {
            $this->actingAs($me)->postJson('/notifications/'.$this->notice($me, ['kind' => $kind]).'/snooze', ['preset' => 'hour'])->assertStatus(422);
        }
    }
}
