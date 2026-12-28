<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\VoiceRoom;
use App\Models\VoiceSound;
use App\Services\Voice\JoinSounds;
use App\Services\Voice\RoomLive;
use App\Support\NoiseAssets;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

/**
 * Голос, група 9: субтитри й переклад, звукова панель, музика й караоке, запис-подкаст,
 * налаштування голосу (рація, шумодав, гучність кожного), підказка кімнати за грою.
 */
class VoiceLiveController extends Controller
{
    public function __construct(private readonly RoomLive $live) {}

    public function live(Request $request, string $key): JsonResponse
    {
        return response()->json($this->live->live(
            $request->user(), $key,
            (int) $request->query('after_caption', 0), (int) $request->query('after_event', 0),
            $request->query('lang') !== null ? (string) $request->query('lang') : null,
        ));
    }

    public function captions(Request $request, string $key): JsonResponse
    {
        $data = $request->validate(['on' => ['required', 'boolean']]);
        $this->live->setCaptions($request->user(), $key, (bool) $data['on']);

        return response()->json(['captions_on' => (bool) $data['on']]);
    }

    public function caption(Request $request, string $key): JsonResponse
    {
        $request->validate(['audio' => ['required', 'file', 'max:2048', 'mimetypes:audio/webm,video/webm,audio/ogg,audio/mp4,audio/m4a,audio/x-m4a,audio/mpeg,audio/wav,audio/x-wav,application/octet-stream']]);

        return response()->json(['caption' => $this->live->caption($request->user(), $key, $request->file('audio'))]);
    }

    public function sounds(Request $request): JsonResponse
    {
        app(Plugins::class)->ensure('voice_soundboard');
        $key = $request->query('key');

        return response()->json($this->live->sounds($request->user(), is_string($key) && $key !== '' ? $key : null));
    }

    public function play(Request $request, string $key): JsonResponse
    {
        $data = $request->validate(['sound' => ['required', 'string', 'max:20']]);

        return response()->json(['sound' => $this->live->play($request->user(), $key, $data['sound'])]);
    }

    public function upload(Request $request): JsonResponse
    {
        $data = $request->validate([
            'file' => ['required', 'file', 'max:400', 'mimetypes:audio/mpeg,audio/ogg,audio/wav,audio/x-wav,audio/webm,video/webm,audio/mp4,audio/x-m4a'],
            'name' => ['required', 'string', 'min:1', 'max:40'],
            'emoji' => ['nullable', 'string', 'max:16'],
            'key' => ['nullable', 'string', 'max:40'],
        ], ['file.max' => 'Звук — до 400 КБ (кілька секунд).']);
        $sound = $this->live->upload($request->user(), $request->file('file'), $data['name'], $data['emoji'] ?? null, $data['key'] ?? null);
        Log::info('voice: sound uploaded', ['sound' => $sound->id, 'by' => $request->user()->id, 'group' => $sound->owner_type]);

        return response()->json(['sound' => $sound->toCard($request->user())], 201);
    }

    public function deleteSound(Request $request, VoiceSound $sound): JsonResponse
    {
        $this->live->deleteSound($request->user(), $sound);

        return response()->json(['ok' => true]);
    }

    /** Мій звук входу в голосові кімнати: набір, свій файл, вибране. */
    public function joinSound(Request $request, JoinSounds $sounds): JsonResponse
    {
        app(Plugins::class)->ensure('voice_join_sound');

        return response()->json($sounds->state($request->user()));
    }

    public function chooseJoinSound(Request $request, JoinSounds $sounds): JsonResponse
    {
        $data = $request->validate(['choice' => ['present', 'nullable', Rule::in([JoinSounds::OWN, ...array_keys(RoomLive::BUILTIN)])]]);
        $sounds->choose($request->user(), $data['choice']);

        return response()->json($sounds->state($request->user()));
    }

    public function uploadJoinSound(Request $request, JoinSounds $sounds): JsonResponse
    {
        $request->validate(['file' => ['required', 'file', 'max:5120', 'mimetypes:audio/mpeg,audio/ogg,audio/wav,audio/x-wav,audio/flac,audio/x-flac,audio/webm,video/webm,audio/mp4,audio/x-m4a,audio/aac,audio/x-aac,video/mp4']], ['file.max' => 'Файл завеликий: до 5 МБ.', 'file.mimetypes' => 'Потрібен звуковий файл.']);
        $sound = $sounds->upload($request->user(), $request->file('file'));
        Log::info('voice: join sound uploaded', ['sound' => $sound->id, 'by' => $request->user()->id]);

        return response()->json($sounds->state($request->user()), 201);
    }

    public function deleteJoinSound(Request $request, JoinSounds $sounds): JsonResponse
    {
        $sounds->deleteOwn($request->user());

        return response()->json($sounds->state($request->user()));
    }

    public function music(Request $request, VoiceRoom $room): JsonResponse
    {
        return response()->json(['music' => $this->live->music($request->user(), $room)]);
    }

    public function karaoke(Request $request, VoiceRoom $room): JsonResponse
    {
        return response()->json($this->live->karaoke($request->user(), $room));
    }

    public function record(Request $request, VoiceRoom $room): JsonResponse
    {
        $data = $request->validate(['on' => ['required', 'boolean']]);
        if ($data['on']) {
            $card = $this->live->startRecording($request->user(), $room);
            Log::info('voice: recording started', ['room' => $room->id, 'by' => $request->user()->id]);

            return response()->json(['recording' => $card]);
        }
        $this->live->stopRecording($request->user(), $room);
        Log::info('voice: recording stopped', ['room' => $room->id, 'by' => $request->user()->id]);

        return response()->json(['recording' => null]);
    }

    /** Налаштування голосу: рація (PTT) і її клавіша, шумодав, звуки панелі, гучність кожного, ШІ-підказки в чаті. */
    public function settings(Request $request): JsonResponse
    {
        return response()->json($this->settingsOf($request->user()));
    }

    public function saveSettings(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ptt' => ['sometimes', 'boolean'],
            'ptt_key' => ['sometimes', 'nullable', 'string', 'max:24'],
            'noise' => ['sometimes', 'boolean'],
            'noise_level' => ['sometimes', 'string', 'in:standard,rnnoise,deep'],
            'sounds_off' => ['sometimes', 'boolean'],
            'smart_replies' => ['sometimes', 'boolean'],
            'muted_hint' => ['sometimes', 'boolean'],
            'muted_hint_phone' => ['sometimes', 'boolean'],
            'volumes' => ['sometimes', 'array', 'max:200'],
            'volumes.*' => ['integer', 'min:0', 'max:200'],
        ]);
        $user = $request->user();
        $map = ['ptt' => 'voice_ptt', 'ptt_key' => 'voice_ptt_key', 'noise' => 'voice_noise', 'noise_level' => 'voice_noise_level', 'sounds_off' => 'voice_sounds_off', 'smart_replies' => 'smart_replies', 'muted_hint' => 'voice_muted_hint', 'muted_hint_phone' => 'voice_muted_hint_phone'];
        $prefs = [];
        foreach ($map as $field => $pref) {
            if (array_key_exists($field, $data)) {
                $prefs[$pref] = $data[$field];
            }
        }
        if (array_key_exists('volumes', $data)) {
            // Гучність кожного запам'ятовується; 100 — типова, її не зберігаємо.
            $volumes = (array) $user->pref('voice_volumes', []);
            foreach ($data['volumes'] as $id => $vol) {
                if (ctype_digit((string) $id)) {
                    if ((int) $vol === 100) {
                        unset($volumes[(string) $id]);
                    } else {
                        $volumes[(string) $id] = (int) $vol;
                    }
                }
            }
            $prefs['voice_volumes'] = array_slice($volumes, -200, null, true);
        }
        $user->mergePref($prefs);

        return response()->json($this->settingsOf($user->refresh()));
    }

    public function forGame(Request $request): JsonResponse
    {
        return response()->json(['suggestion' => app(Plugins::class)->on('voice_game_room') ? $this->live->forGame($request->user()) : null]);
    }

    /** @return array<string, mixed> */
    private function settingsOf(User $user): array
    {
        return [
            'ptt' => (bool) $user->pref('voice_ptt', false),
            'ptt_key' => $user->pref('voice_ptt_key') ?? 'Space',
            'noise' => (bool) $user->pref('voice_noise', true),
            // Рівень шумодава: standard — вбудований у браузер, rnnoise — сильніший і легкий, deep — DeepFilterNet3 (найкращий, важчий).
            'noise_level' => in_array($user->pref('voice_noise_level'), ['standard', 'rnnoise', 'deep'], true) ? $user->pref('voice_noise_level') : 'standard',
            // DeepFilterNet доступний, коли сервер завантажив модель (`php artisan voice:noise-assets`).
            'deep_url' => NoiseAssets::ready() ? url(NoiseAssets::url()) : null,
            'sounds_off' => (bool) $user->pref('voice_sounds_off', false),
            'smart_replies' => (bool) $user->pref('smart_replies', true),
            // «Вас не чути». На телефоні типово вимкнено: для неї мікрофон лишається зайнятим і з вимкненим звуком.
            'muted_hint' => (bool) $user->pref('voice_muted_hint', true),
            'muted_hint_phone' => (bool) $user->pref('voice_muted_hint_phone', false),
            'volumes' => (object) ((array) $user->pref('voice_volumes', [])),
        ];
    }
}
