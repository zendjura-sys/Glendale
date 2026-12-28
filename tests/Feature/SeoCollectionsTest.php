<?php

namespace Tests\Feature;

use App\Models\Clan;
use App\Models\Family;
use App\Models\Game;
use App\Models\GtaServer;
use App\Models\User;
use App\Support\Modules\ModuleManager;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Каталоги й добірки для пошуковиків: лише справжні записи, текст без JavaScript, карта сайту, приватність. */
class SeoCollectionsTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->owner = User::factory()->create(['first_name' => 'Таємна', 'last_name' => 'Особа']);
    }

    /** @param array<string, mixed> $extra */
    private function server(string $slug, array $extra = []): GtaServer
    {
        return GtaServer::query()->create(['slug' => $slug, 'name' => 'Сервер '.$slug, 'platform' => 'pc', 'multiplayer' => 'ragemp', 'language' => 'uk',
            'status' => GtaServer::STATUS_PUBLISHED, 'origin' => 'seed', 'description' => 'Опис '.$slug, ...$extra]);
    }

    /** @param array<string, mixed> $extra */
    private function family(string $slug, GtaServer $server, array $extra = []): Family
    {
        $family = Family::query()->create(['name' => 'Родина '.$slug, 'slug' => $slug, 'tag' => mb_strtoupper(mb_substr($slug, -4)), 'server_id' => $server->id, 'owner_id' => $this->owner->id, 'description' => 'Опис сім’ї '.$slug]);
        $family->forceFill(['status' => 'active', 'members_count' => 4, 'settings' => ['public' => ['page' => true]], ...$extra])->save();

        return $family;
    }

    private function noindex(string $path): bool
    {
        return str_contains((string) $this->get($path)->assertOk()->getContent(), 'content="noindex');
    }

    public function test_guest_catalogs_show_only_real_records_and_text_without_javascript(): void
    {
        $server = $this->server('alpha');
        $this->server('thin', ['description' => null]);
        $this->server('wait', ['status' => GtaServer::STATUS_PENDING]);
        $this->family('one', $server);

        $this->get('/servers')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('public/directory')->has('directory.items', 1)->where('directory.items.0.href', '/servers/alpha'))
            ->assertSee('<h1>Сервери GTA</h1>', false)
            ->assertSee('<a href="'.url('/servers/alpha').'">Сервер alpha</a>', false)
            ->assertSee('"@type":"CollectionPage"', false);
        $this->get('/families')->assertOk()->assertSee(url('/f/one'), false);
        // Порожній каталог відкривається, але в пошук не йде.
        $this->assertTrue($this->noindex('/clans'));
        $this->assertFalse($this->noindex('/servers'));
        // Порожня картка сервера відкрита, але не для пошуку; на перевірці її немає зовсім.
        $this->assertTrue($this->noindex('/servers/thin'));
        $this->get('/servers/wait')->assertNotFound();
        $this->get('/servers?page=9')->assertNotFound();
    }

    public function test_member_still_gets_the_usual_section_pages(): void
    {
        $server = $this->server('alpha');
        $this->family('one', $server);

        foreach (['/servers' => 'servers/index', '/families' => 'families/index', '/clans' => 'clans/index', '/f/one' => 'families/public'] as $path => $component) {
            $this->actingAs($this->owner)->get($path)->assertOk()->assertInertia(fn (Assert $page) => $page->component($component));
        }
    }

    public function test_collection_gets_an_address_only_with_enough_records(): void
    {
        $servers = array_map(fn (string $s) => $this->server($s), ['alpha', 'beta', 'gamma']);
        $this->server('delta', ['language' => 'pl', 'multiplayer' => 'fivem']);
        foreach (['f1', 'f2', 'f3'] as $slug) {
            $this->family($slug, $servers[0]);
        }
        $this->family('lonely', $servers[1]);
        for ($i = 1; $i <= 6; $i++) {
            Game::query()->create(['slug' => 'g'.$i, 'name' => 'Гра '.$i, 'letter' => '#', 'category' => 'pc', 'is_published' => true, 'platforms' => ['pc'], 'genres' => $i === 1 ? ['Шутер', 'Гонки'] : ['Шутер']]);
        }

        $this->get('/servers/language/uk')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->where('directory.title', 'Українські сервери GTA')->has('directory.items', 3)->has('directory.crumbs', 3))
            ->assertSee('<link rel="canonical" href="'.url('/servers/language/uk').'">', false)
            ->assertSee('"@type":"BreadcrumbList"', false);
        $this->get('/servers/client/ragemp')->assertOk();
        $this->get('/servers/language/pl')->assertNotFound();
        $this->get('/servers/language/xx')->assertNotFound();
        $this->get('/families/server/alpha')->assertOk()->assertInertia(fn (Assert $page) => $page->has('directory.items', 3));
        $this->get('/families/server/beta')->assertNotFound();
        $genre = '/games/genre/shuter';
        $this->get($genre)->assertOk()->assertSee('Ігри жанру', false);
        $this->get('/games/genre/gonky')->assertNotFound();
        // Гра веде на добірку свого жанру, сервер на свої сім’ї.
        $this->get('/games/g1')->assertOk()->assertInertia(fn (Assert $page) => $page->where('genre_links', ['Шутер' => $genre]));
        $this->get('/servers/alpha')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('entity.links.0.title', 'Сім’ї цього сервера')->has('entity.links.0.links', 3));

        $xml = (string) $this->get('/sitemaps/collections.xml')->assertOk()->getContent();
        $this->assertStringContainsString('<loc>'.url($genre).'</loc>', $xml);
        $this->assertStringContainsString('<loc>'.url('/families/server/alpha').'</loc>', $xml);
        $this->assertStringNotContainsString('/families/server/beta', $xml);
    }

    public function test_family_page_for_guests_has_no_people_and_can_be_closed(): void
    {
        $server = $this->server('alpha');
        $family = $this->family('one', $server, ['treasury' => 987654]);
        $this->family('stopped', $server, ['status' => 'suspended']);

        $html = (string) $this->get('/f/one')->assertOk()
            ->assertInertia(fn (Assert $page) => $page->component('public/entity')->where('entity.kind', 'family')->where('entity.title', 'Родина one'))
            ->getContent();
        $this->assertStringContainsString('"@id":"'.url('/f/one').'#family"', $html);
        $this->assertStringContainsString('Опис сім’ї one', $html);
        $this->assertStringNotContainsString('Таємна', $html);
        $this->assertStringNotContainsString('987654', $html);
        $this->get('/f/stopped')->assertNotFound();
        $this->assertStringNotContainsString('/f/stopped', (string) $this->get('/sitemaps/families.xml')->getContent());

        // Лідер ще не відкривав або закрив сторінку: гість іде на вхід, у каталозі й карті сайту її немає.
        $family->forceFill(['settings' => null])->save();
        Cache::flush();
        $this->get('/f/one')->assertRedirect('/login');
        $this->get('/families')->assertOk()->assertInertia(fn (Assert $page) => $page->has('directory.items', 0));
        $this->assertStringNotContainsString('/f/one', (string) $this->get('/sitemaps/families.xml')->getContent());
        // Учасників це не стосується.
        $this->actingAs($this->owner)->get('/f/one')->assertOk();
    }

    public function test_closed_module_closes_pages_collections_and_sitemap(): void
    {
        $server = $this->server('alpha');
        foreach (['f1', 'f2', 'f3'] as $slug) {
            $this->family($slug, $server);
        }
        app(ModuleManager::class)->set('families', false);

        foreach (['/families', '/f/f1', '/families/server/alpha'] as $path) {
            $this->get($path)->assertNotFound();
        }
        $this->assertStringNotContainsString('/f/f1', (string) $this->get('/servers/alpha')->assertOk()->getContent());
        $this->assertStringNotContainsString('families', (string) $this->get('/sitemap.xml')->getContent());
    }

    public function test_filtered_lists_and_closed_profiles_stay_out_of_search(): void
    {
        for ($i = 1; $i <= 40; $i++) {
            Game::query()->create(['slug' => 'g'.$i, 'name' => 'Гра '.$i, 'letter' => '#', 'category' => 'pc', 'is_published' => true, 'platforms' => ['pc'], 'genres' => ['Шутер']]);
        }
        $this->assertFalse($this->noindex('/games'));
        $this->assertFalse($this->noindex('/games?utm_source=ads'));
        $this->assertTrue($this->noindex('/games?genre=Шутер'));
        $this->get('/games?page=2')->assertOk()
            ->assertSee('<link rel="canonical" href="'.url('/games').'?page=2">', false)
            ->assertSee('<title>Каталог ігор, сторінка 2', false);

        User::factory()->create(['username' => 'vidkryta']);
        User::factory()->create(['username' => 'zakryta', 'is_private' => true]);
        User::factory()->create(['username' => 'zamerzla'])->forceFill(['frozen_at' => now()])->save();
        $this->assertFalse($this->noindex('/vidkryta'));
        $this->assertTrue($this->noindex('/zakryta'));
        $this->assertTrue($this->noindex('/zamerzla'));
    }

    public function test_sitemap_index_has_real_dates_and_clans_need_members(): void
    {
        $game = Game::query()->create(['slug' => 'apex', 'name' => 'Apex', 'letter' => 'A', 'category' => 'pc', 'is_published' => true, 'platforms' => ['pc'], 'genres' => ['Шутер']]);
        foreach (['full' => 3, 'empty' => 1] as $slug => $members) {
            Clan::query()->create(['game_id' => $game->id, 'slug' => $slug, 'type' => 'clan', 'name' => $slug, 'tag' => mb_strtoupper($slug), 'owner_id' => $this->owner->id, 'features' => [], 'join_mode' => 'open'])
                ->forceFill(['members_count' => $members, 'updated_at' => '2026-03-04 10:00:00'])->saveQuietly();
        }

        $this->assertMatchesRegularExpression('~sitemaps/clans\.xml</loc>\s*<lastmod>2026-03-04T~', (string) $this->get('/sitemap.xml')->assertOk()->getContent());
        $xml = (string) $this->get('/sitemaps/clans.xml')->getContent();
        $this->assertStringContainsString('/clans/full', $xml);
        $this->assertStringNotContainsString('/clans/empty', $xml);
        $this->get('/sitemaps/clans-2.xml')->assertNotFound();
        $this->assertTrue($this->noindex('/clans/empty'));
    }
}
