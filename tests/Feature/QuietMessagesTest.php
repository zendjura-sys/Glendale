<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\PushDevice;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class QuietMessagesTest extends TestCase
{
    use RefreshDatabase;

    public function test_quiet_message_arrives_silently_but_is_counted(): void
    {
        Bus::fake([SendPushNotification::class]);
        [$from, $to] = [User::factory()->create(), User::factory()->create(['username' => 'sleeper'])];
        $chat = $this->chat($from, $to);

        $sent = $this->actingAs($from)->postJson(route('messages.store', $chat), ['body' => 'Не буди @sleeper', 'quiet' => true])
            ->assertCreated()->assertJsonPath('message.quiet', true)->json('message.id');

        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->userId === $to->id && $job->data['type'] === 'message' && ($job->data['quiet'] ?? null) === '1');
        // Згадка — рядок у дзвіночку, без окремого пушу.
        Bus::assertNotDispatched(SendPushNotification::class, fn (SendPushNotification $job) => ($job->data['kind'] ?? null) === 'mention');
        $this->assertTrue($this->mention($to)?->data['silent'] ?? false);
        $this->assertSame(1, app(Messenger::class)->unreadConversations($to));

        // Наступне — звичайне.
        $this->postJson(route('messages.store', $chat), ['body' => 'Прокидайся'])->assertCreated()->assertJsonPath('message.quiet', false);
        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->data['type'] === 'message' && ! isset($job->data['quiet']));

        // Пересилання не успадковує тишу чужого повідомлення.
        $copy = app(Messenger::class)->forward($chat, $to, Message::query()->whereKey($sent)->firstOrFail());
        $this->assertFalse($copy->isQuiet());
    }

    public function test_scheduled_message_stays_quiet_when_it_goes_out(): void
    {
        [$from, $to] = [User::factory()->create(), User::factory()->create(['username' => 'sleeper'])];
        $chat = $this->chat($from, $to);
        $this->actingAs($from)->postJson(route('messages.store', $chat), ['body' => '@sleeper завтра о 8', 'quiet' => true, 'publish_at' => now()->addHours(2)->toIso8601String()])
            ->assertCreated()->assertJsonPath('message.quiet', true);
        $this->assertNull($this->mention($to));

        $this->travel(3)->hours();
        Bus::fake([SendPushNotification::class]);
        $this->assertSame(1, app(Messenger::class)->publishDue());

        Bus::assertDispatchedTimes(SendPushNotification::class, 1);
        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => ($job->data['quiet'] ?? null) === '1');
        $this->assertTrue($this->mention($to)?->data['silent'] ?? false);
    }

    public function test_plugin_can_be_switched_off(): void
    {
        [$from, $to] = [User::factory()->create(), User::factory()->create()];
        $chat = $this->chat($from, $to);
        app(Plugins::class)->set('quiet_messages', false);
        $this->actingAs($from)->postJson(route('messages.store', $chat), ['body' => 'Тихо', 'quiet' => true])->assertNotFound();
    }

    private function mention(User $user): ?DatabaseNotification
    {
        return $user->unreadNotifications()->get()->first(fn (DatabaseNotification $n) => $n->data['kind'] === 'mention');
    }

    private function chat(User $from, User $to): Conversation
    {
        PushDevice::query()->create(['user_id' => $to->id, 'token' => str_repeat('q', 40), 'platform' => 'android', 'local_render' => true]);
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        $this->assertNotFalse($key);
        openssl_pkey_export($key, $pem);
        app(SiteSettings::class)->putSecret('fcm_service_account', (string) json_encode(['type' => 'service_account', 'project_id' => 'gamecon-test', 'client_email' => 'push@gamecon-test.iam.gserviceaccount.com', 'private_key' => $pem]));
        app(FriendshipService::class)->request($from, $to);
        app(FriendshipService::class)->accept($to, $from);

        return app(Messenger::class)->direct($from, $to);
    }
}
