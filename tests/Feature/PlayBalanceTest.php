<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\Presence\PlayingStatus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class PlayBalanceTest extends TestCase
{
    use RefreshDatabase;

    private function signal(User $user, string $game, string $source = PlayingStatus::SOURCE_PC): void
    {
        app(PlayingStatus::class)->apply($user->fresh(), ['kind' => 'game', 'id' => null, 'label' => $game, 'icon' => null, 'url' => null, 'note' => null], $source, 10);
    }

    public function test_automatic_signals_add_minutes_per_game(): void
    {
        $user = User::factory()->create(['playing_auto' => true]);
        $this->travelTo(now()->startOfWeek()->addDays(2)->setTime(12, 0));
        $this->signal($user, 'CS2');
        $this->travel(10)->minutes();
        $this->signal($user, 'CS2');
        $this->travel(5)->minutes();
        $this->signal($user, 'CS2');
        // Після довгої перерви відлік починається заново — перерва не рахується.
        $this->travel(3)->hours();
        $this->signal($user, 'CS2');

        $this->assertSame(15, (int) DB::table('play_minutes')->where('user_id', $user->id)->sum('minutes'));

        $this->actingAs($user)->getJson('/play-balance')
            ->assertOk()
            ->assertJsonPath('minutes', 15)
            ->assertJsonPath('games.0.label', 'CS2');
    }

    public function test_manual_status_is_not_counted(): void
    {
        $user = User::factory()->create(['playing_auto' => true]);
        $this->signal($user, 'Dota 2', PlayingStatus::SOURCE_MANUAL);
        $this->travel(10)->minutes();
        $this->signal($user, 'Dota 2', PlayingStatus::SOURCE_MANUAL);

        $this->assertSame(0, DB::table('play_minutes')->count());
    }

    public function test_goal_reminder_is_sent_once(): void
    {
        Notification::fake();
        $user = User::factory()->create(['playing_auto' => true]);
        $this->actingAs($user)->putJson('/play-balance', ['goal_hours' => 2, 'remind' => true])
            ->assertOk()->assertJsonPath('goal_hours', 2);
        $this->travelTo(now()->startOfWeek()->addDays(1)->setTime(10, 0));
        Cache::flush();
        for ($i = 0; $i < 7; $i++) {
            $this->signal($user, 'GTA V');
            $this->travel(20)->minutes();
        }
        $this->signal($user, 'GTA V');

        // 80 % (96 хв) і 100 % (120 хв) — по одному разу.
        Notification::assertSentToTimes($user, AccountNotice::class, 2);
        $this->actingAs($user->fresh())->getJson('/play-balance')->assertJsonPath('percent', 117);
    }
}
