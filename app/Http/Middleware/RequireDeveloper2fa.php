<?php

namespace App\Http\Middleware;

use App\Models\DeveloperApp;
use App\Services\Auth\SecurityCheck;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Ключі, токени й вебхук «бойового» застосунку — лише з двофакторним захистом (див. SecurityCheck). */
class RequireDeveloper2fa
{
    public const MESSAGE = 'Увімкніть двофакторний захист або ключ доступу в налаштуваннях безпеки — без нього ключі, токени й вебхук цього застосунку змінювати не можна: ним уже користуються люди.';

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $app = $request->route('app');
        if ($user !== null && $app instanceof DeveloperApp && $app->user_id === $user->id && SecurityCheck::developerNeeds2fa($user, $app)) {
            if ($request->expectsJson()) {
                return response()->json(['message' => self::MESSAGE, 'errors' => ['two_factor' => [self::MESSAGE]]], 403);
            }

            return back()->withErrors(['two_factor' => self::MESSAGE])->with('toast', ['type' => 'error', 'message' => self::MESSAGE]);
        }

        return $next($request);
    }
}
