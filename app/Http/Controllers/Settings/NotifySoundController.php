<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\Notify\NotifySounds;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

/** Звуки за категоріями (друг у грі, сім’я, дзвінок) і свій короткий файл звуку. */
class NotifySoundController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        return response()->json($this->state($this->me($request)));
    }

    public function update(Request $request): JsonResponse
    {
        $allowed = ['default', ...GameThemeController::SOUNDS, NotifySounds::CUSTOM];
        $data = $request->validate(array_fill_keys(NotifySounds::CATEGORIES, ['sometimes', 'string', Rule::in($allowed)]));
        $user = $this->me($request);
        if (in_array(NotifySounds::CUSTOM, $data, true) && NotifySounds::file($user) === null) {
            abort(422, 'Спершу завантажте свій звук.');
        }
        $user->mergePref([NotifySounds::PREF => [...(array) $user->pref(NotifySounds::PREF, []), ...$data]]);

        return response()->json($this->state($user->refresh()));
    }

    public function upload(Request $request): JsonResponse
    {
        // Короткий сигнал: до 300 КБ — кілька секунд звуку.
        $request->validate(['file' => ['required', 'file', 'max:300', 'mimes:mp3,ogg,oga,wav,m4a,aac']]);
        $user = $this->me($request);
        $old = $user->pref(NotifySounds::FILE_PREF);
        $path = $request->file('file')->store('notify-sounds', 'public');
        if (is_string($old) && $old !== '') {
            Storage::disk('public')->delete($old);
        }
        $user->mergePref([NotifySounds::FILE_PREF => $path]);

        return response()->json($this->state($user->refresh()));
    }

    public function destroy(Request $request): JsonResponse
    {
        $user = $this->me($request);
        $old = $user->pref(NotifySounds::FILE_PREF);
        if (is_string($old) && $old !== '') {
            Storage::disk('public')->delete($old);
        }
        // Категорії зі своїм звуком повертаються до загального.
        $sounds = array_map(fn ($v) => $v === NotifySounds::CUSTOM ? 'default' : $v, (array) $user->pref(NotifySounds::PREF, []));
        $user->mergePref([NotifySounds::FILE_PREF => null, NotifySounds::PREF => $sounds]);

        return response()->json($this->state($user->refresh()));
    }

    /** @return array{sounds: array<string, string>, file: ?string} */
    private function state(User $user): array
    {
        return ['sounds' => NotifySounds::for($user), 'file' => NotifySounds::file($user)];
    }

    private function me(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
