<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Мета-теги для пошуковиків: назви службових сторінок, noindex, хлібні крихти й карта сайту. */
class SeoMetaTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
    }

    /** @return array<int, array<string, mixed>> */
    private function graph(string $html): array
    {
        preg_match('#<script type="application/ld\+json">\s*(.+?)\s*</script>#s', $html, $m);

        return json_decode($m[1], true)['@graph'];
    }

    public function test_open_pages_get_own_title_and_are_indexable(): void
    {
        $html = $this->get(route('register'))->assertOk()->getContent();
        $this->assertStringContainsString('<meta property="og:title" content="Реєстрація · GameCon">', $html);
        $this->assertStringContainsString('content="index, follow, max-image-preview:large"', $html);

        $this->get(route('legal.pricing'))->assertOk()->assertSee('<meta property="og:title" content="GameCon+ і ціни · GameCon">', false);
    }

    public function test_service_and_error_pages_are_noindex(): void
    {
        $this->get(route('password.request'))->assertOk()->assertSee('<meta name="robots" content="noindex, follow">', false);
        $this->get('/nonexistent-page-xyz')->assertNotFound()->assertSee('<meta name="robots" content="noindex, follow">', false);
        $this->actingAs(User::factory()->create())->get(route('feed'))->assertOk()->assertSee('<meta name="robots" content="noindex, follow">', false);
    }

    public function test_help_article_has_breadcrumbs_and_article_markup(): void
    {
        $this->get('/help')->assertOk()->assertDontSee('кіно, музика');
        $category = $this->getJson('/help')->json('categories.0');
        $article = $category['articles'][0];

        $html = $this->get('/help/'.$category['slug'].'/'.$article['slug'])->assertOk()->getContent();
        $graph = collect($this->graph($html));
        $crumbs = $graph->firstWhere('@type', 'BreadcrumbList');
        $this->assertCount(4, $crumbs['itemListElement']);
        $this->assertSame(url('/help'), $crumbs['itemListElement'][1]['item']);
        $this->assertSame($article['title'], $graph->firstWhere('@type', 'TechArticle')['headline']);
    }

    public function test_open_pages_have_plain_text_without_javascript(): void
    {
        $category = $this->getJson('/help')->json('categories.0');
        $article = $category['articles'][0];
        $this->get('/help/'.$category['slug'])->assertOk()->assertSee('<h1>'.$category['title'].'</h1>', false)->assertSee('/help/'.$category['slug'].'/'.$article['slug'].'">', false);
        $this->get('/help/'.$category['slug'].'/'.$article['slug'])->assertOk()->assertSee('<h1>'.$article['title'].'</h1>', false)->assertDontSee('](/', false);
        $this->get('/terms')->assertOk()->assertSee('id="section-1"', false)->assertSee('seo-static', false);

        $user = User::factory()->create(['username' => 'seo.user', 'about' => 'Граю <b>щодня</b>']);
        $this->get('/seo.user')->assertOk()->assertSee('<p>Граю &lt;b&gt;щодня&lt;/b&gt;</p>', false);
        $user->update(['is_private' => true]);
        $this->get('/seo.user')->assertDontSee('щодня');

        $owner = User::factory()->create();
        $open = Community::query()->create(['owner_id' => $owner->id, 'name' => 'Відкрита', 'slug' => 'vidkryta', 'privacy' => 'open', 'category' => 'games', 'is_listed' => true, 'guest_view' => true]);
        Community::query()->create(['owner_id' => $owner->id, 'name' => 'Лише для своїх', 'slug' => 'svoi', 'privacy' => 'open', 'category' => 'games', 'is_listed' => true, 'guest_view' => false]);
        $html = $this->get('/communities')->assertOk()->getContent();
        $this->assertStringContainsString('/c/vidkryta/guest">', $html);
        $this->assertStringNotContainsString('/c/svoi/guest">', $html);
        $this->assertSame('Відкрита', collect($this->graph($this->get('/c/'.$open->slug.'/guest')->assertOk()->getContent()))->where('@type', 'Organization')->last()['name']);
    }

    public function test_sitemap_lists_public_parts_only(): void
    {
        $index = $this->get('/sitemap.xml')->assertOk()->assertHeader('Content-Type', 'application/xml; charset=UTF-8')->getContent();
        $this->assertStringContainsString(url('/sitemaps/pages.xml'), $index);

        $pages = $this->get('/sitemaps/pages.xml')->assertOk()->getContent();
        $this->assertStringContainsString('<loc>'.url('/developers').'</loc>', $pages);
        $this->assertStringContainsString('<loc>'.url('/help').'</loc>', $pages);
        $this->assertStringNotContainsString('/cinema', $pages);
        $this->assertStringNotContainsString('/help/music', $pages);
        $this->get('/sitemaps/secret.xml')->assertNotFound();
    }

    public function test_robots_txt_points_to_sitemap_and_hides_private_areas(): void
    {
        $robots = (string) file_get_contents(public_path('robots.txt'));
        $this->assertStringContainsString('Sitemap: https://gamecon.online/sitemap.xml', $robots);
        foreach (['/admin', '/settings', '/messages', '/api/', '/forgot-password'] as $path) {
            $this->assertStringContainsString('Disallow: '.$path."\n", $robots);
        }
    }
}
