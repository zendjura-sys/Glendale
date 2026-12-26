<?php

namespace App\Http\Middleware;

use App\Services\System\SiteHealth;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Час і код кожної відповіді для панелі здоров'я сайту (адмінка → Здоров'я). */
class RecordRequestHealth
{
    /** Службові адреси, що не кажуть нічого про здоров'я сторінок. */
    private const SKIP = ['up', 'broadcasting/auth', 'api/vitals', 'vitals'];

    public function handle(Request $request, Closure $next): Response
    {
        $request->attributes->set('health_started', microtime(true));

        return $next($request);
    }

    public function terminate(Request $request, Response $response): void
    {
        $started = $request->attributes->get('health_started');
        if (! is_float($started) || in_array(trim($request->path(), '/'), self::SKIP, true)) {
            return;
        }
        $ms = (int) round((microtime(true) - $started) * 1000);
        // Шаблон маршруту (/u/{username}), а не конкретна адреса — щоб сторінки групувалися.
        $uri = $request->route()?->uri();
        $route = '/'.ltrim(is_string($uri) ? $uri : '(не знайдено)', '/');
        app(SiteHealth::class)->record($request->method(), $route, $response->getStatusCode(), $ms);
    }
}
