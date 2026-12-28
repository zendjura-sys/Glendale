<?php

namespace Tests\Feature;

use App\Models\Call;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Messenger;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

/** «Ви в дзвінку на телефоні — перейти сюди»: розмова переходить, а не обривається. */
class CallHandoffTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'test-livekit-secret-0123456789';

    private User $alice;

    private User $bob;

    private Call $talk;

    private bool $micMuted = false;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        Http::preventStrayRequests();
        Http::fake(['voice.gamecon.test/twirp/*' => fn () => Http::response(['participants' => [['identity' => 'u'.$this->alice->id, 'tracks' => [['source' => 'MICROPHONE', 'muted' => $this->micMuted]]]]])]);
        app(SiteSettings::class)->put(['livekit_url' => 'wss://voice.gamecon.test', 'livekit_api_key' => 'APIgamecon']);
        app(SiteSettings::class)->putSecret('livekit_api_secret', self::SECRET);
        [$this->alice, $this->bob] = User::factory()->count(2)->create()->all();
    }

    /**
     * Аліса й Боб розмовляють; Аліса — із застосунку.
     *
     * @return array{link: string, headers: array<string, string>}
     */
    private function talking(): array
    {
        $chat = app(Messenger::class)->direct($this->alice, $this->bob);
        $headers = ['Authorization' => 'Bearer '.app(ApiTokens::class)->issue($this->alice, 'android')];
        $phone = $this->postJson("/api/v1/messages/{$chat->id}/call", [], $headers)->assertOk()->json();
        $this->talk = Call::query()->findOrFail($phone['call']['id']);
        $this->hook('participant_joined', $this->alice, $phone['link']);
        $web = $this->actingAs($this->bob)->postJson("/calls/{$this->talk->id}/join")->assertOk()->json('link');
        $this->hook('participant_joined', $this->bob, $web);

        return ['link' => $phone['link'], 'headers' => $headers];
    }

    /** @param  array<string, mixed>  $extra */
    private function hook(string $event, User $user, ?string $link, array $extra = []): void
    {
        $body = (string) json_encode(['event' => $event, 'room' => ['name' => 'call-'.$this->talk->id], 'participant' => ['identity' => 'u'.$user->id, 'metadata' => json_encode(['link' => $link]), ...$extra]]);
        $b64 = fn (string $v) => rtrim(strtr(base64_encode($v), '+/', '-_'), '=');
        $head = $b64((string) json_encode(['alg' => 'HS256', 'typ' => 'JWT'])).'.'.$b64((string) json_encode(['iss' => 'APIgamecon', 'exp' => time() + 60, 'sha256' => base64_encode(hash('sha256', $body, true))]));
        $this->call('POST', '/api/livekit/webhook', [], [], [], ['HTTP_AUTHORIZATION' => $head.'.'.$b64(hash_hmac('sha256', $head, self::SECRET, true)), 'CONTENT_TYPE' => 'application/webhook+json'], $body)->assertOk();
    }

    public function test_direct_call_moves_without_ending(): void
    {
        ['link' => $old] = $this->talking();
        $this->actingAs($this->alice)->getJson('/calls/current')
            ->assertJsonPath('current.id', $this->talk->id)->assertJsonPath('current.device', 'app')->assertJsonPath('current.title', $this->bob->name);

        $this->micMuted = true;
        $new = $this->actingAs($this->alice)->postJson("/calls/{$this->talk->id}/join", ['move' => true])->assertOk()->assertJsonPath('mic', false)->json('link');
        // LiveKit спершу закриває старе підключення, потім повідомляє про нове.
        $this->hook('participant_left', $this->alice, $old);
        $this->assertSame(Call::STATUS_ACTIVE, $this->talk->fresh()->status);
        $this->hook('participant_joined', $this->alice, $new);
        $this->actingAs($this->alice)->getJson('/calls/current')->assertJsonPath('current.device', 'computer');

        // Старий пристрій ані повернеться сам, ані покладе слухавку за новий.
        $this->travel(1)->minutes();
        $this->postJson("/calls/{$this->talk->id}/join", ['link' => $old])->assertStatus(409);
        $this->postJson("/calls/{$this->talk->id}/leave", ['link' => $old])->assertOk();
        $this->hook('participant_left', $this->alice, $old);
        $this->assertSame(Call::STATUS_ACTIVE, $this->talk->fresh()->status);

        $this->postJson("/calls/{$this->talk->id}/leave", ['link' => $new])->assertOk();
        $this->assertSame(Call::STATUS_ENDED, $this->talk->fresh()->status);
        $this->getJson('/calls/current')->assertJsonPath('current', null);
    }

    public function test_failed_move_leaves_the_call_on_the_phone(): void
    {
        ['link' => $old, 'headers' => $headers] = $this->talking();
        $this->actingAs($this->alice)->postJson("/calls/{$this->talk->id}/join", ['move' => true])->assertOk();
        $this->getJson('/calls/current')->assertJsonPath('current.device', 'app');
        $this->travel(1)->minutes();
        // Телефон після обриву повертається, а справжній вихід завершує розмову.
        $back = $this->postJson("/api/v1/calls/{$this->talk->id}/join", ['link' => $old], $headers)->assertOk()->json('link');
        $this->hook('participant_joined', $this->alice, $back);
        $this->travel(1)->minutes();
        $this->hook('participant_left', $this->alice, $back);
        $this->assertSame(Call::STATUS_ENDED, $this->talk->fresh()->status);
    }

    public function test_only_own_call_is_offered(): void
    {
        $this->talking();
        $stranger = User::factory()->create();
        $this->actingAs($stranger)->getJson('/calls/current')->assertJsonPath('current', null);
        $this->postJson("/calls/{$this->talk->id}/join", ['move' => true])->assertNotFound();
        // ПК-програма ходить із токеном, але це комп’ютер.
        $token = app(ApiTokens::class)->issue($this->bob, 'pc');
        $link = $this->postJson("/api/v1/calls/{$this->talk->id}/join", ['move' => true], ['Authorization' => 'Bearer '.$token, 'User-Agent' => 'Mozilla/5.0 GameCon Electron/33.0'])->assertOk()->json('link');
        $this->hook('participant_joined', $this->bob, $link);
        $this->assertSame('computer', $this->talk->participants()->where('user_id', $this->bob->id)->value('device'));
    }
}
