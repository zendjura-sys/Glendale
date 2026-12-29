<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\MovieNight;
use App\Models\User;
use App\Models\WatchParty;
use App\Notifications\MovieNightNotice;
use App\Services\Auth\ApiTokens;
use App\Services\Cinema\MovieNights;
use App\Services\FriendshipService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Кіновечір: запрошення друзів, голосування, нагадування й старт спільного перегляду переможця. */
class MovieNightTest extends TestCase
{
    use RefreshDatabase;

    private function friends(User $a, User $b): void
    {
        $friendships = app(FriendshipService::class);
        $friendships->request($a, $b);
        $friendships->accept($b, $a);
    }

    public function test_friends_vote_and_winner_opens_watch_party_at_time(): void
    {
        Notification::fake();
        $this->travelTo('2026-12-12 18:00:00');
        $host = User::factory()->create();
        $friend = User::factory()->create();
        $stranger = User::factory()->create();
        $this->friends($host, $friend);
        $a = Movie::query()->create(['slug' => 'dune', 'type' => 'movie', 'title' => 'Дюна', 'is_published' => true]);
        $b = Movie::query()->create(['slug' => 'alien', 'type' => 'movie', 'title' => 'Чужий', 'is_published' => true]);

        $night = $this->actingAs($host)->postJson('/cinema/nights', [
            'title' => 'П’ятниця', 'starts_at' => '2026-12-12T20:00:00Z', 'movies' => [$a->id, $b->id], 'guests' => [$friend->id, $stranger->id],
        ])->assertCreated()->assertJsonCount(2, 'night.guests')->json('night');
        Notification::assertSentTo($friend, MovieNightNotice::class);
        Notification::assertNotSentTo($stranger, MovieNightNotice::class);

        $token = app(ApiTokens::class)->issue($friend, 'android');
        $this->withToken($token)->getJson('/api/v1/site/cinema/nights')->assertOk()->assertJsonPath('nights.0.title', 'П’ятниця');
        $this->withToken($token)->postJson('/api/v1/site/cinema/nights/'.$night['id'].'/vote', ['movie_id' => $b->id])->assertOk()->assertJsonPath('night.options.1.votes', 1)->assertJsonPath('night.options.1.mine', true);
        $this->withToken($token)->postJson('/api/v1/site/cinema/nights/'.$night['id'].'/start')->assertForbidden();
        $this->flushHeaders();
        $this->actingAs($stranger)->getJson('/cinema/nights/'.$night['id'])->assertNotFound();

        $this->travelTo('2026-12-12 19:40:00');
        app(MovieNights::class)->tick();
        $this->assertNotNull(MovieNight::query()->find($night['id'])?->reminded_at);

        $this->travelTo('2026-12-12 20:00:30');
        app(MovieNights::class)->tick();
        $fresh = MovieNight::query()->findOrFail($night['id']);
        $this->assertSame(MovieNight::STARTED, $fresh->status);
        $this->assertSame($b->id, $fresh->winner_movie_id);
        $this->assertTrue(WatchParty::query()->where('code', $fresh->party_code)->where('movie_id', $b->id)->exists());

        $this->actingAs($host)->get('/cinema/nights')->assertOk()->assertInertia(fn ($page) => $page->component('cinema/nights')->has('nights', 1));
    }
}
