<?php

namespace App\Http\Controllers;

use App\Services\Status\ConnectionInfo;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Відповідь для «Перевірки зв’язку» на сайті, у застосунку й програмі. Відкрита без входу. */
class ConnectionController extends Controller
{
    public function __invoke(Request $request, ConnectionInfo $info): JsonResponse
    {
        return response()->json($info->forCheck($request))->header('Cache-Control', 'no-store');
    }
}
