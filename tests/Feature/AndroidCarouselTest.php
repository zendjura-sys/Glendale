<?php

namespace Tests\Feature;

use App\Models\Article;
use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\AndroidCarousel;
use App\Support\AndroidIcon;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AndroidCarouselTest extends TestCase
{
    use RefreshDatabase;

    public function test_carousel_enforces_admin_order_and_account_permissions(): void
    {
        $url = '/admin/android/carousel';
        $cards = ['music', 'tournaments', 'families', 'ready', 'games'];
        $this->actingAs(User::factory()->create())->putJson($url, compact('cards'))->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => 'admin']));
        foreach ([['cinema'], ['games', 'games'], ['https://example.org']] as $bad) {
            $this->putJson($url, ['cards' => $bad])->assertUnprocessable();
        }
        $this->put($url, compact('cards'))->assertRedirect();
        $this->assertSame($cards, AndroidCarousel::selected());
        $this->assertSame(['music', 'games'], AndroidCarousel::visible(['games', 'music', 'servers'], []));
        $this->assertSame(['tournaments', 'ready', 'games'], AndroidCarousel::visible(['games', 'servers'], ['ready_to_play' => true, 'server_tournaments' => true]));
        $this->put($url, ['cards' => ['photos', 'duels', 'games/news', 'articles', 'cards', 'starred', 'saved']])->assertRedirect();
        $this->assertSame(['photos', 'duels', 'articles', 'saved'], AndroidCarousel::visible(['photos', 'articles'], ['duels' => true]));
        $this->assertSame(['games/news', 'cards', 'starred', 'saved'], AndroidCarousel::visible(['messages', 'quests'], ['steam_patch_news' => true]));
        $this->put($url, ['cards' => []])->assertRedirect();
        $this->assertSame([], AndroidCarousel::selected());
    }

    public function test_admin_picks_one_app_icon_for_everyone(): void
    {
        $url = '/admin/android/icon';
        $user = User::factory()->create();
        $this->actingAs($user)->putJson($url, ['icon' => 'mono'])->assertForbidden();
        $admin = User::factory()->admin()->create();
        $this->actingAs($admin)->putJson($url, ['icon' => 'custom'])->assertUnprocessable();
        $me = fn () => $this->withToken(app(ApiTokens::class)->issue($user))->getJson('/api/v1/me')->assertOk();
        $me()->assertJsonPath('user.android_icon', 'neon');
        $this->actingAs($admin, 'web')->put($url, ['icon' => 'festive'])->assertRedirect();
        $me()->assertJsonPath('user.android_icon', 'festive');
        foreach (array_keys(AndroidIcon::ICONS) as $icon) {
            $this->assertFileExists(public_path("images/app-icons/$icon.webp"));
        }
    }

    public function test_separate_posters_respect_publication_and_admin_role(): void
    {
        Storage::fake('public');
        $author = User::factory()->create();
        $admin = User::factory()->admin()->create();
        $data = ['title' => 'Новий сезон', 'body' => str_repeat('Текст ', 20), 'publish' => true];
        foreach ([$author, $admin] as $user) {
            $this->actingAs($user)->post('/articles', $data + [
                'carousel_poster' => UploadedFile::fake()->image('poster.jpg', 880, 400),
            ])->assertRedirect();
        }
        $article = Article::query()->where('user_id', $author->id)->sole();
        $this->assertNull($article->cover_path);
        $this->assertNotNull($article->carousel_poster_path);
        Storage::disk('public')->assertExists($article->carousel_poster_path);
        $cards = AndroidCarousel::articles(['articles', 'news']);
        $this->assertSame($article->slug, $cards['articles']['slug']);
        $this->assertNotSame($article->slug, $cards['news']['slug']);
        $this->actingAs($admin)->post('/articles', ['title' => 'Остання новина'] + $data)->assertRedirect();
        $latest = AndroidCarousel::articles(['news'])['news'];
        $this->assertSame('Остання новина', $latest['title']);
        $this->assertNull($latest['poster']);
        $article->update(['is_published' => false]);
        $this->assertSame([], AndroidCarousel::articles(['articles']));
    }

    public function test_feed_uses_only_visible_posts_with_a_separate_poster(): void
    {
        Storage::fake('public');
        $user = User::factory()->create();
        app(SiteSettings::class)->put(['android_carousel' => ['posts']]);
        $this->actingAs($user)->post('/posts', [
            'body' => 'Зустріч', 'visibility' => 'public',
            'carousel_poster' => UploadedFile::fake()->image('poster.png', 880, 400),
        ])->assertRedirect();
        $post = Post::query()->where('author_id', $user->id)->sole();
        $this->assertSame(0, $post->attachments()->count());
        $this->withToken(app(ApiTokens::class)->issue($user, 'android'));
        $this->getJson('/api/v1/feed?tab=discover')->assertOk()->assertJsonPath('android_highlights.posts.id', $post->id);
        $post->update(['spoiler' => true]);
        $this->getJson('/api/v1/feed?tab=discover')->assertOk()->assertJsonMissingPath('android_highlights.posts');
    }

    public function test_android_settings_are_restricted_and_do_not_overwrite_other_store_links(): void
    {
        $this->actingAs(User::factory()->create())->get('/admin/android')->assertForbidden();
        $this->actingAs(User::factory()->admin()->create())->get('/admin/android')->assertOk()->assertInertia(fn ($page) => $page->component('admin/android')->has('providers', 2)->has('cards', count(AndroidCarousel::CARDS)));
        $url = '/admin/design/app-links';
        $this->put($url, ['scope' => 'other', 'windows' => 'https://example.org/pc'])->assertRedirect();
        $this->put($url, ['scope' => 'android', 'apk' => 'https://example.org/a', 'windows' => 'https://example.org/other'])->assertRedirect();
        $settings = app(SiteSettings::class);
        $this->assertSame('https://example.org/pc', $settings->appLinks()['windows']);
        $this->put($url, ['scope' => 'other', 'windows' => null])->assertRedirect();
        $this->assertSame(['apk' => 'https://example.org/a'], $settings->appLinks());
    }
}
