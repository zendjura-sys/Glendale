<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Messenger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Відкриття чату не повинно робити більше запитів до БД, коли в ньому більше повідомлень,
 * авторів, відповідей і реакцій (без «N+1»).
 */
class ChatPerformanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_opening_a_chat_costs_the_same_queries_for_more_messages(): void
    {
        $messenger = app(Messenger::class);
        $owner = User::factory()->create();
        $members = User::factory()->count(5)->create();
        foreach ($members as $member) {
            Friendship::query()->create(['requester_id' => $owner->id, 'addressee_id' => $member->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
        }
        $chat = $messenger->createGroup($owner, 'Рейд', $members->pluck('id')->all());
        $people = [$owner, ...$members->all()];
        $fill = function (int $count) use ($messenger, $chat, $people): void {
            $last = null;
            for ($i = 0; $i < $count; $i++) {
                $author = $people[$i % count($people)];
                $message = $messenger->send($chat, $author, "Повідомлення {$i}", replyToId: $i % 4 === 0 ? $last?->id : null);
                if ($i % 3 === 0) {
                    $messenger->react($message, $people[($i + 1) % count($people)], '🔥');
                }
                $last = $message;
            }
        };
        $token = app(ApiTokens::class)->issue($owner, 'android');

        $measure = function () use ($chat, $token, $owner): array {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->withToken($token)->getJson("/api/v1/messages/{$chat->id}")->assertOk();
            $api = count(DB::getQueryLog());
            DB::flushQueryLog();
            $this->actingAs($owner)->get("/messages/{$chat->id}")->assertOk();
            $web = count(DB::getQueryLog());
            DB::disableQueryLog();
            app('auth')->forgetGuards();

            return [$api, $web];
        };

        $fill(6);
        [$apiFew, $webFew] = $measure();
        $fill(54);
        [$apiMany, $webMany] = $measure();

        $this->assertLessThanOrEqual($apiFew + 2, $apiMany, 'API чату: кількість запитів росте з кількістю повідомлень');
        $this->assertLessThanOrEqual($webFew + 2, $webMany, 'Сторінка чату: кількість запитів росте з кількістю повідомлень');
    }
}
