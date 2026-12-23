<?php

namespace App\Http\Middleware;

use App\Services\Auth\SecurityCheck;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Небезпечні дії лідера (видалити чи передати сім’ю, сервер) — лише з двофакторним захистом. */
class RequireLeader2fa
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if ($user !== null && SecurityCheck::leaderNeeds2fa($user)) {
            $message = 'Увімкніть двофакторний захист або ключ доступу в налаштуваннях безпеки — без нього лідер не може видалити чи передати сім’ю, клан, спільноту або сервер.';
            if ($request->expectsJson()) {
                return response()->json(['message' => $message, 'errors' => ['two_factor' => [$message]]], 403);
            }

            return back()->withErrors(['two_factor' => $message])->with('toast', ['type' => 'error', 'message' => $message]);
        }

        return $next($request);
    }
}
