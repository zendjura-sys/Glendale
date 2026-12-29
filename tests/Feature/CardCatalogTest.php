<?php

namespace Tests\Feature;

use App\Models\CardCharacter;
use App\Models\Game;
use App\Models\Movie;
use App\Models\User;
use App\Services\Cards\CardCatalog;
use App\Services\Cards\CardCollection;
use App\Services\Cards\CardDrops;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class CardCatalogTest extends TestCase
{
    use RefreshDatabase;

    private function movie(string $slug, string $type = 'anime'): Movie
    {
        return Movie::query()->create(['slug' => $slug, 'title' => 'Тайтл '.$slug, 'type' => $type, 'is_published' => true]);
    }

    private function hero(Movie $movie, string $name, array $extra = []): CardCharacter
    {
        return CardCharacter::query()->create(['movie_id' => $movie->id, 'source' => 'manual', 'source_id' => $name, 'name' => $name, 'role' => 'main', 'popularity' => 100, ...$extra]);
    }

    public function test_album_pages_filters_and_actions(): void
    {
        $game = Game::query()->create(['slug' => 'nova', 'name' => 'Nova', 'letter' => 'N', 'category' => 'pc', 'is_published' => true, 'genres' => ['Шутери']]);
        $movie = $this->movie('a');
        $rare = $this->hero($movie, 'Рідкісний', ['manual_rank' => 'SSS']);
        $plain = $this->hero($movie, 'Звичайний', ['manual_rank' => 'N']);
        // Персонаж гри: його номер — не номер гри (раніше картка записувалась із хибною грою).
        $pilot = CardCharacter::query()->create(['game_id' => $game->id, 'source' => 'ai', 'source_id' => 'p', 'name' => 'Пілот', 'role' => 'main', 'popularity' => 5, 'manual_rank' => 'A']);
        DB::table('card_themes')->insert(['card_key' => 'c'.$rare->id, 'theme' => 'Фентезі', 'created_at' => now(), 'updated_at' => now()]);
        [$user, $friend] = User::factory()->count(2)->create();
        $cards = app(CardCollection::class);

        $this->assertSame(['SSS', 'N', 'A'], array_map(fn ($c) => app(CardCatalog::class)->find('c'.$c->id)['rarity'], [$rare, $plain, $pilot]));
        $this->assertSame('U', app(CardCatalog::class)->find('g'.$game->id)['rarity']);

        foreach (['c'.$rare->id, 'c'.$plain->id, 'c'.$plain->id, 'c'.$plain->id, 'c'.$pilot->id] as $key) {
            $cards->give($user, app(CardCatalog::class)->find($key));
        }
        $this->assertDatabaseHas('user_cards', ['card_key' => 'c'.$pilot->id, 'game_id' => $game->id]);

        $this->actingAs($user)->get('/cards')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
            ->has('cards', 4)->where('next', null)->where('total', 4)->where('owned', 3)->where('duplicates', 2)
            ->where('top.0.key', 'c'.$rare->id)->where('kinds', ['game', 'anime'])
            ->where('collections.0.name', 'Фентезі')->where('collections.0.owned', 1)->where('collections.0.cover.copies', 1)
            ->where('sets.0', ['kind' => 'anime', 'name' => 'Тайтл a', 'total' => 2, 'owned' => 2]));

        $first = $this->getJson('/cards/list?limit=3')->assertOk()->assertJsonCount(3, 'cards');
        $rest = $this->getJson('/cards/list?limit=3&after='.$first->json('next'))->assertOk()->assertJsonPath('next', null);
        $this->assertCount(4, array_unique([...array_column($first->json('cards'), 'key'), ...array_column($rest->json('cards'), 'key')]));
        $this->getJson('/cards/list?have=missing')->assertJsonCount(1, 'cards')->assertJsonPath('cards.0.key', 'g'.$game->id);
        $this->getJson('/cards/list?have=owned&kind=anime&theme='.urlencode('Фентезі'))->assertJsonCount(1, 'cards')->assertJsonPath('cards.0.copies', 1);
        $this->getJson('/cards/list?limit=100000')->assertUnprocessable();

        $cards->gift($user, 'c'.$plain->id, $friend);
        $this->assertSame($cards->dust('N'), $cards->dustDuplicates($user));
        $this->assertSame(['c'.$rare->id, 'c'.$pilot->id, 'c'.$plain->id], array_column($cards->showcase($user)['cards'], 'key'));
        $cards->toggleShowcase($user, 'c'.$plain->id);
        $this->assertSame('c'.$plain->id, $cards->showcase($user)['cards'][0]['key']);
        $this->assertSame(4, $cards->showcase($user)['total']);
    }

    public function test_drops_draw_from_the_title_and_packs_from_everything(): void
    {
        $movie = $this->movie('a');
        $own = $this->hero($movie, 'Свій', ['manual_rank' => 'U']);
        $this->hero($this->movie('b'), 'Чужий', ['manual_rank' => 'N']);
        $empty = $this->movie('c');
        $user = User::factory()->create();
        $drops = app(CardDrops::class);
        $drops->watched($user, $movie);
        $drops->watched($user, $empty);
        [$second, $first] = $drops->pending($user);

        $this->assertSame('c'.$own->id, $drops->open($user, $first['id'], 0)['key']);
        $this->assertContains($drops->open($user, $second['id'], 0)['name'], ['Свій', 'Чужий']);
        $this->assertCount(CardCollection::PACK_SIZE, app(CardCollection::class)->openPack($user));
    }

    public function test_staff_changes_show_at_once_and_removed_cards_leave_the_catalog(): void
    {
        $movie = $this->movie('a');
        [$a, $b] = [$this->hero($movie, 'Перший'), $this->hero($movie, 'Другий')];
        $catalog = app(CardCatalog::class);
        $catalog->rebuild();

        $a->update(['manual_rank' => 'EX']);
        $catalog->applied($a);
        $this->assertSame('EX', $catalog->find('c'.$a->id)['rarity']);
        $b->update(['is_hidden' => true]);
        $catalog->applied($b);
        $this->assertNull($catalog->find('c'.$b->id));
        $this->assertSame(1, $catalog->summary()['total']);

        $movie->update(['is_published' => false]);
        $catalog->rebuild();
        $this->assertSame(0, DB::table('card_catalog')->count());
    }

    /** Робочий сайт падав саме тут: каталог збирався в пам'яті й ішов у Redis шматком на 87 МБ. */
    public function test_thousands_of_characters_do_not_load_into_memory(): void
    {
        $movie = $this->movie('a');
        foreach (array_chunk(range(1, 20000), 1000) as $chunk) {
            DB::table('card_characters')->insert(array_map(fn (int $i) => ['movie_id' => $movie->id, 'source' => 'tmdb', 'source_id' => (string) $i, 'name' => 'Персонаж '.$i, 'image_url' => 'https://example.test/'.str_repeat('x', 80).$i, 'popularity' => $i % 100, 'created_at' => now(), 'updated_at' => now()], $chunk));
        }
        $user = User::factory()->create();
        $catalog = app(CardCatalog::class);
        gc_collect_cycles();
        memory_reset_peak_usage();
        $before = memory_get_usage();
        $catalog->rebuild();
        $this->assertLessThan(20 * 1024 * 1024, memory_get_peak_usage() - $before);
        $this->assertSame(20000, DB::table('card_catalog')->count());

        memory_reset_peak_usage();
        $before = memory_get_usage();
        $album = app(CardCollection::class)->album($user);
        $this->assertCount(CardCollection::PAGE, $album['cards']);
        $this->assertLessThan(3 * 1024 * 1024, memory_get_peak_usage() - $before);
    }
}
