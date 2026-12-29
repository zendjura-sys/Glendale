<?php

namespace Tests\Feature;

use App\Models\Follow;
use App\Models\Game;
use App\Models\PartyPost;
use App\Models\TeammateProfile;
use App\Models\User;
use App\Models\UserBlock;
use App\Notifications\PartyInvite;
use App\Services\Auth\ApiTokens;
use App\Services\FriendshipService;
use App\Services\Presence\PlayingStatus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class FriendListTest extends TestCase
{
    use RefreshDatabase;

    private function befriend(User $a, User $b): void
    {
        app(FriendshipService::class)->request($a, $b);
        app(FriendshipService::class)->accept($b, $a);
    }

    private function game(string $slug): Game
    {
        return Game::query()->create(['slug' => $slug, 'name' => ucfirst($slug), 'letter' => 'A', 'category' => 'pc', 'platforms' => ['pc'], 'genres' => [], 'is_published' => true]);
    }

    /** @param array<string, mixed> $data */
    private function friend(User $me, array $data): User
    {
        $friend = User::factory()->create($data);
        $this->befriend($me, $friend);

        return $friend;
    }

    public function test_playing_friends_first_then_online_and_invisible_look_offline(): void
    {
        $me = User::factory()->create();
        // Порожній список і друзі без жодного в мережі — теж робочі сторінки.
        $this->actingAs($me)->get('/friends')->assertInertia(fn (Assert $p) => $p->has('users.data', 0));
        $game = $this->game('dota');
        $away = $this->friend($me, ['last_seen_at' => now()->subHour()]);
        $this->actingAs($me)->get('/friends')->assertInertia(fn (Assert $p) => $p->has('users.data', 1)->where('counts.online', 0));
        $online = $this->friend($me, ['last_seen_at' => now()]);
        $playing = $this->friend($me, ['last_seen_at' => now()->subMinutes(20)]);
        app(PlayingStatus::class)->manual($playing, 'game', $game->id, null, 2);
        $ghost = $this->friend($me, ['last_seen_at' => now(), 'preferences' => ['presence' => 'invisible']]);
        app(PlayingStatus::class)->manual($ghost, 'game', $game->id, null, 2);

        $this->actingAs($me)->get('/friends')->assertInertia(fn (Assert $p) => $p
            ->where('users.data.0.id', $playing->id)->where('users.data.0.zone', 'playing')->where('users.data.0.playing.label', 'Dota')
            ->where('users.data.1.id', $online->id)->where('users.data.1.zone', 'online')
            ->where('users.data.2.id', $away->id)->where('users.data.2.zone', 'offline')
            ->where('users.data.3.id', $ghost->id)->where('users.data.3.zone', 'offline')->where('users.data.3.playing', null)
            ->where('counts.online', 2)->where('counts.playing', 1));
        // Вкладка «Онлайн» не видає «невидимого» й на сайті, й у застосунку.
        $this->actingAs($me)->get('/friends?tab=online')->assertInertia(fn (Assert $p) => $p->has('users.data', 2));
        $token = app(ApiTokens::class)->issue($me, 'android');
        $this->withToken($token)->getJson('/api/v1/friends')->assertOk()->assertJsonPath('users.data.0.zone', 'playing')->assertJsonPath('counts.online', 2);
    }

    public function test_quick_call_invites_friend_to_one_party(): void
    {
        Notification::fake();
        $me = User::factory()->create();
        $game = $this->game('dota');
        $first = $this->friend($me, ['last_seen_at' => now()]);
        $second = $this->friend($me, ['last_seen_at' => now()]);
        app(PlayingStatus::class)->manual($first, 'game', $game->id, null, 2);
        app(PlayingStatus::class)->manual($second, 'game', $game->id, null, 2);

        $id = $this->actingAs($me)->postJson("/friends/{$first->username}/call")->assertOk()->json('party_id');
        $this->actingAs($me)->postJson("/friends/{$second->username}/call")->assertOk()->assertJsonPath('party_id', $id);
        $this->assertSame($game->id, PartyPost::query()->sole()->game_id);
        Notification::assertSentTo($first, PartyInvite::class);
        Notification::assertSentTo($second, PartyInvite::class);

        // Двічі того самого не кличемо; незнайомих — теж.
        $this->actingAs($me)->postJson("/friends/{$first->username}/call")->assertStatus(422);
        $this->actingAs($me)->postJson('/friends/'.User::factory()->create()->username.'/call')->assertForbidden();
    }

    public function test_one_screen_gathers_party_with_chosen_friends(): void
    {
        Notification::fake();
        $me = User::factory()->create();
        $game = $this->game('dota');
        $here = $this->friend($me, ['last_seen_at' => now()]);
        $also = $this->friend($me, ['last_seen_at' => now()]);
        $this->friend($me, ['last_seen_at' => now()->subDay()]);
        $this->friend($me, ['last_seen_at' => now(), 'preferences' => ['presence' => 'invisible']]);
        $stranger = User::factory()->create();

        $this->actingAs($me)->get('/party')->assertInertia(fn (Assert $p) => $p->has('start.friends', 2)->where('start.games.0.slug', 'dota')->where('start.mine', []));
        $id = $this->actingAs($me)->postJson('/party/start', ['game' => 'dota', 'friends' => [$here->id, $also->id, $stranger->id]])
            ->assertOk()->assertJsonPath('invited', 2)->json('id');
        Notification::assertNotSentTo($stranger, PartyInvite::class);
        $this->assertSame($game->id, PartyPost::query()->findOrFail($id)->game_id);
        // Удруге — те саме паті й без повторних запрошень; самі незнайомці — помилка.
        $this->actingAs($me)->postJson('/party/start', ['game' => 'dota', 'friends' => [$here->id]])->assertOk()->assertJsonPath('id', $id)->assertJsonPath('invited', 0);
        $this->actingAs($me)->postJson('/party/start', ['friends' => [$stranger->id]])->assertStatus(422);
        $this->actingAs($me)->get('/party')->assertInertia(fn (Assert $p) => $p->where('start.mine.0.id', $id));
    }

    public function test_suggestions_need_something_in_common(): void
    {
        $game = $this->game('dota');
        $me = User::factory()->create(['last_seen_at' => now(), 'locale' => 'uk']);
        Follow::query()->create(['user_id' => $me->id, 'kind' => Follow::GAME, 'subject_id' => $game->id]);
        TeammateProfile::query()->create(['user_id' => $me->id, 'games' => [], 'languages' => ['uk'], 'times' => ['evening'], 'visible' => true]);

        $person = fn (array $data = []) => User::factory()->create(['last_seen_at' => now(), 'locale' => 'uk', ...$data]);
        $plays = fn (User $u) => Follow::query()->create(['user_id' => $u->id, 'kind' => Follow::GAME, 'subject_id' => $game->id]);
        $person(); // Випадкова людина без спільного.
        $plays($mate = $person());
        $plays($best = $person());
        TeammateProfile::query()->create(['user_id' => $best->id, 'games' => [$game->id], 'languages' => ['uk'], 'times' => ['evening'], 'visible' => true]);
        $plays($person(['locale' => 'pl'])); // Різні мови.
        $plays($person(['last_seen_at' => now()->subDays(60)])); // Давно не заходить.
        $plays($person(['is_private' => true])); // Закритий профіль ігор не показує.
        $plays($blocked = $person());
        UserBlock::query()->create(['user_id' => $blocked->id, 'blocked_id' => $me->id]);
        $friend = $this->friend($me, ['last_seen_at' => now()]);
        $this->befriend($friend, $common = $person());

        $rows = app(FriendshipService::class)->suggestions($me, 8);
        $ids = array_map(fn (array $r) => $r['user']->id, $rows);
        $this->assertSame([$best->id, $mate->id, $common->id], $ids);
        $this->assertSame(['game', 'language', 'time'], array_column($rows[0]['reasons'], 'type'));
        $this->assertSame('Dota', $rows[0]['reasons'][0]['name']);
        $this->assertSame(1, $rows[2]['mutual']);
    }

    public function test_newcomer_without_games_gets_nobody_random(): void
    {
        User::factory()->count(3)->create(['last_seen_at' => now()]);
        $this->assertSame([], app(FriendshipService::class)->suggestions(User::factory()->create(), 5));
    }
}
