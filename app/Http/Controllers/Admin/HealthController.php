<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\System\SiteHealth;
use App\Services\System\SiteWatch;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Здоров'я сайту: запити й збої за 48 годин, повільні сторінки, черга, звіт після релізу. */
class HealthController extends Controller
{
    public function index(SiteHealth $health, SiteWatch $watch): Response
    {
        return Inertia::render('admin/health', ['report' => $health->report(), 'problems' => $watch->current()]);
    }

    /** «Нагадати завтра» на червоній смузі адмінки. */
    public function snooze(Request $request, SiteWatch $watch): RedirectResponse
    {
        $watch->snooze($request->user());

        return back();
    }

    /** Поріг сплеску збоїв 500 за 10 хвилин для алерту в Telegram (у журналі). */
    public function threshold(Request $request, SiteSettings $settings, SiteHealth $health): RedirectResponse
    {
        $data = $request->validate(['threshold' => ['required', 'integer', 'min:3', 'max:10000']]);
        $before = $health->spikeThreshold();
        $settings->put(['health_spike_threshold' => (int) $data['threshold']]);
        Log::info('admin.health.threshold', ['by' => $request->user()->id, 'from' => $before, 'to' => (int) $data['threshold']]);

        return back()->with('success', "Алерт — від {$data['threshold']} збоїв за 10 хвилин.");
    }
}
