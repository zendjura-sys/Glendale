<?php

namespace App\Http\Controllers;

use App\Services\Protect\GcIdProtect;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

/** Публічна частина GC ID Protect Certification: опис, сертифікати центру, перевірка стану сертифіката. */
class ProtectController extends Controller
{
    public function __construct(private readonly GcIdProtect $ca) {}

    public function index(): Response
    {
        $ready = $this->ca->ready();
        $service = $ready ? $this->ca->serviceCertificate() : null;

        return Inertia::render('developers/protect', [
            'ready' => $ready,
            'root_fingerprint' => $ready ? openssl_x509_fingerprint($this->ca->rootPem(), 'sha256') : null,
            'service' => $service ? ['serial' => $service->serial, 'not_after' => $service->not_after->toIso8601String()] : null,
            'policy' => GcIdProtect::POLICY_ARC,
            'levels' => collect(GcIdProtect::LEVELS)->map(fn (array $l, string $key) => [
                'key' => $key,
                'label' => $l['label'],
                'days' => $l['days'],
                'bits' => $l['bits'],
                'needs' => $l['needs'],
                'policy' => GcIdProtect::policy($key),
            ])->values(),
            'developers' => app(Plugins::class)->onForSite('developers'),
        ]);
    }

    /** root.crt | issuing.crt | chain.pem | gamecon.crt */
    public function file(string $file): HttpResponse
    {
        abort_unless($this->ca->ready(), 404);
        $pem = match ($file) {
            'root.crt' => $this->ca->rootPem(),
            'issuing.crt' => $this->ca->issuingPem(),
            'chain.pem' => $this->ca->chainPem(),
            'gamecon.crt' => $this->ca->serviceCertificate()->certificate ?? abort(404),
            default => abort(404),
        };

        return response($pem, 200, [
            'Content-Type' => str_ends_with($file, '.crt') ? 'application/x-x509-ca-cert' : 'application/x-pem-file',
            'Content-Disposition' => 'attachment; filename="gcid-protect-'.$file.'"',
            'Cache-Control' => 'public, max-age=3600',
        ]);
    }

    /** Стан сертифіката за номером; відповідь підписано службовим ключем GameCon. */
    public function status(string $serial): JsonResponse
    {
        $body = $this->ca->status($serial);
        $json = (string) json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $response = new JsonResponse($json, 200, ['Cache-Control' => 'no-store'], 0, true);
        if (($signed = $this->ca->signService($json)) !== null) {
            $response->headers->set('X-GameCon-Protect-Certificate', $signed['serial']);
            $response->headers->set('X-GameCon-Protect-Signature', 'rsa-sha256='.$signed['signature']);
        }

        return $response;
    }
}
