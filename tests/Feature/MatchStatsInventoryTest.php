<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\User;
use App\Services\Games\Cs2Inventory;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Статистика матчів (Faceit/OpenDota) і вітрина інвентарю CS2 — без мережі, лише Http::fake. */
class MatchStatsInventoryTest extends TestCase
{
    use RefreshDatabase;

    private const STEAM = '76561198000000001';

    private function fakeApis(): void
    {
        Http::fake([
            'open.faceit.com/data/v4/players?*' => Http::response(['player_id' => 'fc-1', 'nickname' => 'neo_fc', 'games' => ['cs2' => ['skill_level' => 8, 'faceit_elo' => 1820]]]),
            'open.faceit.com/data/v4/players/fc-1/stats/cs2' => Http::response(['lifetime' => ['Matches' => '420', 'Win Rate %' => '54', 'Average K/D Ratio' => '1.17']]),
            'open.faceit.com/data/v4/players/fc-1/games/cs2/stats*' => Http::response(['items' => [
                ['stats' => ['Match Id' => '1-abc', 'Result' => '1', 'Map' => 'de_mirage', 'Score' => '13 / 9', 'Kills' => '24', 'Deaths' => '15', 'Assists' => '6', 'K/D Ratio' => '1.6', 'Match Finished At' => 1764300000000]],
                ['stats' => ['Match Id' => '1-def', 'Result' => '0', 'Map' => 'de_nuke', 'Score' => '10 / 13', 'Kills' => '12', 'Deaths' => '18', 'Assists' => '3', 'K/D Ratio' => '0.67']],
            ]]),
            'api.opendota.com/api/players/*/wl' => Http::response(['win' => 60, 'lose' => 40]),
            'api.opendota.com/api/players/*/recentMatches' => Http::response([
                ['match_id' => 777, 'player_slot' => 1, 'radiant_win' => true, 'hero_id' => 1, 'kills' => 9, 'deaths' => 3, 'assists' => 12, 'start_time' => 1764300000],
            ]),
            'api.opendota.com/api/players/*' => Http::response(['profile' => ['personaname' => 'Neo'], 'rank_tier' => 54]),
            'api.opendota.com/api/heroes' => Http::response([['id' => 1, 'localized_name' => 'Anti-Mage']]),
            'steamcommunity.com/inventory/*' => Http::response([
                'assets' => [
                    ['classid' => '1', 'instanceid' => '0', 'amount' => '1'],
                    ['classid' => '2', 'instanceid' => '0', 'amount' => '1'],
                    ['classid' => '2', 'instanceid' => '0', 'amount' => '1'],
                ],
                'descriptions' => [
                    ['classid' => '1', 'instanceid' => '0', 'market_hash_name' => 'AK-47 | Redline (Field-Tested)', 'name' => 'AK-47 | Redline', 'type' => 'Classified Rifle', 'icon_url' => 'abc', 'marketable' => 1,
                        'tags' => [['category' => 'Rarity', 'internal_name' => 'Rarity_Legendary_Weapon', 'localized_tag_name' => 'Засекречене', 'color' => 'd32ce6']]],
                    ['classid' => '2', 'instanceid' => '0', 'market_hash_name' => 'Recoil Case', 'name' => 'Recoil Case', 'type' => 'Base Grade Container', 'marketable' => 1, 'tags' => []],
                ],
            ]),
            'steamcommunity.com/market/priceoverview/*' => function ($request) {
                return str_contains(urldecode((string) $request->url()), 'Redline')
                    ? Http::response(['success' => true, 'lowest_price' => '1 234,50₴'])
                    : Http::response(['success' => true, 'lowest_price' => '20,00₴']);
            },
        ]);
    }

    public function test_dota_works_without_key_and_cs2_needs_faceit_key(): void
    {
        $this->fakeApis();
        User::factory()->create(['username' => 'neo', 'steam_id' => self::STEAM]);
        $viewer = User::factory()->create();

        $this->getJson('/u/neo/matches')->assertUnauthorized();
        $this->actingAs($viewer)->getJson('/u/neo/matches')->assertOk()
            ->assertJsonPath('faceit', false)->assertJsonPath('cs2', null)
            ->assertJsonPath('dota.rank', 'Legend 4')->assertJsonPath('dota.win_rate', 60)
            ->assertJsonPath('dota.matches.0.hero', 'Anti-Mage')->assertJsonPath('dota.matches.0.win', true);
        Http::assertNotSent(fn ($request) => str_contains($request->url(), 'faceit.com'));

        app(SiteSettings::class)->putSecret('faceit_api_key', 'test-faceit-key-not-real-000');
        cache()->flush();
        $this->actingAs($viewer)->getJson('/u/neo/matches')->assertOk()
            ->assertJsonPath('faceit', true)->assertJsonPath('cs2.level', 8)->assertJsonPath('cs2.elo', 1820)
            ->assertJsonPath('cs2.kd', 1.17)->assertJsonPath('cs2.win_rate', 54)
            ->assertJsonPath('cs2.matches.0.map', 'de_mirage')->assertJsonPath('cs2.matches.0.win', true)
            ->assertJsonPath('cs2.matches.1.win', false);
        Http::assertSent(fn ($request) => $request->hasHeader('Authorization', 'Bearer test-faceit-key-not-real-000'));

        // Повторний запит — з кешу, без нових звернень до сервісів.
        $sent = count(Http::recorded());
        $this->actingAs($viewer)->getJson('/u/neo/matches')->assertOk();
        $this->assertCount($sent, Http::recorded());

        $this->actingAs($viewer)->withHeader('X-Inertia-Partial-Component', 'profile/show')->get('/neo')
            ->assertInertia(fn (Assert $page) => $page->where('matchStats', true)->where('cs2Inventory', true));
    }

    public function test_share_match_creates_post_and_compare_with_friend(): void
    {
        $this->fakeApis();
        app(SiteSettings::class)->putSecret('faceit_api_key', 'test-faceit-key-not-real-000');
        $neo = User::factory()->create(['username' => 'neo', 'steam_id' => self::STEAM]);
        $trinity = User::factory()->create(['username' => 'trinity', 'steam_id' => '76561198000000002']);
        $nobody = User::factory()->create(['username' => 'nobody']);

        $this->actingAs($neo)->postJson('/matches/share', ['game' => 'cs2', 'match_id' => 'nope'])->assertNotFound();
        $this->actingAs($nobody)->postJson('/matches/share', ['game' => 'cs2', 'match_id' => '1-abc'])->assertStatus(422);
        $this->actingAs($neo)->postJson('/matches/share', ['game' => 'cs2', 'match_id' => '1-abc', 'body' => 'Ейс на Міражі'])->assertCreated();

        $post = Post::query()->latest('id')->firstOrFail();
        $this->assertSame($neo->id, $post->author_id);
        $this->assertSame('match', $post->card['kind']);
        $this->assertSame('Матч CS2', $post->card['hint']);
        $this->assertStringContainsString('de_mirage', $post->card['title']);
        $this->assertStringContainsString('24/15/6', $post->card['title']);

        $this->actingAs($trinity)->getJson('/u/neo/matches/compare')->assertOk()
            ->assertJsonPath('me.cs2.elo', 1820)->assertJsonPath('them.dota.win_rate', 60);
        $this->actingAs($neo)->getJson('/u/neo/matches/compare')->assertStatus(422);
        $this->actingAs($nobody)->getJson('/u/neo/matches/compare')->assertStatus(422);
    }

    public function test_inventory_showcase_prices_and_privacy(): void
    {
        $this->fakeApis();
        $neo = User::factory()->create(['username' => 'neo', 'steam_id' => self::STEAM]);
        $viewer = User::factory()->create();

        $this->actingAs($viewer)->getJson('/u/neo/inventory')->assertOk()
            ->assertJsonPath('inventory.count', 3)
            ->assertJsonPath('inventory.items.0.name', 'AK-47 | Redline')
            ->assertJsonPath('inventory.items.0.price', 1234.5)
            ->assertJsonPath('inventory.items.0.rarity', 'Засекречене')
            ->assertJsonPath('inventory.items.1.count', 2)
            ->assertJsonPath('inventory.total', 1274.5)
            ->assertJsonPath('own', false);

        // Ціни кешуються: повторний показ не питає Steam Market.
        $this->actingAs($viewer)->getJson('/u/neo/inventory')->assertOk();
        Http::assertSentCount(3);

        $this->actingAs($neo)->putJson('/settings/inventory', ['hidden' => true])->assertOk();
        $this->assertTrue(Cs2Inventory::hidden($neo->fresh()));
        $this->actingAs($viewer)->getJson('/u/neo/inventory')->assertNotFound();
        $this->actingAs($neo)->getJson('/u/neo/inventory')->assertOk()->assertJsonPath('hidden', true)->assertJsonPath('own', true);
        $this->actingAs($viewer)->withHeader('X-Inertia-Partial-Component', 'profile/show')->get('/neo')
            ->assertInertia(fn (Assert $page) => $page->where('cs2Inventory', false));
    }

    public function test_price_parser(): void
    {
        $this->assertSame(1234.5, Cs2Inventory::parsePrice('1 234,50₴'));
        $this->assertSame(3.07, Cs2Inventory::parsePrice('$3.07'));
        $this->assertNull(Cs2Inventory::parsePrice('—'));
    }

    public function test_hidden_without_plugin_or_steam(): void
    {
        User::factory()->create(['username' => 'neo']);
        $viewer = User::factory()->create();
        $this->actingAs($viewer)->withHeader('X-Inertia-Partial-Component', 'profile/show')->get('/neo')
            ->assertInertia(fn (Assert $page) => $page->where('matchStats', false)->where('cs2Inventory', false));

        app(Plugins::class)->set('match_stats', false);
        app(Plugins::class)->set('cs2_inventory', false);
        $this->actingAs($viewer)->getJson('/u/neo/matches')->assertNotFound();
        $this->actingAs($viewer)->getJson('/u/neo/inventory')->assertNotFound();
    }
}
