<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Розділи сім’ї живуть картками на огляді. Адреса розділу (зі сповіщення, закладки чи посилання)
 * одразу веде на огляд із розкритою карткою — без порожньої сторінки посередині.
 * Сама картка просить розділ частковим запитом Inertia, застосунок — через /api: їх не чіпаємо.
 */
class OpenFamilySectionInCard
{
    public const SECTIONS = ['reports', 'queue', 'bank', 'warehouse', 'members', 'promotions', 'tasks', 'discipline', 'events', 'shifts', 'rating', 'charter', 'wiki', 'relations', 'history', 'polls', 'map', 'assets', 'audit', 'settings'];

    public function handle(Request $request, Closure $next): Response
    {
        $opened = $request->header('Sec-Fetch-Dest') === 'document'
            || ($request->headers->has('X-Inertia') && ! $request->headers->has('X-Inertia-Partial-Component'));
        [$root, $slug, $section] = [$request->segment(1), $request->segment(2), $request->segment(3)];

        if (! $opened || ! $request->isMethod('GET') || $root !== 'f' || count($request->segments()) !== 3 || ! in_array($section, self::SECTIONS, true)) {
            return $next($request);
        }

        return redirect('/f/'.$slug.'?'.http_build_query(['open' => $section] + $request->query()));
    }
}
