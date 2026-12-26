<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Quality\AppStarts;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

/** Замір запуску застосунку (1 з 10): без акаунта, IP і моделі телефона. */
class AppStartController extends Controller
{
    public function __invoke(Request $request, AppStarts $starts): Response
    {
        $data = $request->validate([
            'platform' => ['required', Rule::in(AppStarts::PLATFORMS)],
            'version' => ['required', 'string', 'max:24', 'regex:/^\d+(\.\d+){1,3}$/'],
            'device' => ['required', Rule::in(AppStarts::DEVICES)],
            'first_ms' => ['required', 'integer', 'min:1', 'max:'.AppStarts::MAX_MS],
            'fresh_ms' => ['nullable', 'integer', 'min:1', 'max:'.AppStarts::MAX_MS],
        ]);
        $starts->record([
            'platform' => (string) $data['platform'],
            'version' => (string) $data['version'],
            'device' => (string) $data['device'],
            'first_ms' => (int) $data['first_ms'],
            'fresh_ms' => isset($data['fresh_ms']) ? (int) $data['fresh_ms'] : null,
        ]);

        return response()->noContent();
    }
}
