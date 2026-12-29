<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\Call;
use App\Models\CallParticipant;
use App\Models\CallPlan;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\FamilyEvent;
use App\Models\Friendship;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\User;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyService;
use App\Services\Messenger;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** «Запланувати дзвінок» у чаті: картка, відповіді, нагадування, вхід без загального дзвінка. */
class CallPlansTest extends TestCase
{
    use RefreshDatabase;

    private User $author;

    private User $friend;

    private User $third;

    private Conversation $group;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/twirp/*' => Http::response(['participants' => []])]);
        app(SiteSettings::class)->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        app(SiteSettings::class)->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
        Carbon::setTestNow(Carbon::parse('2026-12-26 12:00', 'Europe/Kyiv'));
        $this->author = User::factory()->create(['timezone' => 'Europe/Kyiv']);
        $this->friend = User::factory()->create(['timezone' => 'America/New_York']);
        $this->third = User::factory()->create(['timezone' => 'Europe/Kyiv']);
        foreach ([$this->friend, $this->third] as $user) {
            Friendship::query()->create(['requester_id' => $this->author->id, 'addressee_id' => $user->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        }
        $this->group = app(Messenger::class)->createGroup($this->author, 'Рейд', [$this->friend->id, $this->third->id]);
    }

    private function plan(array $data = [], ?User $by = null, ?Conversation $chat = null): TestResponse
    {
        return $this->actingAs($by ?? $this->author)->postJson('/messages/'.($chat ?? $this->group)->id.'/call-plans', ['title' => 'Збір перед рейдом', 'at' => now()->addHours(2)->toIso8601String(), ...$data]);
    }

    private function path(int $message): string
    {
        return "/messages/{$this->group->id}/messages/{$message}/call-plan";
    }

    /** @return list<string> */
    private function notices(User $user): array
    {
        return $user->notifications()->where('data->kind', 'call_plan')->oldest()->get()->map(fn ($n) => (string) $n->data['text'])->all();
    }

    public function test_card_collects_answers_and_reminds_only_those_who_come(): void
    {
        $id = $this->plan()->assertCreated()->assertJsonPath('message.type', 'call_plan')->assertJsonPath('message.body', 'Збір перед рейдом')
            ->assertJsonPath('message.call_plan.going_ids', [$this->author->id])->json('message.id');
        $this->actingAs($this->friend)->postJson($this->path($id), ['going' => true])->assertOk()
            ->assertJsonPath('message.call_plan.going_ids', [$this->author->id, $this->friend->id]);
        $this->actingAs($this->third)->postJson($this->path($id), ['going' => false])->assertOk()->assertJsonPath('message.call_plan.declined_ids', [$this->third->id]);
        $this->actingAs(User::factory()->create())->postJson($this->path($id), ['going' => true])->assertNotFound();

        $this->travel(109)->minutes();
        $this->artisan('messages:tick');
        $this->assertSame([], $this->notices($this->author));
        $this->travel(1)->minutes();
        $this->artisan('messages:tick');
        $this->artisan('messages:tick');
        $this->assertSame(['Через 10 хв дзвінок «Збір перед рейдом». Зайти можна вже зараз.'], $this->notices($this->author));
        $this->assertCount(1, $this->notices($this->friend));
        $this->assertSame([], $this->notices($this->third));
        $this->assertSame("/messages/{$this->group->id}?m={$id}", $this->friend->notifications()->where('data->kind', 'call_plan')->sole()->data['url']);
    }

    public function test_member_who_left_is_not_in_the_list_and_gets_no_reminder(): void
    {
        $id = $this->plan()->json('message.id');
        $this->actingAs($this->friend)->postJson($this->path($id), ['going' => true])->assertOk();
        app(Messenger::class)->removeMember($this->group, $this->friend, $this->friend);
        $this->actingAs($this->author)->postJson($this->path($id), ['going' => true])->assertOk()->assertJsonPath('message.call_plan.going_ids', [$this->author->id]);
        $this->travel(111)->minutes();
        $this->artisan('messages:tick');
        $this->assertSame([], $this->notices($this->friend));
        $this->assertCount(1, $this->notices($this->author));
    }

    public function test_time_survives_clock_change_and_shows_in_each_zone(): void
    {
        Carbon::setTestNow(Carbon::parse('2027-03-27 12:00', 'Europe/Kyiv'));
        // Наступного дня в Києві вже літній час: 19:00 — це 16:00 UTC, а не 17:00.
        $id = $this->plan(['at' => '2027-03-28T19:00:00+03:00'])->assertCreated()->assertJsonPath('message.call_plan.starts_at', '2027-03-28T16:00:00+00:00')->json('message.id');
        $this->actingAs($this->friend)->postJson($this->path($id), ['going' => true]);
        $this->actingAs($this->author)->patchJson($this->path($id), ['title' => 'Збір', 'at' => '2027-03-28T20:30:00+03:00'])->assertOk()
            ->assertJsonPath('message.body', 'Збір')->assertJsonPath('message.call_plan.going_ids', [$this->author->id]);
        $this->assertSame(['Дзвінок «Збір» перенесено на 28.03 13:30. Підтвердьте, що будете.'], $this->notices($this->friend));
        $this->assertSame([], $this->notices($this->author));
    }

    public function test_only_author_or_group_manager_changes_and_cancels(): void
    {
        $id = $this->plan(by: $this->friend)->assertCreated()->json('message.id');
        $this->actingAs($this->third)->deleteJson($this->path($id))->assertForbidden();
        $this->actingAs($this->third)->patchJson($this->path($id), ['title' => 'Інше', 'at' => now()->addDay()->toIso8601String()])->assertForbidden();
        $this->actingAs($this->author)->deleteJson($this->path($id))->assertOk()->assertJsonPath('message.call_plan.cancelled', true);
        $this->assertSame(['Дзвінок «Збір перед рейдом» скасовано.'], $this->notices($this->friend));
        $this->actingAs($this->third)->postJson($this->path($id), ['going' => true])->assertUnprocessable();
        $this->plan(['at' => now()->subHour()->toIso8601String()])->assertUnprocessable();
        $this->plan(['at' => now()->addYear()->toIso8601String()])->assertUnprocessable();
        // Картка не пересилається: час і вхід — лише цього чату.
        $this->actingAs($this->author)->postJson("/messages/{$this->group->id}/messages/{$id}/forward", ['conversation_id' => $this->group->id])->assertStatus(422);
    }

    public function test_entering_from_card_rings_nobody_and_waits(): void
    {
        $id = $this->plan()->json('message.id');
        $call = fn (User $user) => $this->actingAs($user)->postJson("/messages/{$this->group->id}/call", ['plan' => $id]);
        $call($this->author)->assertUnprocessable();
        $this->travel(111)->minutes();
        Queue::fake();
        $call($this->author)->assertOk();
        Queue::assertNotPushed(SendPushNotification::class);
        $live = Call::query()->sole();
        $this->assertSame(0, $live->participants()->where('state', CallParticipant::STATE_INVITED)->count());
        $this->travel(5)->minutes();
        $this->artisan('calls:expire');
        $this->assertTrue($live->fresh()->isLive());
        $call($this->friend)->assertOk()->assertJsonPath('call.id', $live->id);
        $this->assertNotNull($live->fresh()->answered_at);
        // Звичайна кнопка дзвінка кличе всіх, як і раніше.
        $live->update(['status' => Call::STATUS_ENDED]);
        $this->actingAs($this->author)->postJson("/messages/{$this->group->id}/call")->assertOk();
        Queue::assertPushed(SendPushNotification::class);
    }

    public function test_family_event_is_offered_and_card_follows_it(): void
    {
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $family = app(FamilyService::class)->create($this->author, ['server_id' => $server->id, 'name' => 'Wolves', 'tag' => 'WLF', 'rp_nickname' => 'Wo_Lf', 'static_id' => '7']);
        $this->assertInstanceOf(Family::class, $family);
        $chat = app(FamilyChat::class)->ensure($family);
        $event = FamilyEvent::query()->create(['family_id' => $family->id, 'title' => 'Капт', 'type' => array_key_first(FamilyEvent::TYPES), 'status' => FamilyEvent::STATUS_PLANNED, 'starts_at' => now()->addDay()]);

        $this->actingAs($this->author)->getJson("/messages/{$chat->id}/call-plans/events")->assertOk()->assertJsonPath('events.0.key', 'family:'.$event->id);
        $id = $this->plan(['event' => 'family:'.$event->id, 'title' => null, 'at' => null], chat: $chat)->assertCreated()
            ->assertJsonPath('message.body', 'Капт')->assertJsonPath('message.call_plan.from_event', true)->json('message.id');
        $this->getJson("/messages/{$chat->id}/call-plans/events")->assertJsonCount(0, 'events');
        $this->plan(['event' => 'family:'.$event->id], chat: $chat)->assertUnprocessable();

        $event->update(['starts_at' => now()->addDays(2), 'title' => 'Капт 2']);
        $this->artisan('messages:tick');
        $plan = CallPlan::query()->where('message_id', $id)->sole();
        $this->assertTrue($plan->starts_at->equalTo($event->starts_at));
        $this->assertSame('Капт 2', Message::query()->find($id)?->body);
        $event->update(['status' => FamilyEvent::STATUS_CANCELLED]);
        $this->artisan('messages:tick');
        $this->assertNotNull($plan->fresh()->cancelled_at);
    }

    public function test_direct_chat_reminds_the_friend_who_did_not_answer(): void
    {
        $chat = app(Messenger::class)->direct($this->author, $this->friend);
        $this->plan(chat: $chat)->assertCreated();
        $this->travel(111)->minutes();
        $this->artisan('messages:tick');
        $this->assertCount(1, $this->notices($this->friend));
    }
}
