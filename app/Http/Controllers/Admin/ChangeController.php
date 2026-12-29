<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AdminChange;
use App\Services\Admin\AdminChanges;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Журнал змін: хто що перемкнув і кнопка «Повернути». */
class ChangeController extends Controller
{
    private const KINDS = [AdminChanges::SETTING, AdminChanges::MODULE, AdminChanges::MAINTENANCE, AdminChanges::PLUGIN, AdminChanges::ROLLOUT];

    public function __construct(private readonly AdminChanges $changes) {}

    public function index(Request $request): Response
    {
        $kind = $request->validate(['kind' => ['nullable', Rule::in(self::KINDS)]])['kind'] ?? null;

        return Inertia::render('admin/changes', ['kind' => $kind, 'changes' => $this->changes->page($kind)]);
    }

    public function revert(Request $request, AdminChange $change): JsonResponse
    {
        $this->changes->revert($request->user(), $change, $request->boolean('force'));

        return response()->json(['message' => 'Повернули, як було.']);
    }
}
