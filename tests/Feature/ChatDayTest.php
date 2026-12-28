<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** «Перейти до дати»: перше повідомлення дня за поясом людини або найближче пізніше. */
class ChatDayTest extends TestCase
{
    use RefreshDatabase;

    private User $me;

    private User $peer;

    private Conversation $chat;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-26 12:00:00');
        [$this->me, $this->peer] = User::factory()->count(2)->create();
        $this->chat = app(Messenger::class)->direct($this->me, $this->peer);
    }

    /** @param array<string, mixed> $extra */
    private function at(string $utc, array $extra = []): int
    {
        $message = new Message(['conversation_id' => $this->chat->id, 'user_id' => $this->peer->id, 'type' => Message::TYPE_TEXT, 'body' => $utc, ...$extra]);
        $message->created_at = Carbon::parse($utc, 'UTC');
        $message->save();

        return $message->id;
    }

    private function day(string $date): ?int
    {
        return $this->getJson("/messages/{$this->chat->id}/day?date={$date}")->assertOk()->json('message_id');
    }

    public function test_day_opens_first_message_of_that_day_in_viewer_zone(): void
    {
        $this->me->forceFill(['timezone' => 'Europe/Kyiv'])->save();
        $this->at('2026-12-25 10:00:00'); // відкладене: номер ранній, дата пізня
        $before = $this->at('2026-12-17 21:30:00'); // 23:30 17-го в Києві
        $friday = $this->at('2026-12-17 22:30:00'); // 00:30 18-го в Києві
        $later = $this->at('2026-12-21 10:00:00');
        $this->actingAs($this->me);

        $this->assertSame($friday, $this->day('2026-12-18'));
        $this->assertSame($before, $this->day('2026-01-01')); // до початку чату
        $this->assertSame($later, $this->day('2026-12-19')); // порожній день
        $this->assertNull($this->day('2026-12-26'));

        $this->me->forceFill(['timezone' => 'Europe/London'])->save();
        $this->actingAs($this->me->fresh());
        $this->assertSame($later, $this->day('2026-12-18'));

        $this->getJson("/messages/{$this->chat->id}/day?date=18.12.2026")->assertUnprocessable();
    }

    public function test_window_is_a_page_and_scrolls_down_to_the_end(): void
    {
        foreach (range(1, 30) as $i) {
            $this->at('2026-12-01 10:00:00');
        }
        $target = $this->at('2026-12-02 10:00:00');
        foreach (range(1, 60) as $i) {
            $last = $this->at('2026-12-03 10:00:00');
        }
        $window = $this->actingAs($this->me)->getJson("/messages/{$this->chat->id}/day?date=2026-12-02")->assertOk()
            ->assertJson(['message_id' => $target, 'has_more' => true, 'has_newer' => true])->json('messages');
        $this->assertSame($target, $window[10]['id']);

        $ids = array_column($window, 'id');
        do {
            $page = $this->getJson("/messages/{$this->chat->id}/history?after=".end($ids))->assertOk()->json();
            $ids = [...$ids, ...array_column($page['messages'], 'id')];
        } while ($page['has_newer']);
        $this->assertSame($last, end($ids));
        $this->assertSame($ids, array_values(array_unique($ids)));
    }

    public function test_hidden_messages_and_strangers(): void
    {
        $this->at('2026-12-10 10:00:00', ['expires_at' => now()->subDay()]);
        $this->at('2026-12-10 11:00:00', ['publish_at' => now()->addDay()]);
        $seen = $this->at('2026-12-10 12:00:00');
        $this->actingAs($this->me);
        $this->assertSame($seen, $this->day('2026-12-10'));

        $this->actingAs(User::factory()->create())->getJson("/messages/{$this->chat->id}/day?date=2026-12-10")->assertNotFound();
    }
}
