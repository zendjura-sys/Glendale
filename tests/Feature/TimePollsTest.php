<?php

namespace Tests\Feature;

use App\Models\CallPlan;
use App\Models\Conversation;
use App\Models\FamilyEvent;
use App\Models\Friendship;
use App\Models\GtaServer;
use App\Models\Message;
use App\Models\TimePoll;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Families\FamilyChat;
use App\Services\Families\FamilyService;
use App\Services\Messenger;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** «Коли всім зручно»: варіанти часу в групі, відповіді й перетворення на дзвінок чи подію. */
class TimePollsTest extends TestCase
{
    use RefreshDatabase;

    private User $author;

    private User $friend;

    private Conversation $group;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/twirp/*' => Http::response(['participants' => []])]);
        app(SiteSettings::class)->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        app(SiteSettings::class)->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
        // Наступної ночі в Україні годинник переводять уперед.
        Carbon::setTestNow(Carbon::parse('2027-03-27 12:00', 'Europe/Kyiv'));
        $this->author = User::factory()->create(['timezone' => 'Europe/Kyiv']);
        $this->friend = User::factory()->create(['timezone' => 'America/New_York']);
        Friendship::query()->create(['requester_id' => $this->author->id, 'addressee_id' => $this->friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $this->group = app(Messenger::class)->createGroup($this->author, 'Рейд', [$this->friend->id]);
    }

    /**
     * @param  list<string>|null  $times
     * @return array<string, mixed>
     */
    private function make(?array $times = null, ?Conversation $chat = null): array
    {
        return $this->actingAs($this->author)->postJson('/messages/'.($chat ?? $this->group)->id.'/time-polls', [
            'title' => 'Збір перед рейдом',
            'times' => $times ?? ['2027-03-28T20:00', '2027-03-27T20:00'],
        ])->assertCreated()->json('message');
    }

    private function path(int $message, string $tail = '', ?Conversation $chat = null): string
    {
        return '/messages/'.($chat ?? $this->group)->id."/messages/$message/time-poll$tail";
    }

    public function test_everyone_answers_each_option_in_own_zone(): void
    {
        $message = $this->make();
        $options = $message['time_poll']['options'];
        // Відсортовано; 20:00 до переходу на літній час — 18:00 UTC, після — 17:00.
        $this->assertSame(['2027-03-27T18:00:00+00:00', '2027-03-28T17:00:00+00:00'], array_map(fn ($o) => Carbon::parse($o['starts_at'])->utc()->toIso8601String(), $options));
        $this->assertSame([$this->author->id], $options[0]['yes']);

        $say = fn (?string $answer) => $this->actingAs($this->friend)->postJson($this->path($message['id']), ['option' => $options[1]['id'], 'answer' => $answer]);
        $say('maybe')->assertOk()->assertJsonPath('message.time_poll.options.1.maybe', [$this->friend->id]);
        $say('yes')->assertOk()->assertJsonPath('message.time_poll.options.1.maybe', [])->assertJsonPath('message.time_poll.options.1.yes', [$this->author->id, $this->friend->id]);
        $say('perhaps')->assertStatus(422);
        $say(null)->assertOk()->assertJsonPath('message.time_poll.options.1.yes', [$this->author->id]);
        $this->actingAs(User::factory()->create())->postJson($this->path($message['id']), ['option' => $options[0]['id'], 'answer' => 'yes'])->assertNotFound();

        // Чужий варіант не приймаємо, минулий — теж.
        $other = $this->make(['2027-03-27T21:00', '2027-03-27T22:00']);
        $this->actingAs($this->friend)->postJson($this->path($message['id']), ['option' => $other['time_poll']['options'][0]['id'], 'answer' => 'yes'])->assertNotFound();
        $this->travel(9)->hours();
        $this->actingAs($this->friend)->postJson($this->path($message['id']), ['option' => $options[0]['id'], 'answer' => 'yes'])->assertStatus(422);
        $this->actingAs($this->friend)->postJson($this->path($message['id']), ['option' => $options[1]['id'], 'answer' => 'yes'])->assertOk();

        // Вийшов із групи — у відповідях його немає.
        app(Messenger::class)->removeMember($this->group, $this->author, $this->friend);
        $this->actingAs($this->author)->postJson($this->path($message['id']), ['option' => $options[1]['id'], 'answer' => 'no'])->assertOk()
            ->assertJsonPath('message.time_poll.options.1.yes', []);
    }

    public function test_bad_times_are_refused(): void
    {
        $send = fn (array $times) => $this->actingAs($this->author)->postJson("/messages/{$this->group->id}/time-polls", ['title' => 'Збір', 'times' => $times]);
        $send(['2027-03-28T20:00'])->assertStatus(422);
        $send(['2027-03-28T20:00', '2027-03-28T20:00'])->assertStatus(422);
        $send(['2027-03-27T10:00', '2027-03-28T20:00'])->assertStatus(422);
        $send(array_map(fn ($h) => "2027-03-28T1$h:00", range(0, 8)))->assertStatus(422);
        $this->assertSame(0, TimePoll::query()->count());

        $direct = app(Messenger::class)->direct($this->author, $this->friend);
        $this->actingAs($this->author)->postJson("/messages/$direct->id/time-polls", ['title' => 'Збір', 'times' => ['2027-03-28T20:00', '2027-03-28T21:00']])->assertStatus(422);
    }

    public function test_author_turns_option_into_call_once(): void
    {
        $message = $this->make();
        $this->assertSame(['call' => true, 'event' => false], $message['time_poll']['can']);
        $option = $message['time_poll']['options'][1]['id'];
        $this->actingAs($this->friend)->postJson($this->path($message['id'], '/decide'), ['option' => $option, 'as' => 'call'])->assertForbidden();
        $this->actingAs($this->author)->postJson($this->path($message['id'], '/decide'), ['option' => $option, 'as' => 'event'])->assertForbidden();
        $this->actingAs($this->author)->postJson($this->path($message['id'], '/decide'), ['option' => $option, 'as' => 'call'])->assertOk()
            ->assertJsonPath('message.time_poll.closed', true)->assertJsonPath('message.time_poll.outcome', 'call')->assertJsonPath('message.time_poll.chosen_id', $option);
        $this->actingAs($this->author)->postJson($this->path($message['id'], '/decide'), ['option' => $option, 'as' => 'call'])->assertStatus(422);
        $this->assertSame('2027-03-28 17:00', CallPlan::query()->sole()->starts_at->utc()->format('Y-m-d H:i'));
        $this->actingAs($this->friend)->postJson($this->path($message['id']), ['option' => $option, 'answer' => 'yes'])->assertStatus(422);
    }

    public function test_failed_call_leaves_poll_open(): void
    {
        for ($i = 1; $i <= 10; $i++) {
            CallPlan::query()->create(['message_id' => Message::query()->create(['conversation_id' => $this->group->id, 'user_id' => $this->author->id, 'type' => Message::TYPE_CALL_PLAN, 'body' => "№$i"])->id, 'conversation_id' => $this->group->id, 'starts_at' => now()->addDays($i)]);
        }
        $message = $this->make();
        $this->actingAs($this->author)->postJson($this->path($message['id'], '/decide'), ['option' => $message['time_poll']['options'][0]['id'], 'as' => 'call'])->assertStatus(422);
        $this->assertNull(TimePoll::query()->sole()->closed_at);
    }

    public function test_family_leader_makes_event_and_anyone_managing_can_close(): void
    {
        $server = GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
        $family = app(FamilyService::class)->create($this->author, ['server_id' => $server->id, 'name' => 'Wolves', 'tag' => 'WLF', 'rp_nickname' => 'Wo_Lf', 'static_id' => '7']);
        $chat = app(FamilyChat::class)->ensure($family);
        $message = $this->make(null, $chat);
        $this->assertTrue($message['time_poll']['can']['event']);
        $this->actingAs($this->author)->postJson($this->path($message['id'], '/decide', $chat), ['option' => $message['time_poll']['options'][0]['id'], 'as' => 'event'])->assertOk()
            ->assertJsonPath('message.time_poll.outcome', 'event');
        $event = FamilyEvent::query()->sole();
        $this->assertSame(['Збір перед рейдом', '2027-03-27 18:00'], [$event->title, $event->starts_at->utc()->format('Y-m-d H:i')]);

        $second = $this->make();
        $this->actingAs($this->friend)->deleteJson($this->path($second['id']))->assertForbidden();
        $this->actingAs($this->author)->deleteJson($this->path($second['id']))->assertOk()->assertJsonPath('message.time_poll.closed', true)->assertJsonPath('message.time_poll.outcome', null);
    }

    public function test_app_uses_same_routes(): void
    {
        $api = $this->withToken(app(ApiTokens::class)->issue($this->author, 'x'));
        $message = $api->postJson("/api/v1/site/messages/{$this->group->id}/time-polls", ['title' => 'Збір', 'times' => ['2027-03-28T20:00:00Z', '2027-03-28T21:00:00Z']])->assertCreated()->json('message');
        $api->postJson('/api/v1/site'.$this->path($message['id']), ['option' => $message['time_poll']['options'][0]['id'], 'answer' => 'no'])->assertOk();
        $api->postJson('/api/v1/site'.$this->path($message['id'], '/decide'), ['option' => $message['time_poll']['options'][1]['id'], 'as' => 'call'])->assertOk();
        $api->deleteJson('/api/v1/site'.$this->path($message['id']))->assertOk();
    }

    public function test_plugin_off(): void
    {
        app(Plugins::class)->set('time_polls', false);
        $this->actingAs($this->author)->postJson("/messages/{$this->group->id}/time-polls", ['title' => 'Збір', 'times' => ['2027-03-28T20:00', '2027-03-28T21:00']])->assertNotFound();
    }
}
