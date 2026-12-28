<?php

namespace Tests\Feature;

use App\Jobs\CheckImage;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Models\MessageReminder;
use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Нагадування про повідомлення, матеріали чату, старе повідомлення, улюблена реакція, картинки в коментарях, свої стікери. */
class ChatComfortTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{0: Conversation, 1: User, 2: User} */
    private function chat(): array
    {
        $a = User::factory()->create(['timezone' => 'Europe/Kyiv']);
        $b = User::factory()->create(['timezone' => 'Europe/Kyiv']);

        return [app(Messenger::class)->direct($a, $b), $a, $b];
    }

    private function bridge(User $user, string $method, string $path, array $data = [])
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken(app(ApiTokens::class)->issue($user))->json($method, '/api/v1/site'.$path, $data);
    }

    public function test_reminder_opens_exact_message_and_stays_private(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-25 12:00', 'Europe/Kyiv'));
        [$chat, $me, $friend] = $this->chat();
        $message = app(Messenger::class)->send($chat, $friend, 'Скинь мені білд');
        $remind = fn (array $data) => $this->bridge($me, 'POST', "/messages/{$chat->id}/messages/{$message->id}/remind", $data);

        $remind(['preset' => 'evening'])->assertOk()->assertJsonPath('reminder.remind_at', Carbon::parse('2026-12-25 19:00', 'Europe/Kyiv')->utc()->toIso8601String());
        $remind(['preset' => 'hour'])->assertOk();
        $this->assertSame(1, MessageReminder::query()->count());
        $remind(['at' => now()->subHour()->toIso8601String()])->assertUnprocessable();
        $this->bridge($me, 'GET', '/messages/reminders')->assertOk()->assertJsonPath('items.0.preview', 'Скинь мені білд');
        $id = MessageReminder::query()->value('id');
        $this->bridge($friend, 'GET', '/messages/reminders')->assertOk()->assertJsonCount(0, 'items');
        $this->bridge($friend, 'DELETE', "/messages/reminders/{$id}")->assertNotFound();
        $this->bridge(User::factory()->create(), 'POST', "/messages/{$chat->id}/messages/{$message->id}/remind", ['preset' => 'hour'])->assertNotFound();

        $this->artisan('messages:tick');
        $this->assertSame(0, $me->notifications()->count());
        $this->travel(61)->minutes();
        $this->artisan('messages:tick');
        $this->artisan('messages:tick');
        $data = $me->notifications()->where('data->kind', 'message_reminder')->sole()->data;
        $this->assertSame("/messages/{$chat->id}?m={$message->id}", $data['url']);
        $this->assertStringContainsString('Скинь мені білд', $data['text']);
        $this->assertSame(0, MessageReminder::query()->count());
    }

    public function test_reminder_respects_quiet_hours_and_never_leaks_removed_text(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-25 22:30', 'Europe/Kyiv'));
        [$chat, $me, $friend] = $this->chat();
        $me->mergePref(['quiet_enabled' => true, 'quiet_from' => '23:00', 'quiet_to' => '08:00']);
        $message = app(Messenger::class)->send($chat, $friend, 'Таємний код 4242');
        $url = "/messages/{$chat->id}/messages/{$message->id}/remind";

        // 19:00 уже минула — отже, завтра.
        $this->bridge($me, 'POST', $url, ['preset' => 'evening'])->assertJsonPath('reminder.remind_at', Carbon::parse('2026-12-26 19:00', 'Europe/Kyiv')->utc()->toIso8601String());
        // «Через годину» — це 23:30, уже тиша: переносимо на 08:00. Свій точний час лишаємо.
        $this->bridge($me, 'POST', $url, ['preset' => 'hour'])->assertJsonPath('reminder.remind_at', Carbon::parse('2026-12-26 08:00', 'Europe/Kyiv')->utc()->toIso8601String());
        $exact = Carbon::parse('2026-12-25 23:45', 'Europe/Kyiv');
        $this->bridge($me, 'POST', $url, ['at' => $exact->toIso8601String()])->assertJsonPath('reminder.remind_at', $exact->utc()->toIso8601String());

        $message->delete();
        $this->bridge($me, 'GET', '/messages/reminders')->assertOk()->assertJsonPath('items.0.preview', null)->assertDontSee('4242');
        $this->travelTo($exact->addMinute());
        $this->artisan('messages:tick');
        $data = $me->notifications()->where('data->kind', 'message_reminder')->sole()->data;
        $this->assertStringNotContainsString('4242', json_encode($data));
    }

    public function test_materials_split_photos_and_videos_and_hide_view_once(): void
    {
        Storage::fake('public');
        Storage::fake('local');
        [$chat, $me, $friend] = $this->chat();
        $messenger = app(Messenger::class);
        $messenger->send($chat, $friend, null, [UploadedFile::fake()->image('a.jpg', 300, 200)]);
        $messenger->send($chat, $friend, null, documents: [UploadedFile::fake()->create('clip.mp4', 90, 'video/mp4'), UploadedFile::fake()->create('mod.zip', 90, 'application/zip')]);
        $this->actingAs($friend)->post("/messages/{$chat->id}", ['images' => [UploadedFile::fake()->image('secret.jpg', 300, 200)], 'view_once' => true], ['Accept' => 'application/json'])->assertSuccessful();
        $gone = $messenger->send($chat, $friend, null, [UploadedFile::fake()->image('gone.jpg', 300, 200)]);
        $gone->forceFill(['expires_at' => now()->subMinute()])->save();
        $deleted = $messenger->send($chat, $friend, null, [UploadedFile::fake()->image('deleted.jpg', 300, 200)]);
        $deleted->delete();
        $this->assertSame(6, MessageAttachment::query()->count());

        $this->actingAs($me);
        $this->getJson("/messages/{$chat->id}/shared?kind=photos")->assertOk()->assertJsonCount(1, 'items')
            ->assertJsonPath('counts', ['media' => 1, 'photos' => 1, 'videos' => 1, 'files' => 1, 'voice' => 0, 'links' => 0]);
        $this->getJson("/messages/{$chat->id}/shared?kind=media")->assertJsonCount(1, 'items');
        $this->getJson("/messages/{$chat->id}/shared?kind=videos")->assertJsonPath('items.0.name', 'clip.mp4')->assertJsonCount(1, 'items');
        $this->getJson("/messages/{$chat->id}/shared?kind=files")->assertJsonPath('items.0.name', 'mod.zip')->assertJsonCount(1, 'items');
    }

    public function test_old_message_opens_with_talk_around_it(): void
    {
        [$chat, $me, $friend] = $this->chat();
        $rows = [];
        for ($i = 1; $i <= 60; $i++) {
            $rows[] = ['conversation_id' => $chat->id, 'user_id' => $friend->id, 'type' => 'text', 'body' => "№$i", 'created_at' => now(), 'updated_at' => now()];
        }
        Message::query()->insert($rows);
        $target = Message::query()->where('body', '№30')->sole();

        $found = $this->bridge($me, 'GET', "/messages/{$chat->id}/around/{$target->id}")->assertOk()->json('messages');
        $this->assertSame(['№15', '№30', '№45'], [$found[0]['body'], $found[15]['body'], $found[30]['body']]);
        $target->delete();
        $this->bridge($me, 'GET', "/messages/{$chat->id}/around/{$target->id}")->assertNotFound();
        $this->bridge(User::factory()->create(), 'GET', "/messages/{$chat->id}/around/{$rows[0]['conversation_id']}")->assertNotFound();
    }

    public function test_quick_reaction_is_saved_for_site_and_app(): void
    {
        $me = User::factory()->create();
        $this->bridge($me, 'PUT', '/settings/reaction', ['emoji' => '🔥'])->assertOk();
        $this->bridge($me, 'PUT', '/settings/reaction', ['emoji' => '💩'])->assertUnprocessable();
        $this->assertSame('🔥', $me->fresh()->pref('quick_reaction'));
        $this->withToken(app(ApiTokens::class)->issue($me))->getJson('/api/v1/me')->assertOk()->assertJsonFragment(['quick_reaction' => '🔥']);
    }

    public function test_comment_takes_one_picture_and_gif_stays_animated(): void
    {
        Storage::fake('public');
        $me = User::factory()->create();
        $post = Post::factory()->create();
        $gif = UploadedFile::fake()->createWithContent('cat.gif', (string) base64_decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', true));
        $send = fn (array $data) => $this->actingAs($me)->post("/posts/{$post->id}/comments", $data, ['Accept' => 'application/json']);

        $url = $send(['image' => $gif])->assertCreated()->json('comment.image.url');
        $this->assertStringEndsWith('.gif', $url);
        $send(['image' => UploadedFile::fake()->create('virus.exe', 10, 'application/octet-stream')])->assertUnprocessable();
        $send([])->assertUnprocessable();
        $this->assertSame('comment_image', (new CheckImage('comment_image', 1))->kind);
    }

    public function test_personal_stickers_are_only_for_their_owner(): void
    {
        Storage::fake('public');
        [$chat, $me, $friend] = $this->chat();
        $upload = fn (User $by) => $this->actingAs($by)->post("/stickers/group/user/{$me->id}", ['stickers' => [UploadedFile::fake()->image('me.png', 512, 512)]], ['Accept' => 'application/json']);
        $upload($friend)->assertForbidden();
        $upload($me)->assertOk();

        $pack = collect($this->actingAs($me)->getJson('/messages/stickers')->json('packs'))->firstWhere('name', 'Мої стікери');
        $this->assertNotNull($pack);
        $sticker = $pack['stickers'][0]['id'];
        $this->actingAs($me)->postJson("/messages/{$chat->id}", ['sticker_id' => $sticker])->assertSuccessful()->assertJsonPath('message.sticker.group', null);
        $this->assertNull(collect($this->actingAs($friend)->getJson('/messages/stickers')->json('packs'))->firstWhere('name', 'Мої стікери'));
        $this->actingAs($friend)->postJson("/messages/{$chat->id}", ['sticker_id' => $sticker])->assertStatus(422);
    }
}
