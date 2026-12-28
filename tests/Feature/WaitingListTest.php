<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\GameWishlist;
use App\Models\Movie;
use App\Models\MovieAnticipation;
use App\Models\User;
use App\Notifications\WaitingReleaseNotice;
use App\Services\Auth\ApiTokens;
use App\Services\Cinema\Waiting;
use App\Services\FriendshipService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** «Чекаю»: фільми й сезони разом з іграми з бажаного, друзі, які теж чекають, нагадування в день виходу. */
class WaitingListTest extends TestCase
{
    use RefreshDatabase;

    private function friends(User $a, User $b): void
    {
        $friendships = app(FriendshipService::class);
        $friendships->request($a, $b);
        $friendships->accept($b, $a);
    }

    public function test_wait_for_season_list_with_friends_and_games_on_site_and_app(): void
    {
        $this->travelTo('2026-12-11 12:00:00');
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $this->friends($me, $friend);
        $show = Movie::query()->create(['slug' => 'arcane', 'type' => 'series', 'title' => 'Аркейн', 'is_published' => true]);
        $game = Game::query()->create(['slug' => 'gta-6', 'name' => 'GTA VI', 'letter' => 'G', 'category' => 'pc', 'is_published' => true, 'released' => '2026-12-20']);
        GameWishlist::query()->create(['user_id' => $me->id, 'game_id' => $game->id]);
        GameWishlist::query()->create(['user_id' => $friend->id, 'game_id' => $game->id]);

        $this->actingAs($friend)->post('/cinema/arcane/waiting', ['label' => 'Сезон 3'])->assertSessionHas('success');
        $this->actingAs($me)->postJson('/cinema/arcane/waiting', ['label' => 'Сезон 3', 'release_on' => '2026-12-14'])
            ->assertOk()->assertJsonPath('waiting.mine', true)->assertJsonPath('waiting.friends', 1)->assertJsonPath('waiting.total', 2);

        $token = app(ApiTokens::class)->issue($me, 'android');
        $items = $this->withToken($token)->getJson('/api/v1/site/cinema/waiting')->assertOk()->json('items');
        $this->assertSame(['movie', 'game'], array_column($items, 'kind'));
        $this->assertSame([3, 9], array_column($items, 'days'));
        $this->assertSame([1, 1], array_column($items, 'friends'));
        $this->assertSame('Сезон 3', $items[0]['label']);

        $this->withToken($token)->deleteJson('/api/v1/site/cinema/arcane/waiting')->assertOk()->assertJsonPath('waiting.mine', false);
        $this->flushHeaders();
        $this->actingAs($me)->get('/cinema/waiting')->assertOk()->assertInertia(fn ($page) => $page->component('waiting/index')->has('items', 1));
    }

    public function test_release_day_reminder_once_and_again_after_new_date(): void
    {
        Notification::fake();
        $this->travelTo('2026-12-14 10:00:00');
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $this->friends($me, $friend);
        $movie = Movie::query()->create(['slug' => 'dune-3', 'type' => 'movie', 'title' => 'Дюна 3', 'is_published' => true]);
        $waiting = app(Waiting::class);
        $waiting->wait($me, $movie, null, '2026-12-14');
        $waiting->wait($friend, $movie, null, null);

        $this->assertSame(1, $waiting->releases());
        $this->assertSame(0, $waiting->releases());
        Notification::assertSentTo($me, WaitingReleaseNotice::class, fn (WaitingReleaseNotice $n) => str_contains($n->text, 'Дюна 3') && str_contains((string) $n->excerpt, '1'));

        // Дату перенесли — нагадаємо знову в новий день.
        $waiting->wait($me, $movie, null, '2026-12-20');
        $this->assertNull(MovieAnticipation::query()->where('user_id', $me->id)->value('notified_at'));
    }
}
