<?php

namespace App\Http\Controllers;

use App\Services\Undo;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class UndoController extends Controller
{
    public function __invoke(Request $request, Undo $undo): JsonResponse
    {
        $data = $request->validate(['kind' => ['required', Rule::in(Undo::KINDS)], 'id' => ['required', 'integer', 'min:1']]);
        $undo->restore($request->user(), $data['kind'], (int) $data['id']);

        return response()->json(['restored' => true]);
    }
}
