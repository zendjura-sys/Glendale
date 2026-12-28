<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Services\Messenger;
use App\Services\Push\PushNotifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Str;
use Tests\TestCase;

/** T116 — пауза сповіщень; T115 — тиша для цілої папки чатів. */
class PauseTest extends TestCase
{
    use RefreshDatabase;

    public function test_pause_ends_by_the_persons_clock_and_keeps_the_invisible_hidden(): void
    {
        $this->travelTo('2026-12-26 21:30:00');
        $user = User::factory()->create(['timezone' => 'Europe/Kyiv', 'last_seen_at' => now(), 'preferences' => ['presence' => 'invisible']]);

        $this->actingAs($user)->putJson('/me/pause', ['duration' => 'morning'])->assertOk()->assertJson(['paused_until' => '2026-12-27T06:00:00+00:00']);
        $user->refresh();
        $this->assertTrue($user->doNotDisturb());
        $this->assertSame('offline', $user->presence(User::factory()->create()));

        $this->travelTo('2026-12-27 06:00:01');
        $this->assertNull($user->pausedUntil());
        $this->assertFalse($user->doNotDisturb());

        $this->actingAs($user)->putJson('/me/pause', ['duration' => 'on'])->assertJson(['paused_until' => 'on']);
        $this->travel(30)->days();
        $this->assertTrue($user->refresh()->doNotDisturb());
        $this->actingAs($user)->putJson('/me/pause', ['duration' => 'off'])->assertJson(['paused_until' => null]);
        $this->actingAs($user)->putJson('/me/pause', ['duration' => 'forever'])->assertUnprocessable();
    }

    public function test_folder_silence_covers_later_chats_and_leaves_own_mute_alone(): void
    {
        $me = User::factory()->create();
        [$clan, $muted, $friend] = [$this->chat($me, 'Клани'), $this->chat($me, 'Клани', muted: true), $this->chat($me)];
        $messenger = app(Messenger::class);
        $this->assertSame(2, $messenger->unreadConversations($me));

        $this->actingAs($me)->putJson('/messages/folders/mute', ['folder' => 'Клани', 'duration' => '1h'])->assertOk()->assertJsonPath('unread_total', 1);
        $me->refresh();
        ConversationParticipant::query()->where('user_id', $me->id)->where('conversation_id', $friend->id)->update(['folder' => 'Клани']);
        $this->assertSame(0, $messenger->unreadConversations($me));

        $this->travel(61)->minutes();
        $this->assertSame(2, $messenger->unreadConversations($me));
        $this->assertTrue((bool) ConversationParticipant::query()->where('user_id', $me->id)->where('conversation_id', $muted->id)->value('is_muted'));
        $this->assertFalse((bool) ConversationParticipant::query()->where('user_id', $me->id)->where('conversation_id', $clan->id)->value('is_muted'));

        $this->actingAs($me)->putJson('/messages/folders/mute', ['folder' => 'Чужа', 'duration' => 'on'])->assertNotFound();
    }

    public function test_paused_phone_is_silent_except_for_safety(): void
    {
        Bus::fake([SendPushNotification::class]);
        $user = User::factory()->create(['preferences' => ['pause_until' => 'on']]);
        WebPushSubscription::query()->create(['user_id' => $user->id, 'endpoint' => 'https://push.example.com/1', 'endpoint_hash' => hash('sha256', '1'), 'p256dh' => 'k', 'auth' => 'a']);
        $notify = fn (string $kind) => $user->notifications()->create(['id' => (string) Str::uuid(), 'type' => 'x', 'data' => ['kind' => $kind, 'text' => 'Новина']]);

        app(PushNotifier::class)->notification($user, $notify('post_like'));
        Bus::assertNotDispatched(SendPushNotification::class);
        app(PushNotifier::class)->notification($user, $notify('air_alert'));
        app(PushNotifier::class)->notification($user, $notify('new_login'));
        Bus::assertDispatchedTimes(SendPushNotification::class, 2);
        $this->assertSame(3, $user->notifications()->count());
    }

    private function chat(User $me, ?string $folder = null, bool $muted = false): Conversation
    {
        $friend = User::factory()->create();
        $chat = Conversation::query()->create(['type' => 'direct']);
        foreach ([$me, $friend] as $user) {
            ConversationParticipant::query()->create(['conversation_id' => $chat->id, 'user_id' => $user->id, 'role' => 'member', 'joined_at' => now(),
                'folder' => $user->is($me) ? $folder : null, 'is_muted' => $user->is($me) && $muted]);
        }
        $chat->messages()->create(['user_id' => $friend->id, 'type' => 'text', 'body' => 'Привіт']);

        return $chat;
    }
}
