<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Quality\AppErrors;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Помилки застосунку: падіння й помилки з Android, ПК і годинника, зведені в групи. */
class AppErrorsController extends Controller
{
    public function index(Request $request, AppErrors $errors): Response
    {
        $filters = $request->validate([
            'status' => ['nullable', Rule::in(['open', 'resolved'])],
            'platform' => ['nullable', Rule::in(AppErrors::PLATFORMS)],
            'days' => ['nullable', Rule::in([1, 7, 30])],
        ]);
        $status = $filters['status'] ?? 'open';
        $platform = $filters['platform'] ?? null;
        $days = (int) ($filters['days'] ?? 7);

        return Inertia::render('admin/app-errors', [
            'status' => $status,
            'platform' => $platform,
            'days' => $days,
            'summary' => $errors->summary(),
            'groups' => $errors->groups($status, $platform, $days),
        ]);
    }

    public function resolve(Request $request, AppErrors $errors, string $fingerprint): RedirectResponse
    {
        abort_unless(preg_match('/^[0-9a-f]{40}$/', $fingerprint) === 1, 404);
        $resolved = $request->boolean('resolved', true);
        $changed = $errors->resolve($fingerprint, $resolved);
        abort_if($changed === 0, 404);
        Log::info('admin: app error '.($resolved ? 'resolved' : 'reopened'), ['fingerprint' => $fingerprint, 'by' => $request->user()?->id]);

        return back()->with('success', $resolved ? 'Помилку позначено виправленою.' : 'Помилку повернуто у відкриті.');
    }
}
