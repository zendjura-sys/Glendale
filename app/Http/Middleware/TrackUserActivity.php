<?php

namespace App\Http\Middleware;

use App\Services\Analytics\ActivityMetrics;
use App\Services\Auth\AccountSecurity;
use App\Services\Engagement\Streaks;
use App\Services\Push\PushNotifier;
use App\Support\UserTime;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\Response;

class TrackUserActivity
{
    public function handle(Request $request, Closure $next): Response
    {
        // «Сайт чужими очима»: зразок не «був у мережі» й не рахується відвідувачем.
        if ($request->attributes->has('view_as_sample')) {
            return $next($request);
        }
        $user = $request->user();

        if ($user && $user->isBanned()) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return redirect()->route('login')->withErrors([
                'email' => 'Акаунт заблоковано'.($user->ban_reason ? ': '.$user->ban_reason : '.'),
            ]);
        }

        $security = app(AccountSecurity::class);
        if ($user && $request->hasSession() && $security->revoked($request->session()->getId())) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            return redirect()->route('login')->withErrors(['email' => 'Сесію завершено з іншого пристрою. Увійдіть знову.']);
        }

        if ($user) {
            $security->touch($request, $user);
            UserTime::remember($user, $request->cookie(UserTime::COOKIE));
            app(ActivityMetrics::class)->touch($user, 'web', $request);
            // Людина за комп’ютером: push на телефон трохи зачекає — раптом прочитає тут.
            if (($request->header('X-Inertia') !== null || ! $request->isMethod('GET')) && preg_match('/Android|iPhone|iPad|Mobile/i', (string) $request->userAgent()) !== 1) {
                Cache::put(PushNotifier::deskKey($user->id), true, now()->addMinutes(2));
            }
        }

        if ($user && (! $user->last_seen_at || $user->last_seen_at->lt(now()->subMinute()))) {
            $user->forceFill(['last_seen_at' => now()])->saveQuietly();
            // Серія днів поспіль — раз на день, разом з «був у мережі».
            app(Streaks::class)->touch($user);
        }

        return $next($request);
    }
}
