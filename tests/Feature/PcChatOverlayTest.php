<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Friendship;
use App\Models\Message;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Pc\GameFocus;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class PcChatOverlayTest extends TestCase
{
    use RefreshDatabase;

    private User $me;

    private User $friend;

    private Conversation $chat;

    protected function setUp(): void
    {
        parent::setUp();
        $this->me = User::factory()->create();
        $this->friend = User::factory()->create(['first_name' => 'Марко', 'last_name' => '']);
        Friendship::query()->create(['requester_id' => $this->me->id, 'addressee_id' => $this->friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        $this->chat = Conversation::query()->create(['type' => Conversation::TYPE_DIRECT]);
        $this->chat->participants()->createMany([['user_id' => $this->me->id], ['user_id' => $this->friend->id]]);
        $this->withToken(app(ApiTokens::class)->issue($this->me, 'pc'));
    }

    /** @param  array<string, mixed>  $extra */
    private function say(string $body, array $extra = []): Message
    {
        $message = new Message(['conversation_id' => $this->chat->id, 'user_id' => $this->friend->id, 'type' => 'text', 'body' => $body]);
        $message->forceFill($extra)->save();

        return $message;
    }

    /** @param  array<string, mixed>  $query */
    private function poll(array $query = []): TestResponse
    {
        return $this->getJson('/api/v1/site/pc/chat-overlay?'.http_build_query(['kinds' => ['direct'], ...$query]));
    }

    public function test_only_new_messages_of_chosen_unmuted_chats_are_returned(): void
    {
        $old = $this->say('Давнє');
        // Перший запит лише ставить точку відліку.
        $this->poll()->assertOk()->assertJsonPath('cursor', $old->id)->assertJsonCount(0, 'messages');

        $new = $this->say('Йдемо на контракт?');
        $mine = $this->say('Моє', ['user_id' => $this->me->id]);
        $this->poll(['after' => $old->id])->assertOk()->assertJsonPath('cursor', $mine->id)->assertJsonCount(1, 'messages')
            ->assertJsonPath('messages.0.id', $new->id)->assertJsonPath('messages.0.author', 'Марко')->assertJsonPath('messages.0.text', 'Йдемо на контракт?');
        // Особисті не вибрано.
        $this->poll(['after' => $old->id, 'kinds' => ['family', 'clan']])->assertOk()->assertJsonCount(0, 'messages');
        // Приглушений чат мовчить.
        $this->chat->participants()->where('user_id', $this->me->id)->update(['is_muted' => true]);
        $this->poll(['after' => $old->id])->assertOk()->assertJsonCount(0, 'messages');
        $this->poll(['kinds' => ['усі']])->assertUnprocessable();
    }

    public function test_disappearing_text_never_leaves_server_and_blocked_people_are_silent(): void
    {
        $start = $this->say('Старт')->id;
        $this->say('Секрет', ['expires_at' => now()->addDay()]);
        $this->say('Уже зникло', ['expires_at' => now()->subMinute()]);
        $this->say('Ще не надіслано', ['publish_at' => now()->addHour()]);
        $this->poll(['after' => $start])->assertOk()->assertJsonCount(1, 'messages')
            ->assertJsonPath('messages.0.text', null)->assertJsonPath('messages.0.hidden', 'disappearing')->assertDontSee('Секрет');

        DB::table('user_blocks')->insert(['user_id' => $this->friend->id, 'blocked_id' => $this->me->id, 'created_at' => now(), 'updated_at' => now()]);
        $this->poll(['after' => $start])->assertOk()->assertJsonCount(0, 'messages');
    }

    public function test_dnd_and_game_focus_are_quiet_and_plugin_switches_everything_off(): void
    {
        $start = $this->say('Старт')->id;
        $new = $this->say('Гей');
        app(GameFocus::class)->set($this->me, true, 'GTA V');
        $this->poll(['after' => $start])->assertOk()->assertJsonPath('quiet', 'focus')->assertJsonPath('cursor', $new->id)->assertJsonCount(0, 'messages');
        // Людина дозволила чати під час автоматичного «Не турбувати» в грі.
        $this->poll(['after' => $start, 'during_focus' => 1])->assertOk()->assertJsonCount(1, 'messages');

        // Режим стримера: тиша або лише «нове повідомлення» без імені й тексту.
        $this->me->refresh()->mergePref(['streamer_mode' => true]);
        $this->poll(['after' => $start, 'during_focus' => 1])->assertOk()->assertJsonPath('quiet', 'streamer')->assertJsonCount(0, 'messages');
        $this->poll(['after' => $start, 'during_focus' => 1, 'during_stream' => 1])->assertOk()
            ->assertJsonPath('messages.0.author', null)->assertJsonPath('messages.0.text', null)->assertDontSee('Марко');
        $this->me->refresh()->mergePref(['streamer_mode' => false]);

        $this->me->refresh()->mergePref(['presence' => 'dnd']);
        $this->poll(['after' => $start, 'during_focus' => 1])->assertOk()->assertJsonPath('quiet', 'dnd')->assertJsonCount(0, 'messages');

        app(Plugins::class)->set('pc_chat_overlay', false);
        $this->poll()->assertNotFound();
    }
}
