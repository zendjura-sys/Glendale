<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Help\HelpCatalog;
use App\Support\Help\HelpFeatures;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Довідка описує кожну функцію сайту, а в статтях є знімки. */
class HelpCoverageTest extends TestCase
{
    use RefreshDatabase;

    /** Статті, де показувати нічого: файли, правила й дані без свого екрана. */
    private const WITHOUT_SHOT = [];

    public function test_every_plugin_has_a_line_in_help(): void
    {
        $lines = HelpFeatures::articles();
        $keys = array_column((array) config('plugins'), 'key');

        $this->assertSame([], array_values(array_diff($keys, array_keys($lines))), 'Додайте рядок у HelpFeatures::LINES');
        $this->assertSame([], array_values(array_diff(array_keys($lines), $keys)), 'Такої функції вже немає');

        $articles = [];
        foreach (HelpCatalog::all() as $category) {
            foreach ($category['articles'] as $article) {
                $articles[] = $category['slug'].'/'.$article['slug'];
            }
        }
        $this->assertSame([], array_values(array_diff($lines, $articles)), 'Немає такої статті');
    }

    public function test_line_goes_away_with_the_feature(): void
    {
        $this->actingAs(User::factory()->create());
        $line = HelpFeatures::LINES['friends/chat-streaks']['chat_games'];
        $this->assertStringContainsString($line, $this->article('friends', 'chat-streaks'));

        app(Plugins::class)->set('chat_games', false);
        $this->assertStringNotContainsString($line, $this->article('friends', 'chat-streaks'));
    }

    public function test_every_article_is_illustrated(): void
    {
        $bare = [];
        foreach (HelpCatalog::all() as $category) {
            foreach ($category['articles'] as $article) {
                if (! in_array('shot', array_column($article['blocks'], 'type'), true)) {
                    $bare[] = $category['slug'].'/'.$article['slug'];
                }
            }
        }
        $this->assertSame(self::WITHOUT_SHOT, $bare);
    }

    private function article(string $category, string $slug): string
    {
        $found = app(HelpCatalog::class)->article($category, $slug);
        $this->assertNotNull($found);

        return (string) json_encode($found[1]['blocks'], JSON_UNESCAPED_UNICODE);
    }
}
