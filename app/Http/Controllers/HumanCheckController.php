<?php

namespace App\Http\Controllers;

use App\Services\Antispam\HumanCheck;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Задача для форм гостя (реєстрація, пароль, відновлення). */
class HumanCheckController extends Controller
{
    public function __invoke(Request $request, HumanCheck $human): JsonResponse
    {
        return response()->json($human->issue($request->ip()))->header('Cache-Control', 'no-store');
    }
}
