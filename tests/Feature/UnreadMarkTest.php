<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Message;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Риска «Нові повідомлення»: де людина зупинилася і скільки історії віддати на відкриття. */
class UnreadMarkTest extends TestCase
{
    use RefreshDatabase;

    private User $me;

    private User $peer;

    private Conversation $chat;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->me, $this->peer] = User::factory()->count(2)->create();
        $this->chat = app(Messenger::class)->direct($this->me, $this->peer);
    }

    /** @return list<int> */
    private function messages(User $author, int $count): array
    {
        $ids = [];
        for ($i = 0; $i < $count; $i++) {
            $ids[] = Message::query()->create(['conversation_id' => $this->chat->id, 'user_id' => $author->id, 'type' => Message::TYPE_TEXT, 'body' => "Повідомлення {$i}"])->id;
        }
        $this->chat->update(['last_message_id' => end($ids), 'last_message_at' => now()]);

        return $ids;
    }

    private function readUpTo(int $id): void
    {
        ConversationParticipant::query()->where('conversation_id', $this->chat->id)->where('user_id', $this->me->id)->update(['last_read_message_id' => $id]);
    }

    public function test_the_mark_points_at_the_first_unread_message_and_history_reaches_it(): void
    {
        $read = $this->messages($this->peer, 30);
        $this->readUpTo(end($read));
        $unread = $this->messages($this->peer, 60);

        $this->actingAs($this->me)->get(route('messages.show', $this->chat))->assertInertia(fn (Assert $page) => $page
            ->where('active.unread_mark', ['after' => end($read), 'first_id' => $unread[0], 'count' => 60, 'far' => false])
            // Непрочитані й десять прочитаних над ними.
            ->has('history.messages', 70)
            ->where('history.has_more', true));

        $headers = ['Authorization' => 'Bearer '.app(ApiTokens::class)->issue($this->me, 'android')];
        $this->getJson("/api/v1/messages/{$this->chat->id}?opening=1", $headers)->assertOk()->assertJsonCount(70, 'history.messages')->assertJsonPath('conversation.unread_mark.count', 60);
        $this->getJson("/api/v1/messages/{$this->chat->id}", $headers)->assertOk()->assertJsonCount(40, 'history.messages');
    }

    public function test_own_messages_do_not_count_and_a_read_chat_has_no_mark(): void
    {
        $read = $this->messages($this->peer, 3);
        $this->readUpTo(end($read));
        $this->messages($this->me, 2);
        $this->actingAs($this->me)->get(route('messages.show', $this->chat))->assertInertia(fn (Assert $page) => $page->where('active.unread_mark', null));

        // Прочитане частково: риска переїжджає на місце, до якого догорнули.
        $unread = $this->messages($this->peer, 5);
        $this->postJson(route('messages.read', $this->chat), ['message_id' => $unread[1]])->assertOk();
        $this->get(route('messages.show', $this->chat))->assertInertia(fn (Assert $page) => $page
            ->where('active.unread_mark.first_id', $unread[2])
            ->where('active.unread_mark.count', 3));
    }

    public function test_more_than_two_hundred_unread_opens_at_the_end(): void
    {
        $read = $this->messages($this->peer, 1);
        $this->readUpTo(end($read));
        $this->messages($this->peer, 201);
        $this->actingAs($this->me)->get(route('messages.show', $this->chat))->assertInertia(fn (Assert $page) => $page
            ->where('active.unread_mark.far', true)
            ->has('history.messages', 40));
    }
}
