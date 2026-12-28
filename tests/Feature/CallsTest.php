<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\Call;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Message;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Services\Auth\ApiTokens;
use App\Services\Messenger;
use App\Services\MessengerPresenter;
use App\Services\Voice\Calls;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class CallsTest extends TestCase
{
    use RefreshDatabase;

    private User $alice;

    private User $bob;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/twirp/*' => Http::response([], 200)]);
        Bus::fake([SendPushNotification::class]);

        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');

        $this->alice = User::factory()->create();
        $this->bob = User::factory()->create();
    }

    private function direct(): Conversation
    {
        return app(Messenger::class)->direct($this->alice, $this->bob);
    }

    private function lastSystemText(Conversation $conversation): ?string
    {
        return Message::query()->where('conversation_id', $conversation->id)->where('type', Message::TYPE_SYSTEM)->latest('id')->value('body');
    }

    public function test_direct_call_rings_is_answered_and_ends_with_duration_message(): void
    {
        $conversation = $this->direct();

        $this->actingAs($this->alice)->postJson(route('messages.call.start', $conversation))
            ->assertOk()
            ->assertJsonPath('room', fn (string $room) => str_starts_with($room, 'call-'))
            ->assertJsonPath('call.status', Call::STATUS_RINGING)
            ->assertJsonPath('call.invited', [$this->bob->id]);
        Bus::assertDispatched(SendPushNotification::class, fn ($job) => $job->userId === $this->bob->id && $job->data['type'] === 'call');

        $call = Call::query()->sole();
        $this->actingAs($this->bob)->postJson(route('calls.join', $call))->assertOk()->assertJsonPath('call.status', Call::STATUS_ACTIVE);
        $this->actingAs($this->bob)->getJson(route('messages.call.show', $conversation))->assertJsonCount(2, 'call.joined');

        // Співрозмовник поклав слухавку — особистий дзвінок завершено для обох.
        $this->actingAs($this->bob)->postJson(route('calls.leave', $call))->assertOk();
        $this->assertSame(Call::STATUS_ENDED, $call->fresh()->status);
        $this->assertStringStartsWith('Дзвінок · 0:', (string) $this->lastSystemText($conversation));
        $this->actingAs($this->alice)->getJson(route('messages.call.show', $conversation))->assertJsonPath('call', null);
    }

    public function test_desktop_app_sees_incoming_call_until_answered(): void
    {
        $conversation = $this->direct();
        $token = app(ApiTokens::class)->issue($this->bob, 'desktop');
        $this->withToken($token)->getJson('/api/v1/calls/incoming')->assertOk()->assertJsonCount(0, 'calls');

        $this->actingAs($this->alice)->postJson(route('messages.call.start', $conversation))->assertOk();
        $this->app['auth']->forgetGuards();
        $call = $this->withToken($token)->getJson('/api/v1/calls/incoming')->assertOk()
            ->assertJsonCount(1, 'calls')
            ->assertJsonPath('calls.0.caller.id', $this->alice->id)
            ->json('calls.0');

        // Прийняв — більше не вхідний (і в того, хто дзвонить, його теж немає).
        $this->withToken($token)->postJson("/api/v1/calls/{$call['id']}/join")->assertOk();
        $this->withToken($token)->getJson('/api/v1/calls/incoming')->assertOk()->assertJsonCount(0, 'calls');
    }

    public function test_declined_and_missed_calls_leave_a_note_in_the_chat(): void
    {
        $conversation = $this->direct();

        $this->actingAs($this->alice)->postJson(route('messages.call.start', $conversation))->assertOk();
        $this->actingAs($this->bob)->postJson(route('calls.decline', Call::query()->sole()))->assertOk();
        $this->assertSame('Дзвінок відхилено', $this->lastSystemText($conversation));

        $this->actingAs($this->alice)->postJson(route('messages.call.start', $conversation))->assertOk();
        $call = Call::query()->where('status', '!=', Call::STATUS_ENDED)->sole();
        $call->forceFill(['created_at' => now()->subMinute()])->save();
        $this->artisan('calls:expire')->assertSuccessful();
        $this->assertSame(Call::STATUS_ENDED, $call->fresh()->status);
        $this->assertSame('Пропущений дзвінок', $this->lastSystemText($conversation));
        Bus::assertDispatched(SendPushNotification::class, fn ($job) => $job->userId === $this->bob->id && $job->data['type'] === 'call_ended');
    }

    public function test_voice_note_after_a_missed_call_is_one_clear_push(): void
    {
        Storage::fake('public');
        $chat = $this->direct();
        $calls = app(Calls::class);
        $id = (int) $calls->start($chat, $this->alice)['call']['id'];
        $calls->decline(Call::query()->findOrFail($id), $this->bob);
        $note = $chat->messages()->latest('id')->firstOrFail();
        $this->assertSame($this->alice->id, app(MessengerPresenter::class)->message($note)['missed_call']);

        WebPushSubscription::query()->create(['user_id' => $this->bob->id, 'endpoint' => 'https://push.example.com/1', 'endpoint_hash' => hash('sha256', '1'), 'p256dh' => 'k', 'auth' => 'a']);
        Bus::fake([SendPushNotification::class]);
        $this->actingAs($this->alice)->post("/messages/{$chat->id}", ['voice' => UploadedFile::fake()->create('voice.webm', 20, 'audio/webm'), 'voice_duration' => 12], ['Accept' => 'application/json'])->assertSuccessful();
        Bus::assertDispatchedTimes(SendPushNotification::class, 1);
        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => str_contains(json_encode($job, JSON_UNESCAPED_UNICODE) ?: '', 'Пропущений дзвінок · голосове 0:12') || str_contains(serialize($job), 'голосове 0:12'));
    }

    public function test_group_call_stays_open_as_voice_channel_and_others_can_join_later(): void
    {
        $carol = User::factory()->create();
        $group = Conversation::query()->create(['type' => Conversation::TYPE_GROUP, 'title' => 'Рейд', 'owner_id' => $this->alice->id]);
        foreach ([$this->alice, $this->bob, $carol] as $user) {
            $group->participants()->create(['user_id' => $user->id, 'role' => $user->is($this->alice) ? ConversationParticipant::ROLE_OWNER : ConversationParticipant::ROLE_MEMBER, 'joined_at' => now()]);
        }

        $this->actingAs($this->alice)->postJson(route('messages.call.start', $group))->assertOk();
        $call = Call::query()->sole();
        $call->forceFill(['created_at' => now()->subMinute()])->save();
        $this->artisan('calls:expire')->assertSuccessful();

        // Ніхто не відповів, але засновник у каналі — дзвінок не дзвонить, проте лишається відкритим.
        $this->assertSame(Call::STATUS_ACTIVE, $call->fresh()->status);
        $this->actingAs($carol)->postJson(route('messages.call.start', $group))->assertOk()->assertJsonPath('call.id', $call->id);
        $this->assertNotNull($call->fresh()->answered_at);

        $this->actingAs($this->alice)->postJson(route('calls.leave', $call))->assertOk();
        $this->assertSame(Call::STATUS_ACTIVE, $call->fresh()->status);
        $this->actingAs($carol)->postJson(route('calls.leave', $call))->assertOk();
        $this->assertSame(Call::STATUS_ENDED, $call->fresh()->status);
        $this->assertStringStartsWith('Груповий дзвінок · ', (string) $this->lastSystemText($group));
    }

    public function test_only_participants_who_may_message_can_call(): void
    {
        $conversation = $this->direct();

        $this->actingAs(User::factory()->create())->postJson(route('messages.call.start', $conversation))->assertNotFound();

        $this->bob->update(['message_privacy' => User::MESSAGES_FRIENDS]);
        $this->actingAs($this->alice)->postJson(route('messages.call.start', $conversation))->assertForbidden();
        $this->assertSame(0, Call::query()->count());
    }

    public function test_calls_need_a_configured_voice_server(): void
    {
        app(SiteSettings::class)->put(['livekit_url' => '']);
        config(['services.livekit.url' => null]);

        $this->actingAs($this->alice)->postJson(route('messages.call.start', $this->direct()))->assertStatus(503);
    }

    public function test_call_token_allows_camera_and_screen_share(): void
    {
        $response = $this->actingAs($this->alice)->postJson(route('messages.call.start', $this->direct()))->assertOk();
        $parts = explode('.', (string) $response->json('token'));
        $this->assertCount(3, $parts);
        $payload = json_decode((string) base64_decode(strtr($parts[1], '-_', '+/').str_repeat('=', (4 - strlen($parts[1]) % 4) % 4)), true);
        $this->assertIsArray($payload);
        $this->assertEqualsCanonicalizing(
            ['microphone', 'camera', 'screen_share', 'screen_share_audio'],
            $payload['video']['canPublishSources'] ?? [],
        );
    }
}
