<?php

namespace App\Http\Controllers;

use App\Models\PcCopy;
use App\Models\PcFpsReport;
use App\Models\PcGame;
use App\Models\User;
use App\Services\Pc\ChatOverlay;
use App\Services\Pc\GameFocus;
use App\Services\Pc\PcCopies;
use App\Services\Pc\PcFps;
use App\Services\Pc\PcLibrary;
use App\Services\Pc\PcRemote;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * ПК-програма: бібліотека ігор з лаунчерів, FPS у грі за залізом і «Не турбувати» на час гри.
 * Ті самі дії — на сайті, у застосунку (через міст) і в ПК-програмі.
 */
class PcController extends Controller
{
    public function __construct(private readonly Plugins $plugins) {}

    /** Сторінка «ПК-програма» на сайті: мої ігри, «Не турбувати» в грі, мої FPS і гарячі клавіші. */
    public function index(Request $request, PcLibrary $library, GameFocus $focus): Response
    {
        $user = $this->user($request);
        $games = $this->plugins->on('pc_library') && app(ModuleManager::class)->enabled('games');

        return Inertia::render('pc/index', [
            'library' => $games ? $library->forUser($user) : null,
            'focus' => $this->plugins->on('pc_focus') ? ['state' => $focus->state($user), 'settings' => $focus->settings($user), 'close_friends' => count((array) $user->pref('close_friends', []))] : null,
            'fps' => $games && $this->plugins->on('pc_fps') ? PcFpsReport::query()->where('user_id', $user->id)->latest('day')->limit(20)
                ->get(['title', 'gpu', 'avg_fps', 'low_fps', 'minutes', 'day'])
                ->map(fn (PcFpsReport $r) => [...$r->only(['title', 'gpu', 'avg_fps', 'low_fps', 'minutes']), 'day' => $r->day->toDateString()])->all() : [],
            'replay' => $this->plugins->on('pc_replay') && app(ModuleManager::class)->enabled('moments'),
            'hud' => $this->plugins->on('pc_hud'),
            'chat_overlay' => $this->plugins->on('pc_chat_overlay') && app(ModuleManager::class)->enabled('messages'),
            'remote' => $games && $this->plugins->on(PcRemote::PLUGIN),
            'report_shots' => $this->plugins->on('family_report_drafts') && app(ModuleManager::class)->enabled('families'),
        ]);
    }

    public function library(Request $request, PcLibrary $library): JsonResponse
    {
        $this->plugins->ensure('pc_library');

        return response()->json($library->forUser($this->user($request)));
    }

    public function syncLibrary(Request $request, PcLibrary $library): JsonResponse
    {
        $this->plugins->ensure('pc_library');
        $data = $request->validate([
            'games' => ['present', 'array', 'max:'.PcLibrary::MAX],
            'device' => ['nullable', 'uuid'],
            'name' => ['required_with:device', 'string', 'max:60'],
            'system' => ['required_with:device', 'string', 'max:16'],
            'games.*.launcher' => ['required', 'string', Rule::in(array_keys(PcGame::LAUNCHERS))],
            'games.*.key' => ['required', 'string', 'max:120'],
            'games.*.title' => ['required', 'string', 'max:160'],
            'games.*.last_played_at' => ['nullable', 'date'],
            'games.*.minutes' => ['nullable', 'integer', 'min:0', 'max:5000000'],
        ]);
        $user = $this->user($request);
        /** @var list<array{launcher: string, key: string, title: string, last_played_at?: string|null, minutes?: int|null}> $games */
        $games = array_values($data['games']);
        $device = isset($data['device']) ? ['id' => (string) $data['device'], 'name' => (string) $data['name'], 'system' => (string) $data['system']] : null;
        $count = $library->sync($user, $games, $device);
        Log::info('pc: library synced', ['user' => $user->id, 'games' => $count]);

        return response()->json($library->forUser($user));
    }

    public function forgetComputer(Request $request, string $device, PcLibrary $library): JsonResponse
    {
        $this->plugins->ensure('pc_library');
        $user = $this->user($request);
        $library->forget($user, $device);

        return response()->json($library->forUser($user));
    }

    /** Копії налаштувань з комп’ютерів людини. */
    public function copies(Request $request, PcCopies $copies): JsonResponse
    {
        $this->plugins->ensure(PcCopies::PLUGIN);

        return response()->json(['copies' => $copies->list($this->user($request))]);
    }

    public function saveCopy(Request $request, PcCopies $copies): JsonResponse
    {
        $this->plugins->ensure(PcCopies::PLUGIN);
        $data = $request->validate([
            'device' => ['required', 'uuid'],
            'platform' => ['required', 'string', Rule::in(['windows', 'mac', 'linux'])],
            'format' => ['required', 'integer', 'min:1', 'max:1000'],
            'data' => ['required', 'string', 'max:'.(PcCopies::MAX_BYTES * 2)],
        ]);
        $copy = $copies->save($this->user($request), $data['device'], $data['platform'], (int) $data['format'], $data['data']);

        return response()->json(['updated_at' => $copy->updated_at?->toIso8601String()]);
    }

    public function deleteCopy(Request $request, string $device): JsonResponse
    {
        $this->plugins->ensure(PcCopies::PLUGIN);
        PcCopy::query()->where('user_id', $this->user($request)->id)->where('device', $device)->delete();

        return response()->json(['ok' => true]);
    }

    public function fps(Request $request, PcFps $fps): JsonResponse
    {
        $this->plugins->ensure('pc_fps');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'avg_fps' => ['required', 'integer', 'min:1', 'max:1000'],
            'low_fps' => ['nullable', 'integer', 'min:1', 'max:1000'],
            'minutes' => ['required', 'integer', 'min:1', 'max:720'],
        ]);
        $row = $fps->report($this->user($request), $data['title'], (int) $data['avg_fps'], isset($data['low_fps']) ? (int) $data['low_fps'] : null, (int) $data['minutes']);

        return response()->json(['saved' => $row !== null, 'avg_fps' => $row?->avg_fps]);
    }

    public function focus(Request $request, GameFocus $focus): JsonResponse
    {
        $this->plugins->ensure('pc_focus');
        $user = $this->user($request);

        return response()->json(['focus' => $focus->state($user), 'settings' => $focus->settings($user), 'close_friends' => count((array) $user->pref('close_friends', []))]);
    }

    public function setFocus(Request $request, GameFocus $focus): JsonResponse
    {
        $this->plugins->ensure('pc_focus');
        $data = $request->validate(['on' => ['required', 'boolean'], 'game' => ['nullable', 'string', 'max:160']]);

        return response()->json($focus->set($this->user($request), (bool) $data['on'], $data['game'] ?? null));
    }

    public function focusSettings(Request $request, GameFocus $focus): JsonResponse
    {
        $this->plugins->ensure('pc_focus');
        $data = $request->validate([
            'focus_auto' => ['sometimes', 'boolean'],
            'focus_phone' => ['sometimes', 'boolean'],
            'focus_close_calls' => ['sometimes', 'boolean'],
        ]);

        return response()->json(['settings' => $focus->saveSettings($this->user($request), $data)]);
    }

    /** Нові повідомлення вибраних чатів для показу поверх гри (опитує ПК-програма, поки йде гра). */
    public function chatOverlay(Request $request, ChatOverlay $overlay): JsonResponse
    {
        $this->plugins->ensure('pc_chat_overlay');
        $data = $request->validate([
            'kinds' => ['required', 'array', 'max:3'],
            'kinds.*' => ['string', Rule::in(ChatOverlay::KINDS)],
            'after' => ['nullable', 'integer', 'min:0'],
            'during_focus' => ['nullable', 'boolean'],
            'during_stream' => ['nullable', 'boolean'],
        ]);
        /** @var list<string> $kinds */
        $kinds = array_values(array_unique($data['kinds']));

        return response()->json($overlay->poll($this->user($request), $kinds, isset($data['after']) ? (int) $data['after'] : null, $request->boolean('during_focus'), $request->boolean('during_stream')));
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
