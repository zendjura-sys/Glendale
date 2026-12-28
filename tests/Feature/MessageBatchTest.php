<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Кілька вибраних повідомлень: переслати й видалити одним запитом. */
class MessageBatchTest extends TestCase
{
    use RefreshDatabase;

    private User $me;

    private User $peer;

    private Conversation $group;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->me, $this->peer] = User::factory()->count(2)->create(['created_at' => now()->subYear()]);
        $this->actingAs($this->me)->post(route('friends.store', $this->peer));
        $this->actingAs($this->peer)->post(route('friends.accept', $this->me));
        $this->group = app(Messenger::class)->createGroup($this->peer, 'Рейд', [$this->me->id]);
    }

    private function say(User $author, string $body, array $extra = []): Message
    {
        return Message::query()->create(['conversation_id' => $this->group->id, 'user_id' => $author->id, 'type' => Message::TYPE_TEXT, 'body' => $body, ...$extra]);
    }

    public function test_forward_keeps_the_chat_order_and_skips_what_must_not_be_copied(): void
    {
        $first = $this->say($this->peer, 'Перше');
        $second = $this->say($this->me, 'Друге');
        $vanishing = $this->say($this->peer, 'Зникне', ['expires_at' => now()->addHour()]);
        $chat = app(Messenger::class)->direct($this->me, $this->peer);

        $this->actingAs($this->me)->postJson("/messages/{$this->group->id}/forward", ['ids' => [$vanishing->id, $second->id, $first->id], 'conversation_id' => $chat->id])
            ->assertCreated()->assertExactJson(['forwarded' => 2, 'skipped' => 1]);
        $this->assertSame(['Перше', 'Друге'], $chat->messages()->orderBy('id')->pluck('body')->all());

        $this->postJson("/messages/{$this->group->id}/forward", ['ids' => [$vanishing->id], 'conversation_id' => $chat->id])->assertStatus(422);
        $this->postJson("/messages/{$this->group->id}/messages/{$vanishing->id}/forward", ['conversation_id' => $chat->id])->assertStatus(422);

        // Чужа бесіда: ні взяти звідти, ні покласти туди.
        $stranger = User::factory()->create();
        $this->actingAs($stranger)->postJson("/messages/{$this->group->id}/forward", ['ids' => [$first->id], 'conversation_id' => $chat->id])->assertNotFound();
    }

    public function test_deleting_a_mixed_selection_removes_only_what_the_person_may(): void
    {
        $mine = $this->say($this->me, 'Моє');
        $theirs = $this->say($this->peer, 'Чуже');
        $token = app(ApiTokens::class)->issue($this->me, 'android');

        $this->withToken($token)->postJson("/api/v1/site/messages/{$this->group->id}/delete", ['ids' => [$mine->id, $theirs->id]])
            ->assertOk()->assertExactJson(['deleted' => [$mine->id], 'skipped' => 1]);
        $this->assertSoftDeleted($mine);
        $this->withToken($token)->postJson("/api/v1/site/messages/{$this->group->id}/delete", ['ids' => [$theirs->id]])->assertForbidden();
        $this->app['auth']->forgetGuards();

        // Власник групи може прибрати й чуже.
        $other = $this->say($this->me, 'Ще');
        $this->actingAs($this->peer)->postJson("/messages/{$this->group->id}/delete", ['ids' => [$other->id, $theirs->id]])->assertOk()->assertJsonPath('skipped', 0);
    }

    public function test_the_limit_and_the_slow_mode_hold(): void
    {
        $ids = [$this->say($this->me, 'Раз')->id, $this->say($this->me, 'Два')->id];
        $this->actingAs($this->me)->postJson("/messages/{$this->group->id}/delete", ['ids' => range(1, 51)])->assertJsonValidationErrors('ids');

        $slow = app(Messenger::class)->createGroup($this->peer, 'Повільна', [$this->me->id]);
        $slow->update(['slow_seconds' => 30]);
        $this->postJson("/messages/{$this->group->id}/forward", ['ids' => $ids, 'conversation_id' => $slow->id])->assertStatus(422);
        $this->assertSame(0, $slow->messages()->where('type', Message::TYPE_TEXT)->count());

        // Незнайомець із «Через запит»: не більше, ніж дозволено до відповіді.
        $closed = User::factory()->create(['message_privacy' => User::MESSAGES_REQUEST]);
        $chat = app(Messenger::class)->direct($this->me, $closed);
        $many = [...$ids, $this->say($this->me, 'Три')->id, $this->say($this->me, 'Чотири')->id];
        $this->postJson("/messages/{$this->group->id}/forward", ['ids' => $many, 'conversation_id' => $chat->id])->assertStatus(422);
        $this->assertSame(0, $chat->messages()->count());
        $this->postJson("/messages/{$this->group->id}/forward", ['ids' => array_slice($many, 0, 3), 'conversation_id' => $chat->id])->assertCreated();
    }
}
