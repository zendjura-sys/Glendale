<?php

namespace Tests\Feature;

use App\Models\Livecast;
use App\Models\LivecastMessage;
use App\Models\LivecastSchedule;
use App\Models\Moment;
use App\Models\Post;
use App\Models\User;
use App\Notifications\LivecastNotice;
use App\Services\Auth\ApiTokens;
use App\Services\Broadcasts\LiveCastExtras;
use App\Services\FriendshipService;
use App\Support\LiveCast\StreamerMode;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** LiveCast, група 8: цілі, «Ставка ефіру», гість в ефірі, рейд, розклад, підсумок і режим стримера. */
class LiveCastExtrasTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/twirp/*' => Http::response([], 200)]);
        $settings = app(SiteSettings::class);
        $settings->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        $settings->putSecret('livekit_api_secret', 'test-livekit-secret-0123456789');
    }

    private function token(User $user): string
    {
        return app(ApiTokens::class)->issue($user, 'android');
    }

    private function startStream(User $host, string $title = 'Raid night'): Livecast
    {
        $id = $this->withToken($this->token($host))->postJson('/api/v1/site/livecast', ['title' => $title])
            ->assertCreated()->json('broadcast.id');

        return Livecast::query()->findOrFail($id);
    }

    public function test_goals_are_set_by_host_and_shown_in_widget(): void
    {
        $host = User::factory()->create();
        $viewer = User::factory()->create();
        $stream = $this->startStream($host);

        $this->withToken($this->token($viewer))->putJson("/api/v1/site/livecast/{$stream->id}/goals", ['goals' => [['kind' => 'likes', 'target' => 10]]])
            ->assertForbidden();
        $this->withToken($this->token($host))->putJson("/api/v1/site/livecast/{$stream->id}/goals", ['goals' => [
            ['kind' => 'likes', 'target' => 10], ['kind' => 'chat', 'target' => 5],
        ]])->assertOk()->assertJsonCount(2, 'goals')->assertJsonPath('goals.0.kind', 'likes');

        $this->get("/embed/livecast/{$stream->id}/goals")->assertOk()->assertSee('Цілі ефіру', false);
        $this->getJson("/embed/livecast/{$stream->id}/goals.json")->assertOk()->assertJsonPath('live', true)->assertJsonCount(2, 'goals');
    }

    public function test_chat_and_subscriber_widgets_for_studio_browser_source(): void
    {
        $host = User::factory()->create();
        $viewer = User::factory()->create();
        $stream = $this->startStream($host);
        $first = LivecastMessage::query()->create(['livecast_id' => $stream->id, 'user_id' => $viewer->id, 'kind' => LivecastMessage::CHAT, 'body' => 'Привіт, чат!']);
        LivecastMessage::query()->create(['livecast_id' => $stream->id, 'user_id' => $host->id, 'kind' => LivecastMessage::EVENT, 'body' => 'Рейд']);
        $second = LivecastMessage::query()->create(['livecast_id' => $stream->id, 'user_id' => $viewer->id, 'kind' => LivecastMessage::DONATION, 'body' => '100 грн']);

        $this->get("/embed/livecast/{$stream->id}/chat")->assertOk()->assertSee('Привіт, чат!')->assertDontSee('Рейд');
        $this->getJson("/embed/livecast/{$stream->id}/chat.json?after={$first->id}")->assertOk()
            ->assertJsonCount(1, 'messages')->assertJsonPath('messages.0.id', $second->id)->assertJsonPath('messages.0.name', $viewer->name);

        $tier = DB::table('author_tiers')->insertGetId(['user_id' => $host->id, 'name' => 'Бронза', 'price' => 50, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('author_subscriptions')->insert(['user_id' => $viewer->id, 'author_id' => $host->id, 'tier_id' => $tier, 'price' => 50, 'expires_at' => now()->addMonth(), 'created_at' => now()->addMinute(), 'updated_at' => now()]);

        $this->get("/embed/livecast/{$stream->id}/subscribers")->assertOk()->assertSee('Нова підписка');
        $this->getJson("/embed/livecast/{$stream->id}/subscribers.json")->assertOk()
            ->assertJsonCount(1, 'subscribers')->assertJsonPath('subscribers.0.name', $viewer->name)->assertJsonPath('subscribers.0.tier', 'Бронза');
    }

    public function test_moment_of_the_day_widget_picks_most_liked_recent_clip(): void
    {
        $host = User::factory()->create();
        $stream = $this->startStream($host);
        $this->get("/embed/livecast/{$stream->id}/moment")->assertOk()->assertDontSee('Момент дня</span>', false);

        $clip = ['user_id' => $host->id, 'provider' => 'youtube', 'url' => 'https://youtu.be/x', 'status' => 'ready'];
        Moment::query()->create($clip + ['external_id' => 'a', 'title' => 'Старий хіт', 'likes_count' => 90])->forceFill(['created_at' => now()->subDays(10)])->save();
        Moment::query()->create($clip + ['external_id' => 'b', 'title' => 'Тихий кліп', 'likes_count' => 1]);
        Moment::query()->create($clip + ['external_id' => 'c', 'title' => 'Ейс на мірадж', 'likes_count' => 12]);

        $this->get("/embed/livecast/{$stream->id}/moment")->assertOk()->assertSee('Ейс на мірадж')->assertDontSee('Старий хіт');
    }

    public function test_viewers_vote_in_stream_poll_and_winner_lands_in_chat(): void
    {
        $host = User::factory()->create();
        $a = User::factory()->create();
        $b = User::factory()->create();
        $stream = $this->startStream($host);

        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/poll", [
            'question' => 'У що далі?', 'options' => ['Dota 2', 'CS2', 'Minecraft'], 'minutes' => 3,
        ])->assertOk()->assertJsonPath('poll.question', 'У що далі?')->assertJsonCount(3, 'poll.options');

        $this->withToken($this->token($a))->postJson("/api/v1/site/livecast/{$stream->id}/poll/vote", ['option' => 1])
            ->assertOk()->assertJsonPath('poll.mine', 1);
        $this->withToken($this->token($b))->postJson("/api/v1/site/livecast/{$stream->id}/poll/vote", ['option' => 1])->assertOk();
        $this->withToken($this->token($a))->postJson("/api/v1/site/livecast/{$stream->id}/poll/vote", ['option' => 9])->assertUnprocessable();

        $this->withToken($this->token($host))->deleteJson("/api/v1/site/livecast/{$stream->id}/poll")
            ->assertOk()->assertJsonPath('poll.open', false)->assertJsonPath('poll.winner', 'CS2');
        $this->assertTrue(LivecastMessage::query()->where('livecast_id', $stream->id)->where('kind', LivecastMessage::EVENT)
            ->where('body', 'like', '%CS2%')->exists());
    }

    public function test_guest_requests_air_and_gets_microphone_after_invite(): void
    {
        $host = User::factory()->create();
        $guest = User::factory()->create();
        $stream = $this->startStream($host);
        $guestToken = $this->token($guest);

        $this->withToken($guestToken)->postJson("/api/v1/site/livecast/{$stream->id}/join")->assertOk()->assertJsonPath('guest_sources', null);
        $this->withToken($guestToken)->postJson("/api/v1/site/livecast/{$stream->id}/guests", ['camera' => true])->assertOk();
        $this->withToken($this->token($host))->getJson("/api/v1/site/livecast/{$stream->id}/state")
            ->assertOk()->assertJsonPath('guests.queue.0.user.id', $guest->id);

        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/guests/{$guest->id}")->assertOk();
        $sources = $this->withToken($guestToken)->postJson("/api/v1/site/livecast/{$stream->id}/join")->assertOk()->json('guest_sources');
        $this->assertContains('microphone', $sources);

        $this->withToken($this->token($host))->deleteJson("/api/v1/site/livecast/{$stream->id}/guests/{$guest->id}")->assertOk();
        $this->withToken($guestToken)->postJson("/api/v1/site/livecast/{$stream->id}/join")->assertOk()->assertJsonPath('guest_sources', null);
    }

    public function test_raid_ends_stream_and_notifies_target_host(): void
    {
        Notification::fake();
        $host = User::factory()->create();
        $other = User::factory()->create();
        $stream = $this->startStream($host, 'Мій ефір');
        $target = $this->startStream($other, 'Чужий ефір');

        $this->withToken($this->token($host))->getJson("/api/v1/site/livecast/{$stream->id}/raid-targets")
            ->assertOk()->assertJsonPath('targets.0.id', $target->id);
        $this->withToken($this->token($other))->postJson("/api/v1/site/livecast/{$stream->id}/raid", ['target' => $target->id])->assertForbidden();
        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/raid", ['target' => $target->id])
            ->assertOk()->assertJsonPath('raid.to', $target->id);

        $this->assertSame(Livecast::ENDED, $stream->fresh()?->status);
        Notification::assertSentTo($other, LivecastNotice::class, fn (LivecastNotice $n) => $n->kind === 'livecast_raid');
        $this->assertTrue(LivecastMessage::query()->where('livecast_id', $target->id)->where('kind', LivecastMessage::EVENT)->exists());
        // Глядачі завершеного ефіру бачать, куди пішов рейд.
        $this->withToken($this->token(User::factory()->create()))->getJson("/api/v1/site/livecast/{$stream->id}/state")
            ->assertOk()->assertJsonPath('raid.id', $target->id);
    }

    public function test_schedule_is_announced_an_hour_before_to_feed_and_friends(): void
    {
        Notification::fake();
        $host = User::factory()->create();
        $friend = User::factory()->create();
        app(FriendshipService::class)->request($host, $friend);
        app(FriendshipService::class)->accept($friend, $host);

        $this->withToken($this->token($host))->postJson('/api/v1/site/livecast/schedule', [
            'title' => 'Нічний рейд', 'category' => 'MMO', 'starts_at' => now()->addMinutes(40)->toIso8601String(),
        ])->assertOk()->assertJsonPath('mine.0.title', 'Нічний рейд');
        $this->withToken($this->token($host))->postJson('/api/v1/site/livecast/schedule', [
            'title' => 'Минуле', 'starts_at' => now()->subHour()->toIso8601String(),
        ])->assertUnprocessable();

        $this->assertSame(1, app(LiveCastExtras::class)->announceDue());
        $this->assertSame(0, app(LiveCastExtras::class)->announceDue());
        $this->assertTrue(Post::query()->where('author_id', $host->id)->where('body', 'like', '%Нічний рейд%')->exists());
        Notification::assertSentTo($friend, LivecastNotice::class, fn (LivecastNotice $n) => $n->kind === 'livecast_soon');

        // Почав ефір — розклад прив’язується і зникає з «найближчих».
        $this->startStream($host);
        $this->assertNotNull(LivecastSchedule::query()->value('livecast_id'));
    }

    public function test_summary_after_stream_and_publish_to_feed(): void
    {
        $host = User::factory()->create();
        $stream = $this->startStream($host);
        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/messages", ['body' => 'Привіт усім'])->assertSuccessful();
        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/summary/publish")->assertUnprocessable();
        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/end")->assertSuccessful();

        $this->withToken($this->token($host))->getJson("/api/v1/site/livecast/{$stream->id}/summary")
            ->assertOk()->assertJsonPath('summary.chat', 1)->assertJsonPath('summary.chatters', 1);
        $this->withToken($this->token(User::factory()->create()))->getJson("/api/v1/site/livecast/{$stream->id}/summary")->assertForbidden();
        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/summary/publish")->assertCreated();
        $this->assertTrue(Post::query()->where('author_id', $host->id)->where('body', 'like', '%Підсумок ефіру%')->exists());
    }

    public function test_streamer_mode_turns_on_automatically_while_on_air(): void
    {
        $host = User::factory()->create();
        $this->assertFalse(StreamerMode::active($host));
        $stream = $this->startStream($host);
        $this->assertTrue(StreamerMode::active($host->fresh() ?? $host));

        $this->withToken($this->token($host))->patchJson('/api/v1/site/settings/streamer-mode', ['streamer_mode_auto' => false])->assertSuccessful();
        StreamerMode::forget($host);
        $this->assertFalse(StreamerMode::active($host->fresh() ?? $host));
        $this->withToken($this->token($host))->postJson("/api/v1/site/livecast/{$stream->id}/end")->assertSuccessful();
    }
}
