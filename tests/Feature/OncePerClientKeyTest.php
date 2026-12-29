<?php

namespace Tests\Feature;

use App\Models\Message;
use App\Models\User;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OncePerClientKeyTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_repeated_send_returns_the_first_message_instead_of_a_duplicate(): void
    {
        [$me, $friend] = User::factory()->count(2)->create();
        $chat = app(Messenger::class)->direct($me, $friend);
        $url = "/messages/{$chat->id}";

        $first = $this->actingAs($me)->postJson($url, ['body' => 'Привіт', 'client_key' => 'local-1-abcdef'])->assertCreated();
        $again = $this->actingAs($me)->postJson($url, ['body' => 'Привіт', 'client_key' => 'local-1-abcdef'])->assertCreated();

        $this->assertSame($first->json('message.id'), $again->json('message.id'));
        $this->assertSame(1, Message::query()->count());

        // Інше повідомлення й інша людина з тим самим ключем — окремі записи.
        $this->actingAs($me)->postJson($url, ['body' => 'Ще', 'client_key' => 'local-2-abcdef'])->assertCreated();
        $this->actingAs($friend)->postJson($url, ['body' => 'Відповідь', 'client_key' => 'local-1-abcdef'])->assertCreated();
        $this->assertSame(3, Message::query()->count());
    }

    public function test_a_refused_send_can_be_repeated_with_the_same_key(): void
    {
        [$me, $friend] = User::factory()->count(2)->create();
        $chat = app(Messenger::class)->direct($me, $friend);

        $this->actingAs($me)->postJson("/messages/{$chat->id}", ['client_key' => 'local-3-abcdef'])->assertStatus(422);
        $this->actingAs($me)->postJson("/messages/{$chat->id}", ['body' => 'Тепер є', 'client_key' => 'local-3-abcdef'])->assertCreated();
    }
}
