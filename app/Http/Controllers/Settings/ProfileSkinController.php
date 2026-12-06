<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Support\ProfileSkins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Скін профілю: каталог із замками й вибір (сайт, застосунок і ПК — той самий шлях). */
class ProfileSkinController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'skins' => ProfileSkins::catalog($user),
            'selected' => ProfileSkins::selected($user),
            'level' => ProfileSkins::level($user),
            'plus' => $user->isPlus(),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate(['skin' => ['present', 'nullable', 'string', 'max:40']]);
        $id = $data['skin'];
        if ($id !== null) {
            $skin = config("profile_skins.skins.{$id}");
            if (! is_array($skin)) {
                throw ValidationException::withMessages(['skin' => 'Такого скіна немає.']);
            }
            if (! ProfileSkins::unlocked($user, $skin)) {
                throw ValidationException::withMessages(['skin' => ($skin['unlock'] ?? '') === 'plus'
                    ? 'Цей скін — у GameCon+.'
                    : 'Цей скін відкривається з '.((int) ($skin['level'] ?? 0)).' рівня профілю.']);
            }
        }
        $user->mergePref(['profile_skin' => $id]);

        return response()->json(['selected' => $id]);
    }
}
