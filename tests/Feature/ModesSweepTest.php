<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use Illuminate\Foundation\Testing\RefreshDatabase;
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

    private const SKIP = ['logout', 'download', 'export', 'oauth', 'auth/', 'login', 'register', 'callback', 'connect/', 'redirect', 'impersonate', 'stream', 'sse', 'events/stream', 'broadcasting', 'sanctum', 'telescope', 'horizon', 'up', 'webhooks', 'sitemap', 'feed.xml', 'rss', 'manifest', 'robots', '.well-known', 'billing', 'google-play', 'pay', 'checkout'];

    /**
     * @return array<string, array{0: string, 1?: list<string>}>
     */
    public static function modes(): array
    {
        return [
            // Найвужчі набори — там найлегше впертися в розділ, якого немає (повний прохід усіх режимів
            // робили вручну: 500-х не було в жодному).
            'minimal' => ['minimal'],
            'custom-music' => ['custom', ['music']],
        ];
    }

    /**
     * @param  list<string>  $goals
     */
    #[DataProvider('modes')]
    public function test_every_page_works_in_mode(string $mode, array $goals = []): void
    {
        $this->withoutVite();
        Http::fake(['*' => Http::response([], 200)]);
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
            } elseif ($status === 404 && ! in_array(preg_replace('#^api/v1/site/#', '', $uri), self::NEEDS_DATA, true) && $sections !== [] && $expectedHidden === [] && array_diff($sections, $mine) === []) {
                $problems[] = "404-IN-MODE {$uri} [".implode(',', $sections).']';
            }
            $this->app['auth']->forgetGuards();
        }

        $this->assertSame([], $problems, "Режим {$mode}:\n".implode("\n", $problems));
    }
}
