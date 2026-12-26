<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

/**
 * Повторне надсилання без дублів. Мережа обірвалась після того, як сервер усе зберіг, — сайт чи застосунок
 * повторює запит із тим самим `client_key`, і людина отримує першу відповідь, а не друге повідомлення.
 */
class OncePerClientKey
{
    private const KEEP_HOURS = 72;

    public function handle(Request $request, Closure $next): Response
    {
        $key = $request->input('client_key');
        $user = $request->user();
        if ($user === null || ! is_string($key) || preg_match('/^[\w.-]{8,64}$/', $key) !== 1) {
            return $next($request);
        }

        $slot = 'once:'.sha1($user->getAuthIdentifier().'|'.$request->path().'|'.$key);

        // Повтор прийшов, поки перший запит ще працює, — чекаємо його відповіді.
        return Cache::lock($slot.':lock', 120)->block(60, function () use ($request, $next, $slot): Response {
            $done = Cache::get($slot);
            if (is_array($done)) {
                return isset($done['to'])
                    ? redirect()->to($done['to'], 303)
                    : new JsonResponse($done['json'], $done['status'], ['X-Replayed' => '1']);
            }

            $response = $next($request);
            if ($response instanceof JsonResponse && $response->isSuccessful()) {
                Cache::put($slot, ['json' => $response->getData(true), 'status' => $response->getStatusCode()], now()->addHours(self::KEEP_HOURS));
            } elseif ($response instanceof RedirectResponse && $response->exception === null && ! ($request->hasSession() && $request->session()->has('error'))) {
                Cache::put($slot, ['to' => $response->getTargetUrl()], now()->addHours(self::KEEP_HOURS));
            }

            return $response;
        });
    }
}
