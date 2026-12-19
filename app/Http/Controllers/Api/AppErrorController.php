<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\Quality\AppErrors;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

/**
 * Застосунок надсилає накопичені звіти про помилки (до 10 за раз). Без акаунта й IP: лише версія,
 * платформа, пристрій і текст помилки, очищений від особистих даних.
 */
class AppErrorController extends Controller
{
    public function store(Request $request, AppErrors $errors): Response
    {
        $data = $request->validate([
            'reports' => ['required', 'array', 'max:10'],
            'reports.*.platform' => ['required', Rule::in(AppErrors::PLATFORMS)],
            'reports.*.app_version' => ['required', 'string', 'max:24', 'regex:/^[0-9][0-9A-Za-z.+-]*$/'],
            'reports.*.kind' => ['required', Rule::in(AppErrors::KINDS)],
            'reports.*.message' => ['required', 'string', 'max:4000'],
            'reports.*.stack' => ['nullable', 'string', 'max:20000'],
            'reports.*.route' => ['nullable', 'string', 'max:300'],
            'reports.*.os' => ['nullable', 'string', 'max:120'],
            'reports.*.device' => ['nullable', 'string', 'max:120'],
        ]);
        foreach ($data['reports'] as $report) {
            $errors->record($report);
        }

        return response()->noContent();
    }
}
