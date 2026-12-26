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
            // Музика скіна: music — грати гостям моєї сторінки; listen/autoplay — як я слухаю чужі.
            'music' => ProfileSkins::musicOn($user),
            'listen' => $user->pref('skin_music_listen') !== false,
            'autoplay' => $user->pref('skin_music_autoplay') !== false,
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'skin' => ['sometimes', 'nullable', 'string', 'max:40'],
            'music' => ['sometimes', 'boolean'],
            'listen' => ['sometimes', 'boolean'],
            'autoplay' => ['sometimes', 'boolean'],
        ]);
        $music = array_filter([
            'skin_music' => $data['music'] ?? null,
            'skin_music_listen' => $data['listen'] ?? null,
            'skin_music_autoplay' => $data['autoplay'] ?? null,
        ], fn ($v) => $v !== null);
        if ($music !== []) {
            $user->mergePref($music);
        }
        if (! array_key_exists('skin', $data)) {
            return response()->json(['selected' => ProfileSkins::selected($user), ...$music]);
        }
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
