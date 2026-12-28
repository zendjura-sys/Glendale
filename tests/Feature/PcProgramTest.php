<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Friendship;
use App\Models\Game;
use App\Models\Message;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Pc\GameFocus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PcProgramTest extends TestCase
{
    use RefreshDatabase;

    private function friends(User $a, User $b): void
    {
        Friendship::query()->create(['requester_id' => $a->id, 'addressee_id' => $b->id, 'status' => Friendship::ACCEPTED, 'accepted_at' => now()]);
    }

    public function test_library_sync_links_catalog_and_shows_friends_playing_now(): void
    {
        $cs = Game::query()->create(['slug' => 'cs2', 'name' => 'Counter-Strike 2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        $me = User::factory()->create();
        $friend = User::factory()->create();
        $this->friends($me, $friend);
        $friend->forceFill(['playing_kind' => 'game', 'playing_ref_id' => $cs->id, 'playing_label' => 'Counter-Strike 2', 'playing_until' => now()->addMinutes(10)])->save();
        $token = app(ApiTokens::class)->issue($friend, 'pc');
        $this->withToken($token)->putJson('/api/v1/site/pc/library', ['games' => [['launcher' => 'steam', 'key' => '730', 'title' => 'Counter-Strike 2']]])->assertOk();

        $token = app(ApiTokens::class)->issue($me, 'pc');
        $res = $this->withToken($token)->putJson('/api/v1/site/pc/library', ['games' => [
            ['launcher' => 'steam', 'key' => '730', 'title' => 'Counter-Strike 2', 'last_played_at' => now()->subDay()->toIso8601String()],
            ['launcher' => 'epic', 'key' => 'Fortnite', 'title' => 'Fortnite'],
            ['launcher' => 'riot', 'key' => 'valorant', 'title' => 'VALORANT'],
        ]])->assertOk();
        $res->assertJsonCount(3, 'games')->assertJsonPath('games.0.game.slug', 'cs2')->assertJsonPath('games.0.friends_now.0.id', $friend->id)
            ->assertJsonPath('games.0.friends_own', 1)->assertJsonPath('playing_now', 1);

        // Видалену з ПК гру прибираємо зі списку.
        $this->withToken($token)->putJson('/api/v1/site/pc/library', ['games' => [['launcher' => 'steam', 'key' => '730', 'title' => 'Counter-Strike 2']]])->assertOk()->assertJsonCount(1, 'games');
        $this->withToken($token)->getJson('/api/v1/site/pc/library')->assertOk()->assertJsonCount(1, 'games');
        // Живий блок лобі.
        $this->actingAs($me)->getJson('/me/now')->assertOk()->assertJsonPath('pc_library.0.title', 'Counter-Strike 2');
        $this->actingAs($me)->get('/pc')->assertOk()->assertInertia(fn ($page) => $page->component('pc/index')->has('library.games', 1));
    }

    public function test_library_takes_every_launcher_own_games_and_play_time(): void
    {
        Game::query()->create(['slug' => 'hollow-knight', 'name' => 'Hollow Knight', 'letter' => 'H', 'category' => 'pc', 'is_published' => true]);
        $me = User::factory()->create();
        $this->withToken(app(ApiTokens::class)->issue($me, 'pc'));
        $games = array_map(fn (string $l) => ['launcher' => $l, 'key' => "k-$l", 'title' => "Гра $l", 'minutes' => 5], ['ubisoft', 'ea', 'gog', 'rockstar', 'xbox']);
        $own = ['launcher' => 'custom', 'key' => 'a1', 'title' => 'Hollow Knight', 'minutes' => 125, 'last_played_at' => now()->toIso8601String()];
        $this->putJson('/api/v1/site/pc/library', ['games' => [$own, ...$games]])->assertOk()
            ->assertJsonCount(6, 'games')->assertJsonPath('games.0.minutes', 125)->assertJsonPath('games.0.game.slug', 'hollow-knight')
            ->assertJsonPath('launchers.custom', 'Своя гра');
        // Стара програма часу не надсилає; чужий лаунчер і від’ємний час — помилка.
        $this->putJson('/api/v1/site/pc/library', ['games' => [['launcher' => 'gog', 'key' => '1', 'title' => 'Стара']]])->assertOk()->assertJsonPath('games.0.minutes', 0);
        $this->putJson('/api/v1/site/pc/library', ['games' => [['launcher' => 'cmd', 'key' => '1', 'title' => 'X', 'minutes' => -1]]])->assertUnprocessable()->assertJsonValidationErrors(['games.0.launcher', 'games.0.minutes']);
    }

    public function test_lists_of_different_computers_live_side_by_side(): void
    {
        $me = User::factory()->create();
        $this->withToken(app(ApiTokens::class)->issue($me, 'pc'));
        $url = '/api/v1/site/pc/library';
        [$win, $linux] = ['0f0e0d0c-0b0a-4908-8706-050403020100', '1f0e0d0c-0b0a-4908-8706-050403020100'];
        $cs = ['launcher' => 'steam', 'key' => '730', 'title' => 'Counter-Strike 2', 'minutes' => 60];
        $game = fn (string $launcher, string $title): array => ['launcher' => $launcher, 'key' => $title, 'title' => $title];

        // Стара програма без номера; Linux її список не чіпає, оновлена Windows — забирає собі.
        $this->putJson($url, ['games' => [$cs, $game('ea', 'Стара')]])->assertOk();
        $this->putJson($url, ['games' => [$cs, $game('lutris', 'Quake')], 'device' => $linux, 'name' => 'Ноутбук', 'system' => 'linux'])->assertOk()->assertJsonCount(3, 'games');
        $body = $this->putJson($url, ['games' => [$cs, $game('ea', 'Нова')], 'device' => $win, 'name' => 'Домашній', 'system' => 'win32'])->assertOk()->assertJsonCount(3, 'games')->assertJsonCount(2, 'devices');
        $both = array_values(array_filter((array) $body->json('games'), fn (array $g) => $g['key'] === '730'))[0];
        $this->assertSame(120, $both['minutes']);
        $this->assertEqualsCanonicalizing(['Ноутбук', 'Домашній'], $both['devices']);

        // Гру видалили на Linux — на Windows вона лишилася.
        $this->putJson($url, ['games' => [], 'device' => $linux, 'name' => 'Ноутбук', 'system' => 'linux'])->assertOk()->assertJsonCount(2, 'games');
        $this->putJson($url, ['games' => [], 'device' => 'x'])->assertUnprocessable();

        $this->app['auth']->forgetGuards();
        $other = User::factory()->create();
        $this->withToken(app(ApiTokens::class)->issue($other, 'pc'))->deleteJson("{$url}/{$win}")->assertOk();
        $this->assertDatabaseHas('pc_devices', ['user_id' => $me->id, 'device' => $win]);
        $this->app['auth']->forgetGuards();
        $this->withToken(app(ApiTokens::class)->issue($me, 'pc'))->deleteJson("{$url}/{$win}")->assertOk()->assertJsonCount(0, 'games')->assertJsonCount(1, 'devices');
    }

    public function test_fps_reports_feed_pc_check_by_same_hardware(): void
    {
        Game::query()->create(['slug' => 'cs2', 'name' => 'Counter-Strike 2', 'letter' => 'C', 'category' => 'pc', 'is_published' => true]);
        foreach ([[240, 'NVIDIA GeForce RTX 3060'], [200, 'RTX 3060 Laptop GPU'], [90, 'GTX 1060 6GB']] as [$fps, $gpu]) {
            $user = User::factory()->create();
            $user->mergePref(['pc' => ['cpu' => 'AMD Ryzen 5 5600', 'gpu' => $gpu, 'ram' => 16]]);
            $token = app(ApiTokens::class)->issue($user, 'pc');
            $this->withToken($token)->postJson('/api/v1/site/pc/fps', ['title' => 'Counter-Strike 2', 'avg_fps' => $fps, 'low_fps' => (int) ($fps / 2), 'minutes' => 30])->assertOk()->assertJsonPath('saved', true);
        }
        // Друга сесія того ж дня — зважене середнє.
        $this->withToken($token)->postJson('/api/v1/site/pc/fps', ['title' => 'Counter-Strike 2', 'avg_fps' => 110, 'minutes' => 30])->assertOk()->assertJsonPath('avg_fps', 100);

        $me = User::factory()->create();
        $token = app(ApiTokens::class)->issue($me, 'pc');
        $this->withToken($token)->putJson('/api/v1/site/games/pc', ['cpu' => 'Ryzen 5 5600X', 'gpu' => 'RTX 3060', 'ram' => 16])->assertSuccessful();
        $this->withToken($token)->getJson('/api/v1/site/games/cs2/pc-check')->assertOk()
            ->assertJsonPath('fps.gpu', 'RTX 3060')->assertJsonPath('fps.same.fps', 220)->assertJsonPath('fps.same.people', 2)->assertJsonPath('fps.people', 3);
    }

    public function test_game_focus_mutes_phone_except_close_friends_and_sums_up_after_game(): void
    {
        $me = User::factory()->create();
        $close = User::factory()->create();
        $other = User::factory()->create();
        $this->friends($me, $close);
        $me->mergePref(['close_friends' => [$close->id]]);
        $token = app(ApiTokens::class)->issue($me, 'pc');

        $this->withToken($token)->postJson('/api/v1/site/pc/focus', ['on' => true, 'game' => 'Dota 2'])->assertOk()->assertJsonPath('focus.game', 'Dota 2');
        $me->refresh();
        $focus = app(GameFocus::class);
        $this->assertTrue($me->doNotDisturb());
        $this->assertSame('dnd', $me->forceFill(['last_seen_at' => now()])->presence());
        $this->assertTrue($focus->isClose($me, $close->id));
        $this->assertFalse($focus->isClose($me, $other->id));

        $conversation = Conversation::query()->create(['type' => 'direct']);
        $conversation->participants()->createMany([['user_id' => $me->id], ['user_id' => $other->id]]);
        Message::query()->create(['conversation_id' => $conversation->id, 'user_id' => $other->id, 'body' => 'го в паті']);

        // Телефон може не мовчати, якщо людина так вирішила.
        $this->withToken($token)->putJson('/api/v1/site/pc/focus/settings', ['focus_phone' => false])->assertOk()->assertJsonPath('settings.focus_phone', false);
        $this->assertFalse($me->fresh()?->doNotDisturb());

        $this->withToken($token)->postJson('/api/v1/site/pc/focus', ['on' => false])->assertOk()
            ->assertJsonPath('focus', null)->assertJsonPath('summary.messages', 1)->assertJsonPath('summary.chats', 1)->assertJsonPath('summary.people.0', $other->name);
        $this->assertFalse($me->fresh()?->doNotDisturb());
        $this->withToken($token)->getJson('/api/v1/calls/incoming')->assertOk()->assertJsonPath('focus', false);
    }
}
