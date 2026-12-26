<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Support\SampleViewer;
use Closure;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * «Сайт чужими очима» (T114): адміністратор дивиться сайт як гість, новачок, людина в режимі чи учасник сім’ї.
 *
 * Лише читання: кожен запис відхиляється, а сторінку збираємо в транзакції, яку завжди скасовуємо. Черга, пошта,
 * події й кеш на цей час — порожні, тож зразок не потрапляє ні в сповіщення, ні в чужі сторінки.
 * Стоїть одразу після входу й до пошуку записів за адресою — див. список порядку в bootstrap/app.php.
 */
class ViewAsSample
{
    private const QUIET = ['queue.default' => 'null', 'broadcasting.default' => 'null', 'mail.default' => 'array', 'cache.default' => 'array'];

    public function __construct(private readonly SampleViewer $samples) {}

    public function handle(Request $request, Closure $next): Response
    {
        $kind = $request->hasSession() ? SampleViewer::chosen($request->session()->getId()) : null;
        $admin = $request->user();
        if (! is_string($kind) || ! $admin instanceof User || ! $admin->isAdmin()) {
            return $next($request);
        }
        // Адмінка й вихід із перегляду — від себе.
        if ($request->is('admin', 'admin/*', 'view-as/stop', 'logout')) {
            return $next($request);
        }
        $name = $this->samples->name($kind, $admin);
        if ($name === null) {
            SampleViewer::choose($request->session()->getId(), null);

            return $next($request);
        }
        abort_unless($request->isMethodSafe(), 403, 'Режим перегляду: лише читання. Вийдіть із режиму, щоб діяти від себе.');
        if ($kind === SampleViewer::GUEST && $this->needsLogin($request)) {
            return redirect()->route('login');
        }

        $guards = config('auth.guards.web');
        $before = array_map(fn (string $key) => config($key), array_combine(array_keys(self::QUIET), array_keys(self::QUIET)));
        $viewer = null;
        DB::beginTransaction();
        $level = DB::transactionLevel();
        try {
            config([...self::QUIET, 'queue.connections.null' => ['driver' => 'null']]);
            $viewer = $this->samples->make($kind, $admin, $request->path());
            // Підміняємо сам вхід «web», а не людину в сесії: сесія адміністратора лишається недоторканою.
            Auth::viaRequest('view-as-sample', fn () => $viewer);
            config(['auth.guards.web' => ['driver' => 'view-as-sample']]);
            Auth::forgetGuards();
            $request->attributes->set('view_as_admin', $admin->id);
            $request->attributes->set('view_as_sample', $name);

            return $next($request);
        } finally {
            if (DB::transactionLevel() >= $level) {
                DB::rollBack($level - 1);
            }
            config([...$before, 'auth.guards.web' => $guards]);
            Auth::forgetGuards();
        }
    }

    /** Сторінка лише для своїх: перевірка входу вже пройшла від імені адміністратора, тож гостя відводимо самі. */
    private function needsLogin(Request $request): bool
    {
        foreach ($request->route()?->gatherMiddleware() ?? [] as $middleware) {
            if (is_string($middleware) && ($middleware === 'auth' || str_starts_with($middleware, 'auth:') || str_starts_with($middleware, Authenticate::class))) {
                return true;
            }
        }

        return false;
    }
}
