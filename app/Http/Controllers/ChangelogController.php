<?php

namespace App\Http\Controllers;

use App\Support\Changelog\Changelog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/** «Що нового»: одна історія оновлень для сайту, застосунку Android і програми для ПК. */
class ChangelogController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('changelog', ['entries' => Changelog::entries()]);
    }

    /** Останні оновлення для вікна «Що нового» на сайті та для застосунку й ПК. */
    public function entries(Request $request): JsonResponse
    {
        $data = $request->validate([
            'on' => ['nullable', Rule::in(Changelog::PLATFORMS)],
            'limit' => ['nullable', 'integer', 'between:1,50'],
        ]);
        $all = Changelog::entries($data['on'] ?? null);
        $limit = (int) ($data['limit'] ?? 50);

        return response()->json(['entries' => array_slice($all, 0, $limit), 'more' => count($all) > $limit]);
    }
}
