<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\PushDevice;
use App\Models\User;
use App\Services\Alerts\AlertWatcher;
use App\Services\Messenger;
use App\Services\Push\FcmClient;
use App\Services\Push\PushNotifier;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class PushNotificationsTest extends TestCase
{
    use RefreshDatabase;

    private function token(User $user): string
    {
        return $this->postJson('/api/v1/auth/login', [
            'email' => $user->email,
            'password' => 'password',
        ])->assertOk()->json('token');
    }

    private function configureFcm(): void
    {
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($key, $pem);

        app(SiteSettings::class)->putSecret('fcm_service_account', (string) json_encode([
            'type' => 'service_account',
            'project_id' => 'gamecon-test',
            'client_email' => 'push@gamecon-test.iam.gserviceaccount.com',
            'private_key' => $pem,
            'token_uri' => 'https://oauth2.googleapis.com/token',
        ]));
    }

    public function test_device_registration_and_logout_forgets_it(): void
    {
        $user = User::factory()->create();
        $token = $this->token($user);
        $fcm = str_repeat('a', 40).':device';

        $this->withToken($token)->postJson('/api/v1/push/devices', ['token' => $fcm, 'platform' => 'android'])->assertOk();
        $this->assertDatabaseHas('push_devices', ['user_id' => $user->id, 'token' => $fcm]);

        // Повторна реєстрація того ж токена не дублює пристрій.
        $this->withToken($token)->postJson('/api/v1/push/devices', ['token' => $fcm])->assertOk();
        $this->assertSame(1, PushDevice::query()->count());

        $this->withToken($token)->postJson('/api/v1/logout')->assertOk();
        $this->assertDatabaseMissing('push_devices', ['token' => $fcm]);
    }

    public function test_site_notification_is_pushed_to_the_app(): void
    {
        $this->configureFcm();
        Bus::fake([SendPushNotification::class]);

        $sender = User::factory()->create();
        $receiver = User::factory()->create();
        PushDevice::query()->create(['user_id' => $receiver->id, 'token' => str_repeat('b', 40), 'platform' => 'android']);

        $this->withToken($this->token($sender))->postJson('/api/v1/friends/'.$receiver->username)->assertOk();

        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->userId === $receiver->id
            && $job->title === $sender->name
            && $job->data['type'] === 'notification');
    }

    public function test_streamer_mode_hides_sender_in_push(): void
    {
        $this->configureFcm();
        Bus::fake([SendPushNotification::class]);

        $sender = User::factory()->create();
        $receiver = User::factory()->create(['preferences' => ['streamer_mode' => true]]);
        PushDevice::query()->create(['user_id' => $receiver->id, 'token' => str_repeat('d', 40), 'platform' => 'android']);

        $this->withToken($this->token($sender))->postJson('/api/v1/friends/'.$receiver->username)->assertOk();

        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->userId === $receiver->id
            && $job->title === 'GameCon' && ! str_contains($job->body, $sender->name));
    }

    public function test_direct_message_push_carries_avatar_for_the_bubble(): void
    {
        $this->configureFcm();
        Bus::fake([SendPushNotification::class]);
        $sender = User::factory()->create();
        $open = User::factory()->create();
        $live = User::factory()->create(['preferences' => ['streamer_mode' => true]]);

        foreach ([$open, $live] as $i => $receiver) {
            PushDevice::query()->create(['user_id' => $receiver->id, 'token' => str_repeat((string) $i, 40), 'platform' => 'android']);
            $chat = app(Messenger::class)->direct($sender, $receiver);
            app(Messenger::class)->send($chat, $sender, 'Заходь у паті');
        }

        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->userId === $open->id
            && ($job->data['avatar'] ?? null) === $sender->avatar_url && $job->data['group'] === '0');
        // Режим стримера: ні тексту, ні обличчя.
        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->userId === $live->id
            && ! isset($job->data['avatar']) && $job->data['streamer'] === '1');
    }

    public function test_nothing_is_queued_without_firebase_key(): void
    {
        Bus::fake([SendPushNotification::class]);

        $sender = User::factory()->create();
        $receiver = User::factory()->create();
        PushDevice::query()->create(['user_id' => $receiver->id, 'token' => str_repeat('c', 40), 'platform' => 'android']);

        $this->withToken($this->token($sender))->postJson('/api/v1/friends/'.$receiver->username)->assertOk();

        Bus::assertNotDispatched(SendPushNotification::class);
    }

    public function test_job_sends_through_fcm_and_drops_dead_tokens(): void
    {
        $this->configureFcm();
        $user = User::factory()->create();
        $alive = PushDevice::query()->create(['user_id' => $user->id, 'token' => str_repeat('d', 40), 'platform' => 'android']);
        $dead = PushDevice::query()->create(['user_id' => $user->id, 'token' => str_repeat('e', 40), 'platform' => 'android']);

        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'ya29.test', 'expires_in' => 3600]),
            'fcm.googleapis.com/*' => function ($request) use ($dead) {
                return $request['message']['token'] === $dead->token
                    ? Http::response(['error' => ['code' => 404, 'status' => 'NOT_FOUND', 'details' => [['errorCode' => 'UNREGISTERED']]]], 404)
                    : Http::response(['name' => 'projects/gamecon-test/messages/1']);
            },
        ]);

        (new SendPushNotification($user->id, 'GameCon', 'Привіт', ['url' => '/feed'], 'activity'))->handle(app(FcmClient::class));

        $this->assertNotNull($alive->fresh()?->last_used_at);
        $this->assertNull($dead->fresh());
        Http::assertSent(fn ($request) => str_contains($request->url(), '/v1/projects/gamecon-test/messages:send')
            && $request->hasHeader('Authorization', 'Bearer ya29.test')
            && $request['message']['notification']['title'] === 'GameCon'
            && ! isset($request['message']['android']['notification']['click_action']));
    }

    public function test_chat_push_is_data_only_for_apps_that_render_it_themselves(): void
    {
        $this->configureFcm();
        $user = User::factory()->create();
        $token = $this->token($user);
        $modern = str_repeat('f', 40);
        $legacy = str_repeat('g', 40);
        $this->withToken($token)->postJson('/api/v1/push/devices', ['token' => $modern, 'platform' => 'android', 'local_render' => true])->assertOk();
        PushDevice::query()->create(['user_id' => $user->id, 'token' => $legacy, 'platform' => 'android']);

        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'ya29.test', 'expires_in' => 3600]),
            'fcm.googleapis.com/*' => Http::response(['name' => 'projects/gamecon-test/messages/1']),
        ]);

        (new SendPushNotification($user->id, 'Олена', 'Привіт', ['type' => 'message', 'conversation_id' => '7', 'url' => '/messages/7'], 'messages', 'chat-7', dataOnly: true))->handle(app(FcmClient::class));

        Http::assertSent(fn ($request) => ($request['message']['token'] ?? null) === $modern
            && ! isset($request['message']['notification'])
            && ! isset($request['message']['android']['notification'])
            && $request['message']['android']['priority'] === 'HIGH'
            && $request['message']['data']['title'] === 'Олена'
            && $request['message']['data']['body'] === 'Привіт'
            && $request['message']['data']['conversation_id'] === '7');
        Http::assertSent(fn ($request) => ($request['message']['token'] ?? null) === $legacy
            && $request['message']['notification']['title'] === 'Олена');
    }

    public function test_alert_push_is_data_only_only_for_apps_with_shelter_button(): void
    {
        $this->configureFcm();
        $user = User::factory()->create();
        $token = $this->token($user);
        $new = str_repeat('h', 40);
        $old = str_repeat('i', 40);
        $this->withToken($token)->postJson('/api/v1/push/devices', ['token' => $new, 'platform' => 'android', 'local_render' => true, 'alert_render' => true])->assertOk();
        // Застосунок до 1.1.125: малює чати сам, а тривогу — ні.
        $this->withToken($token)->postJson('/api/v1/push/devices', ['token' => $old, 'platform' => 'android', 'local_render' => true])->assertOk();

        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'ya29.test', 'expires_in' => 3600]),
            'fcm.googleapis.com/*' => Http::response(['name' => 'projects/gamecon-test/messages/1']),
        ]);

        (new SendPushNotification($user->id, 'GameCon', 'Повітряна тривога: Житомир', ['type' => 'notification', 'kind' => 'air_alert', 'url' => '/alerts'], 'air_alerts', 'air-alert', dataOnly: true, ttl: 60))->handle(app(FcmClient::class));

        Http::assertSent(fn ($request) => ($request['message']['token'] ?? null) === $new
            && ! isset($request['message']['notification'])
            && $request['message']['data']['kind'] === 'air_alert'
            && $request['message']['android']['ttl'] === '60s');
        Http::assertSent(fn ($request) => ($request['message']['token'] ?? null) === $old
            && $request['message']['notification']['body'] === 'Повітряна тривога: Житомир');
    }

    public function test_hush_skips_social_push_but_keeps_urgent_ones(): void
    {
        $this->configureFcm();
        Bus::fake([SendPushNotification::class]);
        $user = User::factory()->create();
        PushDevice::query()->create(['user_id' => $user->id, 'token' => str_repeat('h', 40), 'platform' => 'android']);
        // Тривога в місці людини.
        $this->mock(AlertWatcher::class, fn ($mock) => $mock->shouldReceive('hushed')->andReturn(true));
        $push = fn (string $kind) => app(PushNotifier::class)->notification($user, $user->notifications()->create(['id' => (string) Str::uuid(), 'type' => 'test', 'data' => ['kind' => $kind, 'text' => 'Текст']]));

        $push('friend_request');
        Bus::assertNotDispatched(SendPushNotification::class);
        $push('new_login');
        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->data['kind'] === 'new_login');
    }
}
