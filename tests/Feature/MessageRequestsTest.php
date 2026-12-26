<?php

namespace Tests\Feature;

use App\Events\Messenger\ConversationRead;
use App\Events\Messenger\InboxUpdated;
use App\Jobs\SendPushNotification;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyService;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Services\Voice\Calls;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Запити на листування: незнайомий пише тому, хто обрав «Через запит». */
class MessageRequestsTest extends TestCase
{
    use RefreshDatabase;

    private User $anna;

    private User $stranger;

    protected function setUp(): void
    {
        parent::setUp();
        $this->anna = User::factory()->create(['message_privacy' => User::MESSAGES_REQUEST, 'username' => 'anna_gc']);
        $this->stranger = User::factory()->create(['created_at' => now()->subYear()]);
    }

    private function chat(?User $from = null): Conversation
    {
        return app(Messenger::class)->direct($from ?? $this->stranger, $this->anna);
    }

    private function write(User $from, Conversation $chat, string $text = 'Привіт!')
    {
        return $this->actingAs($from)->postJson(route('messages.store', $chat), ['body' => $text]);
    }

    private function token(User $user): string
    {
        return app(ApiTokens::class)->issue($user, 'android');
    }

    private function lists(int $chats, int $requests): void
    {
        $this->actingAs($this->anna)->get('/messages')->assertInertia(fn (Assert $page) => $page->has('conversations', $chats)->has('requests', $requests));
    }

    public function test_first_message_waits_in_requests_without_any_signal(): void
    {
        Event::fake([InboxUpdated::class, ConversationRead::class]);
        Queue::fake([SendPushNotification::class]);
        $chat = $this->chat();
        $this->write($this->stranger, $chat, '@anna_gc глянь')->assertCreated();

        $this->lists(0, 1);
        Queue::assertNotPushed(SendPushNotification::class);
        Event::assertNotDispatched(InboxUpdated::class, fn (InboxUpdated $e) => $e->userId === $this->anna->id);
        $this->assertSame(0, $this->anna->notifications()->count());
        $this->assertSame(0, app(Messenger::class)->unreadConversations($this->anna));

        $this->actingAs($this->anna)->get("/messages/{$chat->id}")->assertInertia(fn (Assert $page) => $page
            ->where('active.request', true)->where('active.photos_from', [$this->anna->id])->has('conversations', 0)->has('requests', 1));
        // Прочитали — відправник про це не дізнається й запит не прийнято.
        $this->actingAs($this->anna)->postJson("/messages/{$chat->id}/read", ['message_id' => Message::query()->max('id')])->assertOk();
        Event::assertNotDispatched(ConversationRead::class);
        $this->actingAs($this->stranger)->get("/messages/{$chat->id}")->assertInertia(fn (Assert $page) => $page
            ->where('active.request', false)->where('active.read_up_to', 0)->where('active.can_write', true)->has('conversations', 1));
        $this->lists(0, 1);
        // Дзвінком запит не обійти.
        $this->assertFalse(app(Calls::class)->canCall($chat, $this->stranger));
    }

    public function test_three_messages_until_the_answer_and_the_answer_accepts(): void
    {
        $chat = $this->chat();
        foreach (range(1, 3) as $n) {
            $this->write($this->stranger, $chat, "Повідомлення {$n}")->assertCreated();
        }
        Message::query()->latest('id')->first()->delete();
        $this->write($this->stranger, $chat)->assertUnprocessable()->assertJsonValidationErrors('body');
        $this->assertFalse(app(Messenger::class)->canInvite($this->stranger, $this->anna));

        $this->write($this->anna, $chat, 'О, привіт')->assertCreated();
        $this->lists(1, 0);
        $this->write($this->stranger, $chat)->assertCreated();
        $this->assertSame(1, app(Messenger::class)->unreadConversations($this->anna));
        $this->assertTrue(app(Calls::class)->canCall($chat, $this->stranger));
    }

    public function test_accept_delete_and_block(): void
    {
        $chat = $this->chat();
        $this->write($this->stranger, $chat);
        // Чужий запит і власна бесіда відправника — не для цих дій.
        $this->actingAs($this->stranger)->postJson("/messages/{$chat->id}/request")->assertNotFound();
        $this->actingAs($this->anna)->deleteJson("/messages/{$chat->id}/request")->assertOk();
        $this->lists(0, 0);
        $this->write($this->stranger, $chat, 'Ще раз')->assertCreated();
        $this->lists(0, 0);
        $this->assertSame(2, Message::query()->count());

        $this->actingAs($this->anna)->postJson("/messages/{$chat->id}/request")->assertOk();
        $this->lists(1, 0);
        $this->actingAs($this->anna)->postJson("/messages/{$chat->id}/request")->assertNotFound();

        $other = User::factory()->create(['created_at' => now()->subYear()]);
        $second = $this->chat($other);
        $this->write($other, $second);
        $this->actingAs($this->anna)->postJson("/messages/{$second->id}/request/block")->assertOk();
        $this->lists(1, 0);
        $this->write($other, $second)->assertForbidden();
    }

    public function test_people_you_know_and_old_chats_are_not_requests(): void
    {
        $friend = User::factory()->create();
        app(FriendshipService::class)->request($friend, $this->anna);
        app(FriendshipService::class)->accept($this->anna, $friend);
        $relative = User::factory()->create(['created_at' => now()->subYear()]);
        $server = GtaServer::query()->create(['slug' => 'c-rp', 'name' => 'C RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $family = app(FamilyService::class)->create($relative, ['server_id' => $server->id, 'name' => 'Barzini', 'tag' => 'BRZ', 'rp_nickname' => 'Emilio_Barzini', 'static_id' => '3']);
        FamilyMember::query()->create(['family_id' => $family->id, 'user_id' => $this->anna->id, 'rp_nickname' => 'Rocco_Lampone', 'static_id' => '4', 'rank' => 1, 'status' => FamilyMember::STATUS_ACTIVE, 'joined_at' => now()]);
        $staff = User::factory()->admin()->create();
        foreach ([$friend, $relative, $staff] as $user) {
            $this->write($user, $this->chat($user))->assertCreated();
        }
        // Бесіда, що почалася до зміни налаштування.
        $this->anna->update(['message_privacy' => User::MESSAGES_EVERYONE]);
        $this->write($this->stranger, $this->chat())->assertCreated();
        $this->anna->update(['message_privacy' => User::MESSAGES_REQUEST]);
        foreach (range(1, 5) as $n) {
            $this->write($this->stranger, $this->chat(), "Ще {$n}")->assertCreated();
        }
        $direct = Conversation::query()->where('type', Conversation::TYPE_DIRECT)->count();
        $this->assertSame(4, $direct);
        $this->actingAs($this->anna)->get('/messages')->assertInertia(fn (Assert $page) => $page->has('requests', 0));
        $this->assertSame(0, $this->anna->hasMany(ConversationParticipant::class)->whereNotNull('request')->count());
    }

    public function test_becoming_friends_moves_the_request_to_chats(): void
    {
        $this->write($this->stranger, $this->chat());
        $this->lists(0, 1);
        app(FriendshipService::class)->request($this->stranger, $this->anna);
        app(FriendshipService::class)->accept($this->anna, $this->stranger);
        $this->lists(1, 0);
    }

    public function test_app_gets_requests_and_actions_and_the_setting(): void
    {
        $chat = $this->chat();
        $this->write($this->stranger, $chat);
        $this->app['auth']->forgetGuards();
        $token = $this->token($this->anna);
        $this->withToken($token)->getJson('/api/v1/messages')->assertOk()->assertJsonCount(0, 'conversations')->assertJsonPath('requests.0.id', $chat->id)->assertJsonPath('unread', 0);
        $this->withToken($token)->getJson("/api/v1/messages/{$chat->id}")->assertOk()->assertJsonPath('conversation.request', true);
        $this->withToken($token)->deleteJson("/api/v1/site/messages/{$chat->id}/request")->assertOk();
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/request")->assertOk();
        $this->withToken($token)->postJson("/api/v1/site/messages/{$chat->id}/request/block")->assertNotFound();
    }
}
