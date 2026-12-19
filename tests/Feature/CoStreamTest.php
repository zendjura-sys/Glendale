<?php

namespace Tests\Feature;

use App\Models\Livecast;
use App\Models\LivecastCohost;
use App\Models\LivecastMessage;
use App\Models\User;
use App\Notifications\LivecastNotice;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\Partners\Packs;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Група 8C: спільний ефір 2–4 стримерів (запрошення, трансляція, розкладка) і рестрім з ПК-студії. */
class CoStreamTest extends TestCase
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

    private function friends(User $a, User $b): void
    {
        app(FriendshipService::class)->request($a, $b);
        app(FriendshipService::class)->accept($b, $a);
    }

    private function startStream(User $host): Livecast
    {
        $id = $this->withToken($this->token($host))->postJson('/api/v1/site/livecast', ['title' => 'Спільний вечір'])->assertCreated()->json('broadcast.id');

        return Livecast::query()->findOrFail($id);
    }

    /** Роль і права з токена LiveKit (JWT). @return array<string, mixed> */
    private function grants(string $jwt): array
    {
        $payload = json_decode((string) base64_decode(strtr(explode('.', $jwt)[1], '-_', '+/')), true);

        return is_array($payload) ? $payload : [];
    }

    public function test_host_invites_friend_who_joins_and_publishes_into_same_stream(): void
    {
        Notification::fake();
        $host = User::factory()->create();
        $friend = User::factory()->create();
        $stranger = User::factory()->create();
        $this->friends($host, $friend);
        $stream = $this->startStream($host);
        $hostToken = $this->token($host);
        $friendToken = $this->token($friend);

        // Друзі — кандидати; чужого покликати не можна.
        $this->withToken($hostToken)->getJson("/api/v1/site/livecast/{$stream->id}/costream/friends")->assertOk()->assertJsonPath('friends.0.id', $friend->id);
        $this->withToken($hostToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/invite/{$stranger->id}")->assertUnprocessable();
        $this->withToken($friendToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/invite/{$stranger->id}")->assertForbidden();

        $this->withToken($hostToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/invite/{$friend->id}")->assertOk()
            ->assertJsonPath('costream.members.1.status', LivecastCohost::INVITED);
        Notification::assertSentTo($friend, LivecastNotice::class, fn (LivecastNotice $n) => $n->kind === 'livecast_costream');
        $this->withToken($friendToken)->getJson('/api/v1/site/livecast/costream/invites')->assertOk()->assertJsonPath('invites.0.id', $stream->id);

        // До прийняття — звичайний глядач.
        $this->assertSame('viewer', json_decode($this->grants($this->withToken($friendToken)->postJson("/api/v1/site/livecast/{$stream->id}/join")->json('token'))['metadata'], true)['role']);

        $this->withToken($friendToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/accept")->assertOk()
            ->assertJsonPath('me.can_publish', true)->assertJsonPath('me.is_cohost', true)->assertJsonPath('costream.live', 2);
        $grants = $this->grants($this->withToken($friendToken)->postJson("/api/v1/site/livecast/{$stream->id}/join")->assertOk()->json('token'));
        $this->assertSame('cohost', json_decode($grants['metadata'], true)['role']);
        $this->assertContains('screen_share', $grants['video']['canPublishSources']);
        $this->assertTrue(LivecastMessage::query()->where('livecast_id', $stream->id)->where('body', 'like', '%спільного ефіру%')->exists());

        // Картка ефіру в списку показує співведучих.
        $this->withToken($this->token($stranger))->getJson('/api/v1/site/livecast')->assertOk()->assertSee('"cohosts":[{', false);

        // Ведучий ставить друга у фокус, потім прибирає з ефіру.
        $this->withToken($friendToken)->patchJson("/api/v1/site/livecast/{$stream->id}/costream/layout", ['layout' => 'focus', 'focus' => $friend->id])->assertForbidden();
        $this->withToken($hostToken)->patchJson("/api/v1/site/livecast/{$stream->id}/costream/layout", ['layout' => 'focus', 'focus' => $friend->id])->assertOk()
            ->assertJsonPath('costream.layout', 'focus')->assertJsonPath('costream.focus', $friend->id);
        $this->withToken($hostToken)->patchJson("/api/v1/site/livecast/{$stream->id}/costream/layout", ['layout' => 'focus', 'focus' => $stranger->id])->assertUnprocessable();
        $this->withToken($hostToken)->deleteJson("/api/v1/site/livecast/{$stream->id}/costream/{$friend->id}")->assertOk()->assertJsonPath('costream.live', 1);
        $this->assertNull($stream->fresh()?->co_focus);
        $this->withToken($friendToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/accept")->assertForbidden();
    }

    public function test_costream_holds_at_most_four_streamers_and_ends_with_host(): void
    {
        $host = User::factory()->create();
        // Без «Студія+» — до 2 стримерів; з нею — до 4.
        app(Packs::class)->extendStudio($host, 30);
        $stream = $this->startStream($host);
        $hostToken = $this->token($host);
        $friends = User::factory()->count(4)->create();
        foreach ($friends as $f) {
            $this->friends($host, $f);
        }
        foreach ($friends->take(3) as $f) {
            $this->withToken($hostToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/invite/{$f->id}")->assertOk();
            $this->withToken($this->token($f))->postJson("/api/v1/site/livecast/{$stream->id}/costream/accept")->assertOk();
        }
        $this->withToken($hostToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/invite/{$friends[3]->id}")->assertUnprocessable();
        // Співведучий іде сам — місце звільняється.
        $this->withToken($this->token($friends[0]))->deleteJson("/api/v1/site/livecast/{$stream->id}/costream")->assertOk();
        $this->withToken($hostToken)->postJson("/api/v1/site/livecast/{$stream->id}/costream/invite/{$friends[3]->id}")->assertOk();

        $this->withToken($hostToken)->postJson("/api/v1/site/livecast/{$stream->id}/end")->assertOk();
        $this->assertSame(0, LivecastCohost::query()->where('livecast_id', $stream->id)->where('status', '!=', LivecastCohost::LEFT)->count());
        $this->withToken($this->token($friends[1]))->getJson('/api/v1/site/livecast/costream/invites')->assertOk()->assertJsonCount(0, 'invites');
    }

    public function test_studio_reports_restream_platforms_to_viewers(): void
    {
        $host = User::factory()->create();
        $viewer = User::factory()->create();
        $stream = $this->startStream($host);

        $this->withToken($this->token($viewer))->putJson("/api/v1/site/livecast/{$stream->id}/restream", ['platforms' => ['twitch']])->assertForbidden();
        // Без «Студія+» рестрім — на одну платформу.
        $this->withToken($this->token($host))->putJson("/api/v1/site/livecast/{$stream->id}/restream", ['platforms' => ['twitch', 'youtube']])->assertUnprocessable();
        app(Packs::class)->extendStudio($host, 30);
        $this->withToken($this->token($host))->putJson("/api/v1/site/livecast/{$stream->id}/restream", ['platforms' => ['rtmp-secret-key']])->assertUnprocessable();
        $this->withToken($this->token($host))->putJson("/api/v1/site/livecast/{$stream->id}/restream", ['platforms' => ['twitch', 'youtube', 'twitch']])->assertOk()
            ->assertJsonPath('broadcast.restream.0.name', 'Twitch')->assertJsonCount(2, 'broadcast.restream')->assertJsonPath('features.restream', true);
        $this->withToken($this->token($viewer))->getJson("/api/v1/site/livecast/{$stream->id}/state")->assertOk()->assertJsonPath('broadcast.restream.1.key', 'youtube');
        $this->withToken($this->token($host))->putJson("/api/v1/site/livecast/{$stream->id}/restream", ['platforms' => []])->assertOk()->assertJsonCount(0, 'broadcast.restream');
    }
}
