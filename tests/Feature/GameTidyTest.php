<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\User;
use App\Services\Games\GameTidy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GameTidyTest extends TestCase
{
    use RefreshDatabase;

    private function game(string $slug, string $name, array $extra = []): Game
    {
        return Game::query()->create(['slug' => $slug, 'name' => $name, 'letter' => Game::letterOf($name), 'category' => 'pc', 'popularity' => 1, ...$extra]);
    }

    public function test_duplicates_merge_without_losing_what_people_added(): void
    {
        $main = $this->game('pubg-battlegrounds', 'PUBG: BATTLEGROUNDS', ['igdb_id' => 7, 'released' => '2017-12-20', 'genres' => ['Шутер']]);
        $copy = $this->game('pubg', 'PUBG Battlegrounds™', ['rawg_id' => 9, 'cover' => 'https://x.test/c.jpg', 'links' => [['store' => 'steam', 'url' => 'https://store.steampowered.com/app/578080/']]]);
        $old = $this->game('nfs-1994', 'Need for Speed', ['released' => '1994-01-01', 'igdb_id' => 1]);
        $new = $this->game('nfs-2015', 'Need for Speed', ['released' => '2015-01-01', 'rawg_id' => 2]);
        [$both, $one] = User::factory()->count(2)->create();
        foreach ([[$both, $main, 5], [$both, $copy, 1], [$one, $copy, 4]] as [$user, $game, $stars]) {
            DB::table('game_ratings')->insert(['user_id' => $user->id, 'game_id' => $game->id, 'score' => $stars, 'created_at' => now(), 'updated_at' => now()]);
        }
        DB::table('follows')->insert(['user_id' => $one->id, 'kind' => 'game', 'subject_id' => $copy->id, 'created_at' => now()]);

        $this->assertSame(1, app(GameTidy::class)->merge());

        $main->refresh();
        $this->assertSame([9, 'https://x.test/c.jpg', 'steam'], [$main->rawg_id, $main->cover, $main->links[0]['store']]);
        $this->assertSame(2, DB::table('game_ratings')->where('game_id', $main->id)->count());
        $this->assertSame(1, DB::table('game_ratings')->where('game_id', $copy->id)->count(), 'Друга оцінка тієї самої людини лишається в базі');
        $this->assertSame($main->id, (int) DB::table('follows')->value('subject_id'));
        $this->assertNull($old->fresh()->merged_into_id);
        $this->assertNull($new->fresh()->merged_into_id);
        $this->actingAs($one)->get('/games/pubg')->assertRedirect('/games/pubg-battlegrounds');
        $this->actingAs($one)->getJson('/games/pubg')->assertJsonPath('game.slug', 'pubg-battlegrounds');
        $this->assertSame(0, app(GameTidy::class)->merge());
    }

    public function test_missing_facts_come_from_steam_and_existing_ones_stay(): void
    {
        Http::preventStrayRequests();
        Http::fake(['store.steampowered.com/*' => Http::response(['10' => ['success' => true, 'data' => [
            'short_description' => 'Командний шутер для своїх &amp; чужих.', 'header_image' => 'https://cdn.test/h.jpg?t=1', 'genres' => [['id' => '1', 'description' => 'Бойовики'], ['id' => '37', 'description' => 'Безкоштовні']],
        ]]])]);
        $link = ['links' => [['store' => 'steam', 'url' => 'https://store.steampowered.com/app/10/']]];
        $empty = $this->game('a', 'A', $link);
        $full = $this->game('b', 'B', [...$link, 'cover' => 'https://own.test/x.jpg', 'genres' => ['MOBA'], 'details' => ['summary' => 'Own']]);

        $this->assertSame(['checked' => 2, 'filled' => 2], app(GameTidy::class)->fill(10, 0));

        $empty->refresh();
        $this->assertSame(['Командний шутер для своїх & чужих.', 'https://cdn.test/h.jpg', ['Екшн']], [$empty->details['summary_uk'], $empty->cover, $empty->genres]);
        $full->refresh();
        $this->assertSame(['https://own.test/x.jpg', ['MOBA'], 'Own'], [$full->cover, $full->genres, $full->details['summary']]);
        $this->actingAs(User::factory()->create())->getJson('/games/b')->assertJsonPath('game.details.summary', 'Командний шутер для своїх & чужих.');
        $this->assertSame(0, app(GameTidy::class)->fill(10, 0)['checked']);
    }

    public function test_steam_limit_stops_the_run_and_leaves_games_for_later(): void
    {
        Http::fake(['store.steampowered.com/*' => Http::response(null, 429)]);
        $game = $this->game('a', 'A', ['links' => [['store' => 'steam', 'url' => 'https://store.steampowered.com/app/10/']]]);
        app(GameTidy::class)->fill(10, 0);
        $this->assertNull($game->fresh()->filled_at);
    }

    public function test_admin_sees_gaps_and_tidies(): void
    {
        Http::fake();
        $this->game('a', 'Action One', ['genres' => ['Action', 'Екшн']]);
        $admin = User::factory()->create(['role' => 'admin']);
        $this->actingAs($admin)->get('/admin/games')->assertOk();
        $this->actingAs($admin)->post('/admin/games/tidy')->assertRedirect();
        $this->assertSame(['Екшн'], Game::query()->first()->genres);
    }
}
