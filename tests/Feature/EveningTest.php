<?php

namespace Tests\Feature;

use App\Models\Friendship;
use App\Models\Game;
use App\Models\GameBacklog;
use App\Models\GameNight;
use App\Models\Movie;
use App\Models\MovieNight;
use App\Models\PartyPost;
use App\Models\ReadyToPlay;
use App\Models\User;
use App\Models\WatchParty;
use App\Notifications\GameNightNotice;
use App\Notifications\MovieNightNotice;
use App\Notifications\PartyInvite;
use App\Services\Party\Evening;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class EveningTest extends TestCase
{
    use RefreshDatabase;

    /** @param array<string, mixed> $attributes */
    private function friendOf(User $user, array $attributes = []): User
    {
        $friend = User::factory()->create(['last_seen_at' => now(), ...$attributes]);
        Friendship::query()->create(['requester_id' => $user->id, 'addressee_id' => $friend->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);

        return $friend;
    }

    private function game(string $slug = 'cs2', string $name = 'Counter-Strike 2'): Game
    {
        return Game::query()->create(['slug' => $slug, 'name' => $name, 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
    }

    public function test_suggests_free_friends_and_leaves_hidden_and_quiet_ones_alone(): void
    {
        $user = User::factory()->create();
        $online = $this->friendOf($user);
        $ready = $this->friendOf($user);
        ReadyToPlay::query()->create(['user_id' => $ready->id, 'until' => now()->addHour()]);
        $this->friendOf($user, ['preferences' => ['presence' => 'invisible']]);
        $this->friendOf($user, ['preferences' => ['presence' => 'dnd']]);
        $this->friendOf($user, ['preferences' => ['quiet_enabled' => true, 'quiet_from' => '00:00', 'quiet_to' => '23:59']]);
        $this->friendOf($user, ['last_seen_at' => now()->subDay()]);
        User::factory()->create(['last_seen_at' => now()]);
        $this->game('dota', 'Dota 2');
        $cs = $this->game();
        GameBacklog::query()->create(['user_id' => $online->id, 'game_id' => $cs->id, 'status' => GameBacklog::PLAYING]);

        $r = $this->actingAs($user)->getJson('/evening')->assertOk();
        $this->assertSame([$ready->id, $online->id], array_column($r->json('friends'), 'id'));
        $this->assertSame(['ready', 'online'], array_column($r->json('friends'), 'why'));
        // Спільна з друзями гра — перша.
        $r->assertJsonPath('games.0.id', $cs->id)->assertJsonPath('games.0.friends', [$online->id])->assertJsonPath('times.0', null);
    }

    public function test_game_now_makes_a_party_with_voice(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $friend = $this->friendOf($user);
        $stranger = User::factory()->create();
        $game = $this->game();

        $this->actingAs($user)->postJson('/evening', ['kind' => 'game', 'id' => $game->id, 'friends' => [$stranger->id]])->assertStatus(422);
        $href = $this->actingAs($user)->postJson('/evening', ['kind' => 'game', 'id' => $game->id, 'friends' => [$friend->id, $stranger->id]])->assertOk()->assertJsonPath('invited', 1)->json('href');
        $party = PartyPost::query()->sole();
        $this->assertStringStartsWith('/party/'.$party->id.'?voice=', $href);
        Notification::assertSentTo($friend, PartyInvite::class);
        Notification::assertNothingSentTo($stranger);
    }

    public function test_game_later_waits_for_answers_and_reminds_once(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $yes = $this->friendOf($user);
        $no = $this->friendOf($user);
        $game = $this->game();
        $at = now()->addHours(3)->startOfMinute();

        $this->actingAs($user)->postJson('/evening', ['kind' => 'game', 'id' => $game->id, 'friends' => [$yes->id, $no->id], 'at' => $at->toIso8601String()])
            ->assertOk()->assertJsonPath('href', '/game-nights/1');
        $night = GameNight::query()->sole();
        $party = PartyPost::query()->sole();
        $this->assertSame([3, 0], [$party->slots, $party->members()->count()]);
        Notification::assertSentTo($yes, fn (GameNightNotice $n) => $n->type === 'invite' && $n->toArray($yes)['url'] === '/game-nights/1' && ! str_contains($n->toArray($yes)['text'], 'проголосуйте'));

        $this->actingAs($yes)->post("/game-nights/{$night->id}/respond", ['status' => 'going'])->assertRedirect();
        $this->actingAs($no)->post("/game-nights/{$night->id}/respond", ['status' => 'going'])->assertRedirect();
        $this->actingAs($no)->post("/game-nights/{$night->id}/respond", ['status' => 'declined'])->assertRedirect();
        $this->assertSame([$yes->id], $party->members()->pluck('user_id')->all());

        Notification::fake();
        $this->assertSame(0, app(Evening::class)->remind());
        $this->travelTo($at->copy()->subMinutes(10));
        $this->assertSame(1, app(Evening::class)->remind());
        $this->assertSame(0, app(Evening::class)->remind());
        Notification::assertSentTo([$user, $yes], GameNightNotice::class);
        Notification::assertNothingSentTo($no);
    }

    public function test_game_outside_the_catalogue_and_friends_who_are_not_free(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $away = $this->friendOf($user, ['last_seen_at' => now()->subDay()]);
        $this->game();
        $this->actingAs($user)->getJson('/evening')->assertOk()->assertJsonPath('friends', [])->assertJsonPath('others.0.id', $away->id);

        $this->postJson('/evening', ['kind' => 'game', 'friends' => [$away->id]])->assertStatus(422);
        $this->postJson('/evening', ['kind' => 'game', 'title' => '   ', 'friends' => [$away->id]])->assertStatus(422);
        $this->postJson('/evening', ['kind' => 'movie', 'title' => 'Дюна', 'friends' => [$away->id]])->assertStatus(422);
        $this->postJson('/evening', ['kind' => 'game', 'title' => 'Козаки 3', 'friends' => [$away->id]])->assertOk();
        $party = PartyPost::query()->sole();
        $this->assertSame(['Граємо зараз: Козаки 3', null], [$party->title, $party->game_id]);
        // Інша гра — інше паті, а не те саме.
        $this->postJson('/evening', ['kind' => 'game', 'title' => 'Сапер', 'friends' => [$away->id]])->assertOk();
        $this->assertSame(2, PartyPost::query()->count());

        $this->postJson('/evening', ['kind' => 'game', 'title' => 'Козаки 3', 'friends' => [$away->id], 'at' => now()->addHours(3)->toIso8601String()])->assertOk();
        $this->assertSame(['Вечір: Козаки 3', null], [GameNight::query()->sole()->title, GameNight::query()->sole()->game_id]);
        $this->actingAs($away)->get('/game-nights/1')->assertOk();
        $this->assertSame(1, Game::query()->count());
    }

    public function test_movie_now_opens_a_room_and_later_makes_a_movie_night(): void
    {
        Notification::fake();
        $user = User::factory()->create();
        $friend = $this->friendOf($user);
        $movie = Movie::query()->create(['slug' => 'dune', 'title' => 'Дюна', 'type' => 'movie', 'is_published' => true]);
        DB::table('movie_user')->insert(['user_id' => $friend->id, 'movie_id' => $movie->id, 'status' => 'planned', 'created_at' => now(), 'updated_at' => now()]);
        $this->actingAs($user)->getJson('/evening')->assertJsonPath('movies.0.friends', [$friend->id]);

        $this->postJson('/evening', ['kind' => 'movie', 'id' => $movie->id, 'friends' => [$friend->id]])->assertOk()->assertJsonPath('href', '/watch/'.WatchParty::query()->sole()->code);
        $this->postJson('/evening', ['kind' => 'movie', 'id' => $movie->id, 'friends' => [$friend->id], 'at' => now()->addHours(2)->toIso8601String()])->assertOk();
        $this->assertSame('Дюна', MovieNight::query()->sole()->title);
        Notification::assertSentToTimes($friend, MovieNightNotice::class, 2);
    }

    public function test_follows_modes_and_the_switch(): void
    {
        $user = User::factory()->create();
        $friend = $this->friendOf($user);
        $movie = Movie::query()->create(['slug' => 'dune', 'title' => 'Дюна', 'type' => 'movie', 'is_published' => true]);
        $user->mergePref(['network_mode' => 'minimal']);
        $this->actingAs($user->fresh())->getJson('/evening')->assertNotFound();
        $this->postJson('/evening', ['kind' => 'movie', 'id' => $movie->id, 'friends' => [$friend->id]])->assertNotFound();

        $user->mergePref(['network_mode' => 'cinema']);
        $this->actingAs($user->fresh())->getJson('/evening')->assertOk()->assertJsonPath('kinds', ['movie'])->assertJsonPath('games', []);
        $this->assertTrue(app(Plugins::class)->on('evening'));
    }
}
