<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\SettingsDefaults;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «Повернути типові» внизу розділу налаштувань: що зміниться, скидання й «Повернути». */
class DefaultsController extends Controller
{
    public function __construct(private readonly SettingsDefaults $defaults) {}

    public function show(Request $request, string $section): JsonResponse
    {
        return response()->json(['changes' => $this->defaults->changes($this->user($request), $section, $request->is('api/*'))]);
    }

    public function reset(Request $request, string $section): JsonResponse
    {
        $this->defaults->reset($this->user($request), $section, $request->is('api/*'));

        return response()->json(['ok' => true]);
    }

    public function restore(Request $request, string $section): JsonResponse
    {
        abort_unless($this->defaults->restore($this->user($request), $section, $request->is('api/*')), 410, 'Попередні налаштування вже не повернути.');

        return response()->json(['ok' => true]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
