<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\User;
use App\Models\WebPushSubscription;
use App\Services\Messenger;
use App\Services\MessengerPresenter;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

/** Свій звук для чату: вибір, push, «без звуку», повернення типового. */
class ChatSoundTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_chat_gets_its_own_sound_everywhere(): void
    {
        Bus::fake([SendPushNotification::class]);
        [$me, $friend, $stranger] = User::factory()->count(3)->create();
        $chat = app(Messenger::class)->direct($me, $friend);
        WebPushSubscription::query()->create(['user_id' => $me->id, 'endpoint' => 'https://push.example.com/1', 'endpoint_hash' => hash('sha256', '1'), 'p256dh' => 'k', 'auth' => 'a']);
        $say = function (array $extra = []) use ($friend, $chat): array {
            $this->travel(1)->minutes();
            $this->actingAs($friend)->postJson("/messages/{$chat->id}", ['body' => 'Привіт', ...$extra])->assertSuccessful();

            return Bus::dispatched(SendPushNotification::class)->last()->data;
        };

        $this->assertArrayNotHasKey('chat_sound', $say());
        $this->actingAs($me)->putJson("/messages/{$chat->id}/sound", ['sound' => 'pixel'])->assertOk()->assertJsonPath('sound', 'pixel');
        $this->assertSame('pixel', $say()['chat_sound']);
        $this->assertArrayNotHasKey('quiet', $say());
        // «Надіслати без звуку» лишається тихим і тут.
        $this->assertSame('1', $say(['quiet' => true])['quiet']);

        $this->putSound($me, $chat->id, 'off');
        $data = $say();
        $this->assertSame('1', $data['quiet']);
        $this->assertArrayNotHasKey('chat_sound', $data);

        $this->putSound($me, $chat->id, 'default');
        $this->assertNull(app(MessengerPresenter::class)->summary($chat->fresh(), $me->fresh(), $friend)['sound']);

        $this->actingAs($me)->putJson("/messages/{$chat->id}/sound", ['sound' => 'siren'])->assertUnprocessable();
        $this->actingAs($stranger)->putJson("/messages/{$chat->id}/sound", ['sound' => 'soft'])->assertNotFound();
        app(Plugins::class)->set('chat_sounds', false);
        $this->actingAs($me)->putJson("/messages/{$chat->id}/sound", ['sound' => 'soft'])->assertNotFound();
    }

    private function putSound(User $user, int $chat, string $sound): void
    {
        $this->actingAs($user->fresh())->putJson("/messages/{$chat}/sound", ['sound' => $sound])->assertOk();
    }
}
