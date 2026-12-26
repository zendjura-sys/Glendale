<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\Profile\ProfilePreview;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use Closure;
use Illuminate\Auth\RequestGuard;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * «Як мене бачать» (?as=guest|member|friend|close) — лише для читання й лише своєї сторінки.
 * Чужу так відкрити не можна: параметр просто не діє.
 */
class PreviewProfile
{
    public function handle(Request $request, Closure $next): Response
    {
        $kind = $request->query('as');
        $owner = $request->route('user');
        $me = $request->user();
        if (! is_string($kind) || ! in_array($kind, ProfilePreview::KINDS, true) || ! $request->isMethodSafe()
            || ! $me instanceof User || ! $owner instanceof User || ! $me->is($owner) || ! app(Plugins::class)->on('profile_preview')) {
            return $next($request);
        }

        $viewer = ProfilePreview::viewer($kind, $owner);
        $guard = Auth::getDefaultDriver();
        $resolver = $request->getUserResolver();
        // Окремий guard, а не підміна в сесії: сесія й «хто я» власника лишаються недоторканими.
        config(['auth.guards.profile_preview' => ['driver' => 'profile-preview']]);
        Auth::viaRequest('profile-preview', fn (Request $request) => $request->attributes->get('profile_preview'));
        $request->attributes->set('profile_preview', $viewer);
        Auth::shouldUse('profile_preview');
        $preview = Auth::guard('profile_preview');
        if ($preview instanceof RequestGuard) {
            $preview->setRequest($request)->forgetUser();
        }
        $request->setUserResolver(fn () => $viewer);
        // Розділи й функції теж глядача: власник міг сховати в себе «Музику», а інші її бачать.
        $modes = app(NetworkModes::class);
        Inertia::share([
            'profilePreview' => $kind,
            'modules' => fn () => $modes->modulesFor($viewer),
            'plugins' => fn () => $modes->pluginsFor($viewer),
            'features' => fn () => $modes->featuresFor($viewer),
        ]);

        try {
            return $next($request);
        } finally {
            Auth::shouldUse($guard);
            $request->setUserResolver($resolver);
        }
    }
}
