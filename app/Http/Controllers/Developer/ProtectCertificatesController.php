<?php

namespace App\Http\Controllers\Developer;

use App\Http\Controllers\Controller;
use App\Models\DeveloperApp;
use App\Models\ProtectCertificate;
use App\Services\Protect\GcIdProtect;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Портал розробника → сертифікати GC ID Protect застосунку: випуск за CSR, завантаження, відкликання, шифрування вебхуків. */
class ProtectCertificatesController extends Controller
{
    public function __construct(private readonly GcIdProtect $ca) {}

    public function store(Request $request, DeveloperApp $app): RedirectResponse
    {
        $this->mine($request, $app);
        $data = $request->validate([
            'level' => ['required', Rule::in(array_keys(GcIdProtect::LEVELS))],
            'csr' => ['required', 'string', 'max:12000'],
        ]);
        $cert = $this->ca->issue($app, $request->user(), $data['csr'], $data['level']);

        return back()->with('success', 'Сертифікат '.$cert->serial.' випущено. Завантажте його разом із ланцюгом.');
    }

    public function download(Request $request, DeveloperApp $app, ProtectCertificate $certificate): Response
    {
        $this->mine($request, $app);
        abort_unless($certificate->developer_app_id === $app->id, 404);
        $pem = $certificate->certificate.($request->boolean('chain') ? $this->ca->chainPem() : '');

        return response($pem, 200, [
            'Content-Type' => 'application/x-pem-file',
            'Content-Disposition' => 'attachment; filename="gcid-protect-'.$certificate->serial.($request->boolean('chain') ? '-chain' : '').'.pem"',
        ]);
    }

    public function revoke(Request $request, DeveloperApp $app, ProtectCertificate $certificate): RedirectResponse
    {
        $this->mine($request, $app);
        abort_unless($certificate->developer_app_id === $app->id, 404);
        $this->ca->revoke($certificate, $request->user(), 'Відкликав розробник');
        if ($this->ca->activeFor($app) === null && $app->protect_seal_webhooks) {
            $app->forceFill(['protect_seal_webhooks' => false])->save();
        }

        return back()->with('success', 'Сертифікат відкликано.');
    }

    /** Шифрувати поле data у вебхуках чинним сертифікатом застосунку. */
    public function seal(Request $request, DeveloperApp $app): RedirectResponse
    {
        $this->mine($request, $app);
        $on = $request->validate(['on' => ['required', 'boolean']])['on'];
        if ($on && $this->ca->activeFor($app) === null) {
            throw ValidationException::withMessages(['on' => 'Спершу випустіть сертифікат GC ID Protect.']);
        }
        $app->forceFill(['protect_seal_webhooks' => (bool) $on])->save();
        Log::info('developer.app.protect_seal', ['by' => $request->user()->id, 'app' => $app->id, 'on' => (bool) $on]);

        return back()->with('success', $on ? 'Дані у вебхуках тепер шифруються.' : 'Шифрування вебхуків вимкнено.');
    }

    private function mine(Request $request, DeveloperApp $app): void
    {
        app(Plugins::class)->ensure('developers');
        abort_unless($app->user_id === $request->user()->id, 404);
        abort_if($app->blocked(), 403, 'Застосунок заблоковано.');
    }
}
