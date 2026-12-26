<?php

namespace Tests\Feature;

use App\Models\Movie;
use App\Models\MovieSource;
use App\Models\User;
use App\Services\Cinema\PlayerHealth;
use App\Support\Net\PublicUrl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** Неробочі плеєри показуються останніми, але нічого не видаляється й порядок у базі не міняється. */
class PlayerHealthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->app->instance(PublicUrl::class, new PublicUrl(fn (string $host): array => $host === 'gone.test' ? [] : ($host === 'inside.test' ? ['10.0.0.5'] : ['93.184.216.34'])));
    }

    private function movie(): Movie
    {
        $movie = Movie::query()->create(['slug' => 'dune', 'type' => 'movie', 'title' => 'Дюна', 'is_published' => true, 'synced_at' => now()]);
        foreach ([['kodik', 'https://a.test/1'], ['videoseed', 'https://b.test/2'], ['custom', 'https://c.test/3']] as $i => [$provider, $link]) {
            $movie->sources()->create(['provider' => $provider, 'external_id' => "x{$i}", 'link' => $link, 'position' => $i]);
        }

        return $movie->load('sources');
    }

    public function test_a_dead_player_goes_last_after_repeated_failures_and_comes_back(): void
    {
        $movie = $this->movie();
        $dead = true;
        Http::fake(['a.test/*' => function () use (&$dead) {
            return $dead ? Http::response('<h1>Видео не найдено</h1>') : Http::response('<video></video>');
        }, '*' => Http::response('<video></video>')]);
        $order = $movie->sources->pluck('position', 'id')->all();
        $first = fn (): string => $this->actingAs(User::factory()->create())->get('/cinema/dune')->viewData('page')['props']['players'][0]['provider'];
        $health = app(PlayerHealth::class);

        $health->run();
        $this->assertSame('kodik', $first(), 'Одна невдача — ще не поломка.');
        for ($i = 0; $i < 2; $i++) {
            $this->travel(1)->hours();
            $health->run();
        }
        $this->assertSame('videoseed', $first());
        $this->assertSame(3, MovieSource::query()->count());
        $this->assertSame($order, $movie->sources()->pluck('position', 'id')->all());
        $this->assertSame(['kodik' => 1], $health->summary()['by_provider']);

        $dead = false;
        $this->travel(25)->hours();
        $health->run();
        $this->assertSame('kodik', $first());
    }

    public function test_refusals_and_inner_addresses_do_not_count_as_broken(): void
    {
        $source = $this->movie()->sources->first();
        Http::fake(['*' => Http::response('', 403)]);
        $health = app(PlayerHealth::class);
        $this->assertNull($health->check($source));
        $source->link = 'https://inside.test/x';
        $this->assertNull($health->check($source));
        Http::assertSentCount(1);
        $source->link = 'https://gone.test/x';
        $this->assertFalse($health->check($source));
        $this->assertSame(1, $source->fresh()?->fail_count);
    }

    public function test_three_different_people_can_report_a_player(): void
    {
        $movie = $this->movie();
        $id = $movie->sources->first()?->id;
        $people = User::factory()->count(3)->create();
        foreach ([0, 0, 1] as $i) {
            $this->actingAs($people[$i])->postJson('/cinema/dune/broken', ['source' => $id])->assertOk();
        }
        $this->actingAs($people[0])->get('/cinema/dune')->assertInertia(fn (Assert $p) => $p->where('players.0.provider', 'kodik'));
        $this->actingAs($people[2])->postJson('/cinema/dune/broken', ['source' => $id])->assertOk();
        $this->actingAs($people[0])->get('/cinema/dune')->assertInertia(fn (Assert $p) => $p->where('players.0.provider', 'videoseed')->where('players.2.broken', true));

        // Чужий плеєр через цей фільм не позначити; з часом скарги самі втрачають силу.
        $other = Movie::query()->create(['slug' => 'other', 'type' => 'movie', 'title' => 'Інше', 'is_published' => true]);
        $this->actingAs($people[0])->postJson("/cinema/{$other->slug}/broken", ['source' => $id])->assertNotFound();
        $this->travel(4)->days();
        $this->actingAs($people[0])->get('/cinema/dune')->assertInertia(fn (Assert $p) => $p->where('players.0.provider', 'kodik'));
    }
}
