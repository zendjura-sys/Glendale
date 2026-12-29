<?php

namespace App\Http\Controllers;

use App\Services\Account\Trash;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Налаштування → «Кошик»: повернути своє видалене або прибрати його назавжди. */
class TrashController extends Controller
{
    public function __construct(private readonly Trash $trash, Plugins $plugins)
    {
        $plugins->ensure('trash');
    }

    public function index(Request $request): Response
    {
        return Inertia::render('settings/trash', ['days' => Trash::DAYS, 'items' => $this->trash->list($request->user())]);
    }

    public function restore(Request $request, string $kind, int $id): JsonResponse
    {
        $this->trash->restore($request->user(), $kind, $id);

        return response()->json(['message' => $kind === 'post' ? 'Запис повернуто.' : 'Фото повернуто.']);
    }

    public function destroy(Request $request, string $kind, int $id): JsonResponse
    {
        $this->trash->destroy($request->user(), $kind, $id);

        return response()->json(['message' => 'Видалено назавжди.']);
    }

    public function empty(Request $request): JsonResponse
    {
        $this->trash->empty($request->user());

        return response()->json(['message' => 'Кошик порожній.']);
    }
}
