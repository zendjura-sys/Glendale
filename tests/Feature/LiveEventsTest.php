<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\GtaServer;
use App\Models\PartyPost;
use App\Models\PushDevice;
use App\Models\ServerEvent;
use App\Models\ServerEventRsvp;
use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Notifications\FriendRequestAccepted;
use App\Services\Events\LiveEvents;
use App\Services\Notify\NotifyGroups;
use App\Services\Push\FcmClient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Mockery\MockInterface;
use Tests\TestCase;

/** Сповіщення в шторці телефону: групи за темами й живий відлік до події (T52, T55). */
class LiveEventsTest extends TestCase
{
    use RefreshDatabase;

    private MockInterface $fcm;

    protected function setUp(): void
    {
        parent::setUp();
        $this->fcm = $this->mock(FcmClient::class);
        $this->fcm->shouldReceive('configured')->andReturn(true)->byDefault();
    }

    private function phone(User $user, bool $new = true): PushDevice
    {
        return PushDevice::query()->create(['user_id' => $user->id, 'token' => str_repeat('x', 30).$user->id, 'platform' => 'android', 'local_render' => true, 'alert_render' => true, 'action_render' => true, 'group_render' => $new]);
    }

    private function server(): GtaServer
    {
        return GtaServer::query()->create(['slug' => 'quant-rp', 'name' => 'Quant RP', 'platform' => 'pc', 'multiplayer' => 'ragemp', 'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed']);
    }

    /** @return list<array<string, string>> */
    private function sent(): array
    {
        $data = Bus::dispatched(SendPushNotification::class, fn (SendPushNotification $j) => $j->data['type'] === LiveEvents::TYPE)->map(fn (SendPushNotification $j) => ['user' => (string) $j->userId, ...$j->data])->all();
        Bus::fake([SendPushNotification::class]);

        return array_values($data);
    }

    public function test_countdown_goes_only_to_those_who_pressed_going_and_only_when_something_changed(): void
    {
        Bus::fake([SendPushNotification::class]);
        [$going, $declined, $old, $friend] = User::factory()->count(4)->create()->all();
        foreach ([$going, $declined, $friend] as $user) {
            $this->phone($user);
        }
        $this->phone($old, new: false);
        $event = ServerEvent::query()->create(['gta_server_id' => $this->server()->id, 'user_id' => $going->id, 'title' => 'Рейд', 'type' => 'other', 'starts_at' => now()->addMinutes(20), 'source' => 'manual']);
        foreach ([[$going, ServerEventRsvp::GOING], [$declined, ServerEventRsvp::DECLINED], [$old, ServerEventRsvp::GOING]] as [$user, $status]) {
            ServerEventRsvp::query()->create(['server_event_id' => $event->id, 'user_id' => $user->id, 'status' => $status]);
        }
        $live = app(LiveEvents::class);

        $this->assertSame(1, $live->tick());
        $push = $this->sent()[0];
        $this->assertSame([(string) $going->id, 'soon', 'Рейд', '1', (string) $event->starts_at->getTimestamp()], [$push['user'], $push['state'], $push['name'], $push['others'], $push['starts_at']]);
        // Відлік рахує телефон: поки нічого не змінилося, сервер мовчить.
        $this->travel(1)->minutes();
        $this->assertSame(0, $live->tick());

        ServerEventRsvp::query()->create(['server_event_id' => $event->id, 'user_id' => $friend->id, 'status' => ServerEventRsvp::GOING]);
        $this->assertSame(2, $live->tick());
        $this->assertStringContainsString($friend->first_name, collect($this->sent())->firstWhere('user', (string) $going->id)['names']);

        // Почалося.
        $this->travel(21)->minutes();
        $this->assertSame(2, $live->tick());
        $this->assertSame(['started'], collect($this->sent())->pluck('state')->unique()->all());
        // Передумав — картка зникає лише в нього, в іншого — одним іменем менше.
        ServerEventRsvp::query()->where('user_id', $friend->id)->update(['status' => ServerEventRsvp::DECLINED]);
        $live->tick();
        $sent = collect($this->sent());
        $this->assertSame('ended', $sent->firstWhere('user', (string) $friend->id)['state']);
        $this->assertSame('started', $sent->firstWhere('user', (string) $going->id)['state']);
        // Минуло — прибираємо.
        $this->travel(60)->minutes();
        $live->tick();
        $this->assertSame(['ended'], collect($this->sent())->pluck('state')->all());
        $this->assertSame(0, $live->tick());
    }

    public function test_party_offers_voice_and_tournament_shows_my_score(): void
    {
        Bus::fake([SendPushNotification::class]);
        [$host, $guest] = User::factory()->count(2)->create()->all();
        $this->phone($guest);
        $party = PartyPost::query()->create(['user_id' => $host->id, 'title' => 'Катка', 'slots' => 4, 'starts_at' => now()->addMinutes(10), 'expires_at' => now()->addDay()]);
        $live = app(LiveEvents::class);
        $this->assertSame(0, $live->tick());
        $party->members()->create(['user_id' => $guest->id]);
        $live->tick();
        $push = $this->sent()[0];
        $this->assertSame(['party', (string) $party->id, '/party/'.$party->id], [$push['voice_type'], $push['voice_id'], $push['url']]);
        $party->update(['closed_at' => now()]);

        $tournament = Tournament::query()->create(['gta_server_id' => $this->server()->id, 'user_id' => $host->id, 'title' => 'Кубок', 'kind' => Tournament::BRACKET, 'status' => Tournament::RUNNING, 'starts_at' => now()->subHour()]);
        $a = TournamentEntry::query()->create(['tournament_id' => $tournament->id, 'user_id' => $guest->id]);
        $b = TournamentEntry::query()->create(['tournament_id' => $tournament->id, 'user_id' => $host->id]);
        $match = TournamentMatch::query()->create(['tournament_id' => $tournament->id, 'stage' => 'main', 'round' => 1, 'slot' => 0, 'a_entry_id' => $a->id, 'b_entry_id' => $b->id, 'live_at' => now(), 'live_score' => '7:5']);
        $live->tick();
        $this->assertSame('7:5', collect($this->sent())->firstWhere('key', 'tournament-'.$tournament->id)['score']);
        $match->update(['live_score' => '8:5']);
        $live->tick();
        $this->assertSame('8:5', collect($this->sent())->firstWhere('key', 'tournament-'.$tournament->id)['score']);
    }

    public function test_old_app_never_gets_live_card_and_new_app_groups_everything_itself(): void
    {
        [$new, $old, $friend] = User::factory()->count(3)->create()->all();
        $this->phone($new);
        $this->phone($old, new: false);
        // Живу картку старому застосунку не шлемо зовсім.
        $this->fcm->shouldReceive('send')->once()->withArgs(fn ($token, $t, $b, $data, $channel, $tag, $local) => str_ends_with($token, 'x'.$new->id) && $data['type'] === LiveEvents::TYPE && $local === true)->andReturn(FcmClient::SENT);
        foreach ([$new, $old] as $user) {
            (new SendPushNotification($user->id, 'Рейд', '', ['type' => LiveEvents::TYPE, 'key' => 'server-1', 'state' => 'ended'], 'live', 'live-server-1', dataOnly: true, appOnly: true))->handle($this->fcm);
        }

        // Звичайне сповіщення: новому — даними з назвою групи, старому — як раніше, показує система.
        $this->fcm->shouldReceive('send')->once()->withArgs(fn ($token, $t, $b, $data, $channel, $tag, $local) => str_ends_with($token, 'x'.$new->id) && ($data['shade'] ?? null) === 'system' && $local === true)->andReturn(FcmClient::SENT);
        $this->fcm->shouldReceive('send')->once()->withArgs(fn ($token, $t, $b, $data, $channel, $tag, $local) => str_ends_with($token, 'x'.$old->id) && ($data['type'] ?? null) === 'notification' && $local === false)->andReturn(FcmClient::SENT);
        $new->notify(new FriendRequestAccepted($friend));
        $old->notify(new FriendRequestAccepted($friend));

        $this->assertSame(['communities', 'communities', 'games', 'games', 'system'], array_map(NotifyGroups::shade(...), ['family_shift', 'community_topic', 'party_time', 'friend_playing', 'post_like']));
    }
}
