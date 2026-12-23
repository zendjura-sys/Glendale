<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Search\SiteSearch;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

/** №233: глобальний пошук — усі розділи разом, записи з урахуванням видимості, розкладка. */
class GlobalSearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_layout_is_swapped_both_ways(): void
    {
        $this->assertSame('привіт', SiteSearch::swapLayout('ghbdsn'));
        $this->assertSame('gamecon', SiteSearch::swapLayout('пфьусщт'));
        $this->assertNull(SiteSearch::swapLayout('мікс mix'));
    }

    public function test_posts_are_found_only_when_visible(): void
    {
        $author = User::factory()->create();
        $viewer = User::factory()->create(['username' => 'viewer']);
        Post::query()->create(['author_id' => $author->id, 'wall_type' => 'user', 'wall_id' => $author->id, 'body' => 'Шукаю тіммейтів у Valorant на вечір', 'visibility' => Post::VISIBILITY_PUBLIC]);
        Post::query()->create(['author_id' => $author->id, 'wall_type' => 'user', 'wall_id' => $author->id, 'body' => 'Таємний Valorant лише для друзів', 'visibility' => Post::VISIBILITY_FRIENDS]);

        $this->actingAs($viewer)->getJson('/search?q=Valorant&type=post')->assertOk()
            ->assertJsonCount(1, 'hits')
            ->assertJsonPath('hits.0.kind', 'post')
            ->assertJsonPath('hits.0.href', '/posts/'.Post::query()->where('visibility', 'public')->value('id'));
    }

    public function test_assisted_search_uses_only_the_term_and_preserves_visibility(): void
    {
        $author = User::factory()->create();
        $viewer = User::factory()->create();
        foreach ([Post::VISIBILITY_PUBLIC, Post::VISIBILITY_FRIENDS] as $visibility) {
            Post::query()->create(['author_id' => $author->id, 'wall_type' => 'user', 'wall_id' => $author->id, 'body' => 'Valorant '.$visibility, 'visibility' => $visibility]);
        }
        app(SiteSettings::class)->putSecret('ai_key', 'sk-ant-test-key');
        Http::fake(['api.anthropic.com/*' => Http::response(['content' => [['type' => 'text', 'text' => 'Valorant']], 'stop_reason' => 'end_turn'])]);
        $this->withToken(app(ApiTokens::class)->issue($viewer, 'android'))->postJson('/api/v1/site/search/assisted', ['q' => 'Знайди дописи про Valorant'])
            ->assertOk()->assertJsonPath('term', 'Valorant')->assertJsonCount(1, 'hits')->assertJsonPath('hits.0.kind', 'post');
        Http::assertSent(function ($request) {
            $prompt = json_encode($request->data(), JSON_UNESCAPED_UNICODE) ?: '';

            return str_contains($prompt, 'Українського правопису') && ! str_contains($prompt, 'Valorant friends');
        });
    }

    public function test_search_page_lists_all_sections_at_once(): void
    {
        $viewer = User::factory()->create(['username' => 'viewer', 'first_name' => 'Віра']);
        User::factory()->create(['username' => 'valorant_fan', 'first_name' => 'Олег']);
        $author = User::factory()->create();
        Post::query()->create(['author_id' => $author->id, 'wall_type' => 'user', 'wall_id' => $author->id, 'body' => 'Хто в valorant сьогодні?', 'visibility' => Post::VISIBILITY_PUBLIC]);

        $this->actingAs($viewer)->get('/search?q=valorant')->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->component('search/index')
                ->where('kinds', ['user', 'post'])
                ->where('type', null)
                ->has('hits', 2));
    }

    public function test_search_understands_cases_nicknames_transliteration_and_typos(): void
    {
        foreach (['Minecraft', 'Counter-Strike 2', 'Grand Theft Auto V', 'Valorant', 'Гвинт'] as $i => $name) {
            Game::query()->create(['name' => $name, 'slug' => 'g'.$i, 'letter' => mb_substr($name, 0, 1), 'category' => 'game', 'is_published' => true, 'popularity' => 100 - $i]);
        }
        User::factory()->create(['username' => 'petrenko', 'name' => 'Олена Петренко', 'first_name' => 'Олена', 'last_name' => 'Петренко']);
        $titles = fn (string $q) => array_column(app(SiteSearch::class)->search($q)['hits'], 'title');

        $this->assertSame(['Minecraft'], $titles('майнкрафт'));
        $this->assertSame(['Minecraft'], $titles('minecaft'), 'пропущена буква');
        $this->assertSame(['Valorant'], $titles('valroant'), 'переставлені букви');
        $this->assertSame(['Valorant'], $titles('vallorant'), 'зайва буква');
        $this->assertContains('Counter-Strike 2', $titles('кс'));
        $this->assertContains('Grand Theft Auto V', $titles('гта'));
        $this->assertContains('Олена Петренко', $titles('олени'), 'відмінок');
        $this->assertContains('Олена Петренко', $titles('петренко олена'), 'слова в іншому порядку');
        $this->assertContains('Гвинт', $titles('hvynt'), 'латиницею');
        $this->assertTrue(app(SiteSearch::class)->search('vallorant')['near']);
        $this->assertFalse(app(SiteSearch::class)->search('valorant')['near']);
        $this->assertSame([], $titles('зовсімніщотаке'));
        $this->assertSame([], $titles('%%%'));
    }

    public function test_catalog_search_uses_the_same_rules(): void
    {
        Game::query()->create(['name' => 'Minecraft', 'slug' => 'minecraft', 'letter' => 'M', 'category' => 'game', 'is_published' => true, 'popularity' => 5]);
        $this->actingAs(User::factory()->create())->get('/games?q=minecarft')->assertOk()
            ->assertSee('Minecraft');
    }
}
