<?php

namespace App\Http\Controllers;

use App\Services\Party\Evening;
use App\Support\UserTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** «Пограти разом» — кнопка в лобі: друзі, гра чи фільм, час. */
class EveningController extends Controller
{
    public function show(Request $request, Evening $evening): JsonResponse
    {
        abort_if($evening->kinds() === [], 404);

        return response()->json($evening->state($request->user()));
    }

    public function store(Request $request, Evening $evening): JsonResponse
    {
        $data = $request->validate([
            'kind' => ['required', Rule::in(['game', 'movie'])],
            'id' => ['required_without:title', 'nullable', 'integer'],
            // Гра, якої немає в каталозі.
            'title' => ['nullable', 'string', 'max:70', 'prohibited_if:kind,movie'],
            'friends' => ['required', 'array', 'min:1', 'max:'.Evening::MAX_FRIENDS],
            'friends.*' => ['integer', 'distinct'],
            'at' => ['nullable', 'date', 'after:now', 'before:+14 days'],
        ]);

        return response()->json($evening->start(
            $request->user(), $data['kind'], isset($data['id']) ? (int) $data['id'] : null, array_values(array_map('intval', $data['friends'])),
            isset($data['at']) ? UserTime::parse($data['at']) : null, $data['title'] ?? '',
        ));
    }
}
