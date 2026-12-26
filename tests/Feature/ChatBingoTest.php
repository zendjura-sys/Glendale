<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\Message;
use App\Models\QuestClaim;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Chat\ChatBingo;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** «Бінго вечора»: свої поля, підтвердження двома, переможець, фільтр слів. */
class ChatBingoTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{User, User, int} */
    private function chat(): array
    {
        [$a, $b] = User::factory()->count(2)->create()->all();
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);

        return [$a, $b, app(Messenger::class)->direct($a, $b)->id];
    }

    public function test_line_confirmed_by_two_wins(): void
    {
        [$a, $b, $chat] = $this->chat();
        $message = $this->actingAs($a)->postJson("/messages/{$chat}/games", ['kind' => 'bingo', 'set' => 'family'])->assertCreated()
            ->assertJsonPath('message.game.phrases.0', ChatBingo::SETS['family'][0])->json('message');
        $move = "/messages/{$chat}/messages/{$message['id']}/game";

        // Без картки грати не можна; картка видається один раз.
        $this->actingAs($b)->postJson($move, ['cell' => 0])->assertUnprocessable();
        $board = $this->actingAs($b)->postJson($move, [])->assertOk()->json("game.boards.{$b->id}");
        $this->assertCount(16, array_unique($board));
        $this->assertSame($board, $this->actingAs($b)->postJson($move, [])->json("game.boards.{$b->id}"));

        // Одного голосу мало, і свою позначку можна зняти.
        $row = array_slice($message['game']['boards'][$a->id], 0, 4);
        $this->actingAs($a)->postJson($move, ['cell' => $row[0]])->assertJsonPath("game.marks.{$row[0]}", [$a->id]);
        $this->actingAs($a)->postJson($move, ['cell' => $row[0]])->assertJsonPath("game.marks.{$row[0]}", []);

        foreach ($row as $phrase) {
            $game = Message::query()->findOrFail($message['id'])->meta['game'];
            $this->assertFalse($game['done']);
            foreach ([$a, $b] as $who) {
                $last = $this->actingAs($who)->postJson($move, ['cell' => $phrase])->assertOk();
            }
        }
        $last->assertJsonPath('game.done', true)->assertJsonPath('game.winners.0.id', $a->id);
        $this->assertSame(1, QuestClaim::query()->where('user_id', $a->id)->where('quest', 'chat_game:'.$message['id'])->count());
        $this->assertTrue(Message::query()->where('conversation_id', $chat)->where('type', Message::TYPE_SYSTEM)->where('body', 'like', 'Бінго!%')->exists());
        $this->actingAs($b)->postJson($move, ['cell' => $board[0]])->assertUnprocessable();
    }

    public function test_own_phrases_are_filtered_and_fit_one_event(): void
    {
        [$a, , $chat] = $this->chat();
        $this->actingAs($a)->postJson("/messages/{$chat}/games", ['kind' => 'bingo', 'phrases' => array_fill(0, 20, 'Одна й та сама')])->assertUnprocessable();

        $own = [...array_map(fn (int $i) => str_repeat('Їжак', 20).$i, [1]), ...array_map(fn (int $i) => $i.str_repeat(' дуже довга фраза', 5), range(1, 25)), ''];
        $own[1] = 'Хтось сказав fuck';
        $game = $this->withToken(app(ApiTokens::class)->issue($a, 'android'))->postJson("/api/v1/site/messages/{$chat}/games", ['kind' => 'bingo', 'phrases' => $own])
            ->assertCreated()->json('message.game');
        $this->assertCount(ChatBingo::MAX, $game['phrases']);
        $this->assertStringNotContainsString('fuck', $game['phrases'][1]);
        $this->assertLessThanOrEqual(ChatBingo::LENGTH, mb_strlen($game['phrases'][0]));

        // Повна гра має влізти в одну подію реального часу (10 КБ), навіть із подвійним кодуванням.
        foreach (range(1, ChatBingo::PLAYERS) as $i) {
            $game['boards'][100000 + $i] = $game['boards'][$a->id];
        }
        $game['marks'] = array_fill(0, ChatBingo::MAX, [100001, 100002]);
        $this->assertLessThan(8500, strlen((string) json_encode(json_encode($game))));
    }
}
