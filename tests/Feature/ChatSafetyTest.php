<?php

namespace Tests\Feature;

use App\Models\Appeal;
use App\Models\User;
use App\Models\UserReport;
use App\Services\Messenger;
use App\Services\Moderation\PeopleModeration;
use App\Services\Moderation\Strikes;
use App\Support\TrustLevel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/** Група 13: скам-попередження, рівні довіри, прозорість модерації. */
class ChatSafetyTest extends TestCase
{
    use RefreshDatabase;

    public function test_scam_message_is_flagged_not_blocked(): void
    {
        $a = User::factory()->create(['created_at' => now()->subDays(60)]);
        $b = User::factory()->create();
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($a, $b);
        $msg = $messenger->send($chat, $a, 'Тримай безкоштовні скіни, тільки скинь код з смс');
        $this->assertNotNull($msg->meta['scam'] ?? null);
        $clean = $messenger->send($chat, $a, 'Го в каточку ввечері?');
        $this->assertNull($clean->meta['scam'] ?? null);
    }

    public function test_newcomer_cannot_send_links_to_strangers(): void
    {
        $newbie = User::factory()->create(['created_at' => now()]);
        $stranger = User::factory()->create();
        $this->assertSame(TrustLevel::NEWCOMER, TrustLevel::of($newbie));
        $messenger = app(Messenger::class);
        $chat = $messenger->direct($newbie, $stranger);
        try {
            $messenger->send($chat, $newbie, 'Глянь https://example.com/page');
            $this->fail('Посилання від новачка пропущено');
        } catch (ValidationException) {
        }
        $messenger->send($chat, $newbie, 'Привіт!');

        // Не більше трьох нових розмов з незнайомими на добу.
        foreach (range(1, 2) as $_) {
            $messenger->send($messenger->direct($newbie, User::factory()->create()), $newbie, 'Привіт');
        }
        $this->expectException(ValidationException::class);
        $messenger->send($messenger->direct($newbie, User::factory()->create()), $newbie, 'Привіт');
    }

    public function test_strike_shows_rule_and_appeal_status(): void
    {
        $target = User::factory()->create();
        $reporter = User::factory()->create();
        $mod = User::factory()->create();
        app(PeopleModeration::class)->report($reporter, $target, 'scam', 'просив пароль');
        $this->assertSame(1, UserReport::query()->count());
        app(PeopleModeration::class)->resolve($target, $mod, 'strike', null, 'Шахрайство в ЛС');

        $history = app(Strikes::class)->history($target);
        $this->assertSame('3. Без шахрайства', $history[0]['rule']);
        $this->assertNull($history[0]['appeal']);
        Appeal::query()->create(['user_id' => $target->id, 'kind' => 'strike', 'body' => 'Це не я', 'status' => Appeal::PENDING]);
        $this->assertSame(Appeal::PENDING, app(Strikes::class)->history($target)[0]['appeal']);
    }
}
