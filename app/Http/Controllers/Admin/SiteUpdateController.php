<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Auth\SecurityCheck;
use App\Services\Auth\TwoFactorCode;
use App\Services\System\AppBuilds;
use App\Services\System\SiteUpdate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Оновлення сайту: журнал бачать адміністратори, запускає лише власник сервера з кодом двоетапного входу. */
class SiteUpdateController extends Controller
{
    public function index(Request $request, SiteUpdate $update, AppBuilds $builds): Response
    {
        /** @var User $user */
        $user = $request->user();

        return Inertia::render('admin/update', [
            'ready' => $update->ready(),
            'owner' => $update->isOwner($user),
            'two_factor' => SecurityCheck::hasSecondFactor($user),
            'nick' => $user->username,
            'current' => $update->current(),
            'version' => $update->version(),
            'status' => $update->status(),
            'news' => Inertia::defer(fn () => $update->news()),
            'builds' => Inertia::defer(fn () => $builds->fresh(), 'builds'),
        ]);
    }

    public function status(SiteUpdate $update): JsonResponse
    {
        return response()->json([...$update->status(), 'current' => $update->current(), 'version' => $update->version()]);
    }

    /** «Ця версія мені не потрібна»: кнопка збірки зникає до наступної. */
    public function hideBuild(Request $request, AppBuilds $builds): RedirectResponse
    {
        $data = $request->validate(['platform' => ['required', Rule::in(AppBuilds::PLATFORMS)], 'version' => ['required', 'string', 'max:20', 'regex:/^[\d.]+$/']]);
        $builds->hide($data['platform'], $data['version']);
        Log::info('admin: app build hidden', [...$data, 'by' => $request->user()?->id]);

        return back();
    }

    public function store(Request $request, SiteUpdate $update, TwoFactorCode $codes): RedirectResponse
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($update->isOwner($user), 403, 'Оновлювати сайт може лише власник.');
        $data = $request->validate(['action' => ['required', Rule::in(SiteUpdate::ACTIONS)], 'code' => ['required', 'string', 'max:20'], 'when' => ['nullable', Rule::in(SiteUpdate::TIMES)]]);
        if (! $codes->valid($user, trim($data['code']))) {
            Log::warning('admin: site update refused, wrong code', ['action' => $data['action'], 'by' => $user->id]);
            throw ValidationException::withMessages(['code' => 'Код не підійшов. Візьміть новий у застосунку двоетапного входу.']);
        }
        if ($update->busy()) {
            throw ValidationException::withMessages(['code' => 'Оновлення вже йде.']);
        }
        $when = $data['action'] === 'update' ? ($data['when'] ?? 'now') : 'now';
        if ($when !== 'now') {
            $at = $update->plan($when, $user);
            Log::info('admin: site update planned', ['at' => $at->toIso8601String(), 'by' => $user->id, 'from' => $update->current()]);
            Inertia::flash('toast', ['type' => 'success', 'message' => 'Заплановано на '.$at->format('d.m, H:i').'. За 15 хвилин люди побачать оголошення.']);

            return back();
        }
        $update->request($data['action']);
        Log::info('admin: site update requested', ['action' => $data['action'], 'by' => $user->id, 'from' => $update->current()]);
        Inertia::flash('toast', ['type' => 'success', 'message' => $data['action'] === 'update' ? 'Оновлення почнеться за кілька секунд.' : 'Повертаю попередню версію.']);

        return back();
    }

    /** Скасувати заплановане: коду не питаємо, бо це безпечна дія. */
    public function cancel(Request $request, SiteUpdate $update): RedirectResponse
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($update->isOwner($user), 403, 'Оновлювати сайт може лише власник.');
        if ($update->cancelPlan()) {
            Log::info('admin: planned site update cancelled', ['by' => $user->id]);
            Inertia::flash('toast', ['type' => 'success', 'message' => 'Заплановане оновлення скасовано.']);
        }

        return back();
    }
}
