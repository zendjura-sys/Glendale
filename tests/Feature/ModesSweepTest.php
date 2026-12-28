<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * Прохід по всіх режимах: людина в кожному режимі (і зі своїм набором) відкриває кожну сторінку сайту
 * й кожен маршрут моста застосунку без параметрів. Ніде не має бути 500, а розділ, що є в режимі,
 * не має казати «схований» чи «не знайдено».
 */
class ModesSweepTest extends TestCase
{
    use RefreshDatabase;

    /** Дії, а не сторінки: вихід, завантаження архівів, редиректи на сторонні сервіси. */
    /** Сторінки, яким потрібен параметр запиту чи дані (?name=, хоч один фільм) — 404 без них очікуваний. */
    private const NEEDS_DATA = ['music/artist', 'music/album', 'music/genre', 'cinema/random'];

    /** Без жодної додаткової функції ці сторінки все одно мають відкриватися. */
    private const CORE = ['feed', 'friends', 'messages', 'notifications', 'games', 'music', 'families', 'clans', 'communities', 'servers', 'events', 'party', 'people', 'help', 'plus', 'quests', 'saved', 'settings/appearance', 'settings/navigation', 'settings/notifications', 'settings/sections', 'api/v1/site/feed', 'api/v1/site/me/hub'];

    private const SKIP = ['logout', 'download', 'export', 'oauth', 'auth/', 'login', 'register', 'callback', 'connect/', 'redirect', 'impersonate', 'stream', 'sse', 'events/stream', 'broadcasting', 'sanctum', 'telescope', 'horizon', 'up', 'webhooks', 'sitemap', 'feed.xml', 'rss', 'manifest', 'robots', '.well-known', 'billing', 'google-play', 'pay', 'checkout'];

    /**
     * @return array<string, array{0: string, 1?: list<string>, 2?: bool}>
     */
    public static function modes(): array
    {
        return [
            // Найвужчі набори — там найлегше впертися в розділ, якого немає (повний прохід усіх режимів
            // робили вручну: 500-х не було в жодному).
            'minimal' => ['minimal'],
            'custom-music' => ['custom', ['music']],
            // Адміністратор вимкнув усі функції: головні сторінки живі, решта — «не знайдено», але не помилка.
            'plugins-off' => ['all', [], true],
        ];
    }

    /**
     * @param  list<string>  $goals
     */
    #[DataProvider('modes')]
    public function test_every_page_works_in_mode(string $mode, array $goals = [], bool $pluginsOff = false): void
    {
        $this->withoutVite();
        Http::fake(['*' => Http::response([], 200)]);
        if ($pluginsOff) {
            app(SiteSettings::class)->put(['plugins' => array_fill_keys(app(Plugins::class)->keys(), false)]);
        }
        $user = User::factory()->create(['email_verified_at' => now()]);
        app(NetworkModes::class)->choose($user, $mode, $goals ?: null, null);
        $user = $user->fresh();
        $mine = app(NetworkModes::class)->modulesFor($user);
        $token = app(ApiTokens::class)->issue($user, 'android');
        $modules = app(ModuleManager::class);

        $problems = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (! in_array('GET', $route->methods(), true) || str_contains($route->uri(), '{')) {
                continue;
            }
            $uri = $route->uri();
            $bridge = str_starts_with($uri, 'api/v1/site/');
            if (! $bridge && (str_starts_with($uri, 'api/') || str_starts_with($uri, 'admin') || str_starts_with($uri, '_') || str_starts_with($uri, 'moderation'))) {
                continue;
            }
            foreach (self::SKIP as $skip) {
                if (str_contains($uri, $skip)) {
                    continue 2;
                }
            }
            $sections = [];
            foreach ($route->gatherMiddleware() as $middleware) {
                if (is_string($middleware) && str_starts_with($middleware, 'module:')) {
                    $sections[] = substr($middleware, 7);
                }
            }
            $expectedHidden = array_values(array_filter($sections, fn (string $s) => $modules->enabledForSite($s) && ! in_array($s, $mine, true)));

            try {
                $response = $bridge
                    ? $this->withToken($token)->getJson('/'.$uri)
                    : $this->actingAs($user)->get('/'.$uri);
            } catch (\Throwable $e) {
                $problems[] = "EXC {$uri}: ".$e->getMessage();

                continue;
            }
            $status = $response->getStatusCode();
            if ($status >= 500) {
                $problems[] = "{$status} {$uri}: ".mb_substr((string) ($response->exception?->getMessage() ?? ''), 0, 160);
            } elseif ($status === 403 && str_contains((string) $response->getContent(), 'section_hidden') && $expectedHidden === []) {
                $problems[] = "HIDDEN-BUT-IN-MODE {$uri}";
            } elseif ($pluginsOff) {
                if ($status !== 200 && in_array($uri, self::CORE, true)) {
                    $problems[] = "{$status} {$uri} без функцій";
                }
            } elseif ($status === 404 && ! in_array(preg_replace('#^api/v1/site/#', '', $uri), self::NEEDS_DATA, true) && $sections !== [] && $expectedHidden === [] && array_diff($sections, $mine) === []) {
                $problems[] = "404-IN-MODE {$uri} [".implode(',', $sections).']';
            }
            $this->app['auth']->forgetGuards();
        }

        $this->assertSame([], $problems, "Режим {$mode}:\n".implode("\n", $problems));
    }

    /** Перемикач в адмінці, якого ніхто не питає, — обман: кожна функція десь перевіряється. */
    public function test_every_plugin_switch_is_used_somewhere(): void
    {
        $code = '';
        foreach (['app', 'routes', 'resources/js', 'resources/views', 'mobile/lib', 'pc/src'] as $dir) {
            foreach (File::isDirectory(base_path($dir)) ? File::allFiles(base_path($dir)) : [] as $file) {
                if (in_array($file->getExtension(), ['php', 'ts', 'tsx', 'dart'], true)) {
                    $code .= $file->getContents();
                }
            }
        }
        preg_match_all('/[\'"]([a-z0-9_]+)[\'"]/', $code, $found);

        $this->assertSame([], array_values(array_diff(app(Plugins::class)->keys(), $found[1])));
    }

    /** Дані сторінки з іменем спільних затирають їх: розділи й плагіни на такій сторінці здаються ввімкненими. */
    public function test_pages_do_not_hide_shared_data(): void
    {
        $clashes = [];
        foreach (File::allFiles(app_path('Http/Controllers')) as $file) {
            preg_match_all('/Inertia::render\(\'([^\']+)\', \[(.*?)\n {8}\]/s', $file->getContents(), $pages, PREG_SET_ORDER);
            foreach ($pages as [, $page, $body]) {
                if (preg_match('/^ {12}\'(modules|pluginsOn|featuresOn|holiday|auth|site|counters|nav|billing|engagement)\' =>/m', $body, $key) === 1) {
                    $clashes[] = $page.': '.$key[1];
                }
            }
        }
        $this->assertSame([], $clashes);
    }
}
