<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\ProtectCertificate;
use App\Services\Protect\GcIdProtect;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → GC ID Protect Certification: стан центру, видані сертифікати, відкликання (у журналі). */
class ProtectCertificatesController extends Controller
{
    public function index(Request $request, GcIdProtect $ca): Response
    {
        $q = trim((string) $request->query('q', ''));
        $certs = ProtectCertificate::query()->with('app:id,name,client_id')
            ->when($q !== '', fn ($b) => $b->where(fn ($w) => $w->where('serial', strtoupper($q))->orWhere('subject', $q)->orWhere('fingerprint', strtolower(str_replace(':', '', $q)))))
            ->latest('id')->paginate(30)->withQueryString()
            ->through(fn (ProtectCertificate $c) => [
                'id' => $c->id,
                'serial' => $c->serial,
                'level' => $c->level,
                'subject' => $c->subject,
                'app' => $c->app ? ['id' => $c->app->id, 'name' => $c->app->name] : null,
                'key_bits' => $c->key_bits,
                'not_after' => $c->not_after->toIso8601String(),
                'status' => $c->status(),
                'revoke_reason' => $c->revoke_reason,
            ]);
        $ready = $ca->ready();

        return Inertia::render('admin/gcid-protect', [
            'ready' => $ready,
            'root_fingerprint' => $ready ? openssl_x509_fingerprint($ca->rootPem(), 'sha256') : null,
            'service' => $ready ? $ca->serviceCertificate()?->only(['serial', 'not_after']) : null,
            'active' => ProtectCertificate::query()->whereNotNull('developer_app_id')->active()->count(),
            'certificates' => $certs,
            'levels' => collect(GcIdProtect::LEVELS)->map(fn (array $l) => $l['label']),
            'q' => $q,
        ]);
    }

    public function revoke(Request $request, ProtectCertificate $certificate, GcIdProtect $ca): RedirectResponse
    {
        $reason = (string) $request->validate(['reason' => ['required', 'string', 'max:200']])['reason'];
        $ca->revoke($certificate, $request->user(), $reason);
        Log::info('admin.gcid_protect.revoke', ['by' => $request->user()->id, 'serial' => $certificate->serial, 'reason' => $reason]);

        return back()->with('success', 'Сертифікат відкликано.');
    }
}
