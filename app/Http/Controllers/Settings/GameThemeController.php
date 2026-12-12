<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\Game;
use App\Models\User;
use App\Support\ColorVision;
use App\Support\GameTheme;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Тема профілю за улюбленою грою та звук сповіщень — налаштування оформлення, що зберігаються одразу.
 */
class GameThemeController extends Controller
{
    /** Звуки сповіщень: off — без звуку; решта — короткі мелодії, що синтезуються в браузері. */
    public const SOUNDS = ['off', 'soft', 'pixel', 'arcade', 'drop'];

    public function update(Request $request): RedirectResponse
    {
        $data = $request->validate(['game_id' => ['nullable', 'integer']]);
        $user = $this->user($request);
        if (($data['game_id'] ?? null) === null) {
            $user->mergePref([GameTheme::PREF => null]);

            return back();
        }
        $game = Game::query()->published()->whereKey((int) $data['game_id'])->first();
        if ($game === null) {
            throw ValidationException::withMessages(['game_id' => 'Гру не знайдено.']);
        }
        // Палітру рахуємо зараз, щоб сторінка профілю брала готові кольори з кешу.
        if (GameTheme::fromGame($game) === null) {
            throw ValidationException::withMessages(['game_id' => 'Не вдалося взяти кольори з обкладинки цієї гри — оберіть іншу.']);
        }
        $user->mergePref([GameTheme::PREF => $game->id]);

        return back();
    }

    public function sound(Request $request): RedirectResponse
    {
        $data = $request->validate(['notify_sound' => ['required', 'string', 'in:'.implode(',', self::SOUNDS)]]);
        $this->user($request)->mergePref(['notify_sound' => $data['notify_sound']]);

        return back();
    }

    public function dataSaver(Request $request): RedirectResponse
    {
        // data_saver — завжди; data_saver_auto — сама вмикається в мобільній мережі (типово так).
        $data = $request->validate([
            'data_saver' => ['required_without:data_saver_auto', 'boolean'],
            'data_saver_auto' => ['required_without:data_saver', 'boolean'],
        ]);
        $this->user($request)->mergePref(array_map(fn ($v) => (bool) $v, array_intersect_key($data, ['data_saver' => 1, 'data_saver_auto' => 1])));

        return back();
    }

    /** Нічний режим стрічки (23:00–06:00): лише друзі й сім’я, без автоплею, темніше. Типово ввімкнено. */
    public function nightFeed(Request $request): RedirectResponse
    {
        $data = $request->validate(['night_feed' => ['required', 'boolean']]);
        $this->user($request)->mergePref(['night_feed' => (bool) $data['night_feed']]);

        return back();
    }

    /** Режим для дальтоників: палітра без пари «червоний — зелений» і статуси зі значком. */
    public function colorVision(Request $request): RedirectResponse
    {
        $data = $request->validate(['color_vision' => ['required', 'string', 'in:'.implode(',', ColorVision::MODES)]]);
        $this->user($request)->mergePref(['color_vision' => $data['color_vision']]);

        return back();
    }

    /** Режим стримера: на екрані розмито пошту, номер, тексти листування й сповіщень. */
    public function streamerMode(Request $request): RedirectResponse
    {
        app(Plugins::class)->ensure('streamer_mode');
        $data = $request->validate([
            'streamer_mode' => ['required_without:streamer_mode_auto', 'boolean'],
            // «Вмикати під час мого ефіру» (LiveCast / GameCast) — за замовчуванням так.
            'streamer_mode_auto' => ['required_without:streamer_mode', 'boolean'],
        ]);
        $this->user($request)->mergePref(array_map(fn ($v) => (bool) $v, array_intersect_key($data, ['streamer_mode' => 1, 'streamer_mode_auto' => 1])));

        return back();
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
