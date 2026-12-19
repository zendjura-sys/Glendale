<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Тест швидкості вивантаження для ПК-студії: програма шле кілька мегабайтів, міряє час
 * і радить бітрейт трансляції. Тіло ніде не зберігається — лише рахуємо розмір.
 */
class PcSpeedTestController extends Controller
{
    public const MAX_BYTES = 16 * 1024 * 1024;

    public function __invoke(Request $request): JsonResponse
    {
        $length = (int) $request->header('Content-Length', '0');
        if ($length > self::MAX_BYTES) {
            return response()->json(['message' => 'Забагато даних для тесту.'], 413);
        }

        return response()->json(['bytes' => strlen($request->getContent())]);
    }
}
