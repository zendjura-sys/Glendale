<?php

namespace Tests\Feature;

use App\Jobs\BuildChatExport;
use App\Models\ChatExport;
use App\Models\Conversation;
use App\Models\Friendship;
use App\Models\Message;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\Chat\ChatExporter;
use App\Services\Messenger;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** «Зберегти листування»: що потрапляє у файл, а що ні, хто й коли може його взяти. */
class ChatExportTest extends TestCase
{
    use RefreshDatabase;

    private User $me;

    private User $friend;

    private Conversation $chat;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
        Notification::fake();
        $this->me = User::factory()->create(['timezone' => 'Europe/Kyiv']);
        $this->friend = User::factory()->create(['first_name' => 'Марк <b>', 'last_name' => 'Шевченко']);
        Friendship::query()->create(['requester_id' => $this->me->id, 'addressee_id' => $this->friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $this->chat = app(Messenger::class)->createGroup($this->me, 'Рейд', [$this->friend->id]);
    }

    /** @param array<string, mixed> $extra */
    private function say(string $body, array $extra = []): Message
    {
        return Message::query()->forceCreate(['conversation_id' => $this->chat->id, 'user_id' => $this->friend->id, 'type' => 'text', 'body' => $body, ...$extra]);
    }

    /** @param array<string, mixed> $data */
    private function save(array $data = []): string
    {
        $this->actingAs($this->me)->postJson("/messages/{$this->chat->id}/exports", ['from' => now()->subDays(3)->toDateString(), 'to' => now()->addDay()->toDateString(), 'photos' => false, ...$data])->assertOk();
        $export = ChatExport::query()->latest('id')->firstOrFail();
        $this->assertSame('ready', $export->status);

        return (string) Storage::disk('local')->get((string) $export->path);
    }

    public function test_file_holds_what_the_person_sees_and_nothing_else(): void
    {
        $root = $this->say('Збір о восьмій <script>alert(1)</script> https://gamecon.online/a?b=1&c=2');
        $this->say('Згода', ['reply_to_id' => $root->id]);
        $this->say('Зникне', ['expires_at' => now()->addHour()]);
        $this->say('Заплановане', ['publish_at' => now()->addHour()]);
        $this->say('Старе', ['created_at' => now()->subDays(10)]);
        $this->say('Видалене')->delete();
        $this->say('Лише одному', ['user_id' => null, 'meta' => ['bot' => ['name' => 'Суддя'], 'ephemeral' => true]]);
        $this->say('Турнір о дев’ятій', ['user_id' => null, 'meta' => ['bot' => ['name' => 'Суддя']]]);
        $html = $this->save();

        $this->assertStringContainsString('Збір о восьмій &lt;script&gt;alert(1)&lt;/script&gt;', $html);
        $this->assertStringContainsString('href="https://gamecon.online/a?b=1&amp;c=2"', $html);
        $this->assertStringContainsString('Марк &lt;b&gt; Шевченко', $html);
        $this->assertStringContainsString('Згода', $html);
        $this->assertStringContainsString('<b>Суддя</b>', $html);
        foreach (['<script', 'Зникне', 'Заплановане', 'Старе', 'Видалене', 'Лише одному'] as $hidden) {
            $this->assertStringNotContainsString($hidden, $html);
        }
        Notification::assertSentTo($this->me, AccountNotice::class);
        $this->assertDatabaseMissing('messages', ['conversation_id' => $this->chat->id, 'type' => 'system', 'body' => 'Листування збережено']);
    }

    public function test_reply_does_not_bring_back_a_deleted_message(): void
    {
        $secret = $this->say('Таємниця');
        $this->say('Відповідь', ['reply_to_id' => $secret->id]);
        $secret->delete();
        $html = $this->save();
        $this->assertStringContainsString('Відповідь', $html);
        $this->assertStringNotContainsString('Таємниця', $html);
    }

    public function test_photos_are_inside_only_when_asked_and_view_once_never(): void
    {
        $messenger = app(Messenger::class);
        $messenger->send($this->chat, $this->friend, 'Наше фото', [UploadedFile::fake()->image('a.jpg', 900, 600)]);
        $messenger->send($this->chat, $this->friend, 'Лише раз', [UploadedFile::fake()->image('b.jpg', 900, 600)], viewOnce: true);
        $this->assertStringNotContainsString('data:image', $this->save());
        $html = $this->save(['photos' => true]);
        $this->assertSame(1, substr_count($html, 'src="data:image/webp;base64,'));
        $this->assertStringNotContainsString('Лише раз', $html);
    }

    public function test_three_a_day_and_only_own_file(): void
    {
        $this->say('Привіт');
        $this->save();
        $export = ChatExport::query()->firstOrFail();
        $this->get("/messages/exports/{$export->id}")->assertOk()->assertDownload($export->fileName());
        $this->actingAs($this->friend)->get("/messages/exports/{$export->id}")->assertNotFound();
        $this->save();
        $this->save();
        $this->actingAs($this->me)->postJson("/messages/{$this->chat->id}/exports", ['from' => now()->toDateString(), 'to' => now()->toDateString(), 'photos' => false])->assertStatus(429);

        $this->travel(25)->hours();
        $this->get("/messages/exports/{$export->id}")->assertNotFound();
        app(ChatExporter::class)->prune();
        Storage::disk('local')->assertMissing((string) $export->path);
        $this->getJson("/messages/{$this->chat->id}/exports")->assertOk()->assertJsonPath('left', 3)->assertJsonPath('exports', []);
    }

    public function test_person_who_left_gets_nothing(): void
    {
        $this->say('Привіт');
        $this->save();
        $export = ChatExport::query()->firstOrFail();
        Queue::fake();
        $this->postJson("/messages/{$this->chat->id}/exports", ['from' => now()->toDateString(), 'to' => now()->toDateString(), 'photos' => false])->assertOk();
        DB::table('conversation_participants')->where('conversation_id', $this->chat->id)->where('user_id', $this->me->id)->delete();
        $this->app->forgetScopedInstances();
        $late = ChatExport::query()->latest('id')->firstOrFail();
        (new BuildChatExport($late->id))->handle(app(ChatExporter::class));
        $this->assertSame('failed', $late->refresh()->status);
        $this->get("/messages/exports/{$export->id}")->assertNotFound();
        $this->getJson("/messages/{$this->chat->id}/exports")->assertNotFound();
        $this->postJson("/messages/{$this->chat->id}/exports", [])->assertNotFound();
    }

    public function test_big_chat_is_read_in_parts(): void
    {
        $now = now()->toDateTimeString();
        foreach (array_chunk(range(1, 3000), 500) as $part) {
            DB::table('messages')->insert(array_map(fn (int $i) => ['conversation_id' => $this->chat->id, 'user_id' => $this->friend->id, 'type' => 'text', 'body' => 'рядок '.$i, 'created_at' => $now, 'updated_at' => $now], $part));
        }
        DB::enableQueryLog();
        $html = $this->save();
        $this->assertLessThan(120, count(DB::getQueryLog()));
        $this->assertSame(3000, substr_count($html, 'рядок '));
    }

    public function test_plugin_off(): void
    {
        app(Plugins::class)->set('chat_save', false);
        $this->actingAs($this->me)->getJson("/messages/{$this->chat->id}/exports")->assertNotFound();
    }
}
