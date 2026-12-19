<?php

namespace Tests\Feature;

use App\Jobs\SendPushNotification;
use App\Models\Post;
use App\Models\PushDevice;
use App\Models\User;
use App\Notifications\Mention;
use App\Services\Auth\ApiTokens;
use App\Services\Notify\NotifyActions;
use App\Services\Notify\NotifySounds;
use App\Services\Push\FcmClient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class NotifySoundsActionsTest extends TestCase
{
    use RefreshDatabase;

    public function test_sounds_per_category_and_own_file(): void
    {
        Storage::fake('public');
        $user = User::factory()->create();
        $this->actingAs($user)->getJson('/settings/notify-sounds')->assertOk()->assertJsonPath('sounds.game', 'default')->assertJsonPath('file', null);
        // Свій звук — лише після завантаження файлу.
        $this->actingAs($user)->patchJson('/settings/notify-sounds', ['family' => 'custom'])->assertStatus(422);
        $this->actingAs($user)->patchJson('/settings/notify-sounds', ['game' => 'arcade', 'call' => 'loud'])->assertStatus(422);
        $this->actingAs($user)->patchJson('/settings/notify-sounds', ['game' => 'arcade'])->assertOk()->assertJsonPath('sounds.game', 'arcade');

        $file = UploadedFile::fake()->create('ding.mp3', 40, 'audio/mpeg');
        $this->actingAs($user)->post('/settings/notify-sound-file', ['file' => $file], ['Accept' => 'application/json'])->assertOk();
        $this->assertNotNull(NotifySounds::file($user->refresh()));
        $this->actingAs($user)->patchJson('/settings/notify-sounds', ['family' => 'custom'])->assertOk()->assertJsonPath('sounds.family', 'custom');
        $this->actingAs($user)->get('/feed')->assertInertia(fn ($page) => $page->where('auth.user.notify_sounds.family', 'custom'));

        // Видалили файл — категорія повертається до загального звуку.
        $this->actingAs($user)->deleteJson('/settings/notify-sound-file')->assertOk()->assertJsonPath('sounds.family', 'default')->assertJsonPath('file', null);
        $this->assertSame(['game' => 'game', 'family' => 'family', 'call' => 'call'], [
            'game' => NotifySounds::category('friend_playing'), 'family' => NotifySounds::category('family_shift'), 'call' => NotifySounds::category('missed_call'),
        ]);

        // Те саме — з застосунку через міст.
        $token = app(ApiTokens::class)->issue($user, 'android');
        $this->withToken($token)->patchJson('/api/v1/site/settings/notify-sounds', ['call' => 'drop'])->assertOk()->assertJsonPath('sounds.call', 'drop');
        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.prefs.notify_sounds.call', 'drop');
    }

    public function test_reply_from_notification_and_push_carries_actions(): void
    {
        Bus::fake([SendPushNotification::class]);
        $this->mock(FcmClient::class)->shouldReceive('configured')->andReturn(true);
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $post = Post::factory()->create(['author_id' => $friend->id]);
        PushDevice::query()->create(['user_id' => $me->id, 'token' => str_repeat('a', 40), 'platform' => 'android', 'local_render' => true, 'action_render' => true]);
        $me->notify(new Mention($friend, "/posts/{$post->id}", 'Глянь'));

        // Центр сповіщень: кнопка «Відповісти» з шляхом коментаря.
        $item = $this->actingAs($me)->getJson('/notifications')->assertOk()->json('notifications.0');
        $this->assertSame('reply', $item['actions'][0]['key']);
        $this->actingAs($me)->postJson($item['actions'][0]['path'], ['body' => 'Бачив, топ!'])->assertCreated();
        $this->assertSame(1, (int) $post->fresh()?->comments_count);

        // У push — дії data-повідомленням для нового застосунку.
        Bus::assertDispatched(SendPushNotification::class, fn (SendPushNotification $job) => $job->dataOnly && str_contains($job->data['actions'] ?? '', '/comments'));
        $this->assertSame([], NotifyActions::for(['kind' => 'post_like', 'post_id' => $post->id]));
        $this->assertSame('going', NotifyActions::for(['kind' => 'game_night_invite', 'url' => '/game-nights/5'])[0]['key']);
    }

    public function test_old_app_gets_plain_push_on_general_channel(): void
    {
        $fcm = $this->mock(FcmClient::class);
        $fcm->shouldReceive('configured')->andReturn(true);
        $user = User::factory()->create();
        PushDevice::query()->create(['user_id' => $user->id, 'token' => str_repeat('b', 40), 'platform' => 'android', 'local_render' => true, 'action_render' => false]);
        $fcm->shouldReceive('send')->once()->withArgs(fn ($token, $t, $b, $data, $channel, $tag, $local) => $channel === 'activity' && $local === false)->andReturn(FcmClient::SENT);
        (new SendPushNotification($user->id, 'Т', 'Б', ['kind' => 'family_shift_swap', 'actions' => '[]'], 'notify_family', null, true, true))->handle($fcm);
    }
}
