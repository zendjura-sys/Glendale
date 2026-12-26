<?php

namespace App\Http\Middleware;

use App\Services\Analytics\FeatureUses;
use App\Services\Geo\CountryRestrictions;
use App\Support\Maintenance;
use App\Support\ModeRules;
use App\Support\Modules\ModuleManager;
use Closure;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

class EnsureModuleEnabled
{
    public function __construct(private readonly ModuleManager $modules) {}

    public function handle(Request $request, Closure $next, string $module): Response
    {
        // Розділ працює, але закритий для країни відвідувача — пояснюємо, а не «не знайдено».
        if ($this->modules->blockedByCountry($module)) {
            abort(403, CountryRestrictions::MESSAGE);
        }
        if (! $this->modules->enabled($module)) {
            // Розділ працює на сайті, але схований режимом людини — пропонуємо додати його одним дотиком.
            if ($request->user() !== null && $this->modules->enabledForSite($module)) {
                // Запамʼятовуємо: часто впирається в цей розділ — підкажемо інший режим.
                app(ModeRules::class)->miss($request->user(), $module);

                return $this->hidden($request, $module);
            }
            abort(404);
        }
        // Техроботи в розділі: команда (адміністрація й модератори) заходить, решта бачить пояснення.
        $notice = Maintenance::message($module);
        if ($notice !== null && ! $request->user()?->isStaff()) {
            abort(503, $notice);
        }
        app(FeatureUses::class)->touch(FeatureUses::MODULE, $module);

        return $next($request);
    }

    private function hidden(Request $request, string $module): Response
    {
        $definition = $this->modules->all()->get($module);
        $section = [
            'key' => $module,
            'name' => (string) ($definition['name'] ?? $module),
            'description' => (string) ($definition['description'] ?? ''),
        ];
        $message = 'Розділ «'.$section['name'].'» схований вашим режимом. Додайте його — і він з’явиться в меню.';
        if ($request->is('api/*') || $request->expectsJson()) {
            return response()->json(['message' => $message, 'code' => 'section_hidden', 'section' => $section], 403);
        }
        if (! $request->isMethod('GET')) {
            abort(403, $message);
        }

        return Inertia::render('section-hidden', ['section' => $section])->toResponse($request)->setStatusCode(403);
    }
}
