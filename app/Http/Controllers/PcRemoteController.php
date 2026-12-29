<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Pc\PcLibrary;
use App\Services\Pc\PcRemote;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

/** Запуск гри на ПК з телефона. Усе — в межах одного акаунта: комп’ютери й команди інших людей сюди не потрапляють. */
class PcRemoteController extends Controller
{
    public function __construct(private readonly PcRemote $remote) {}

    /** Мої комп’ютери, де запуск дозволено; ?slug= — лише для однієї гри каталогу. */
    public function index(Request $request, Plugins $plugins): JsonResponse
    {
        $plugins->ensure(PcRemote::PLUGIN);
        $slug = $request->query('slug');

        return response()->json(['devices' => $this->remote->devices($this->user($request), is_string($slug) && $slug !== '' ? $slug : null)]);
    }

    public function beat(Request $request, Plugins $plugins): JsonResponse
    {
        $plugins->ensure(PcRemote::PLUGIN);
        $data = $request->validate([
            'device' => ['required', 'uuid'],
            'name' => ['required', 'string', 'max:60'],
            'games' => ['nullable', 'array', 'max:'.PcLibrary::MAX],
            'games.*' => ['string', 'max:140'],
        ]);

        return response()->json($this->remote->beat($this->user($request), $data['device'], $data['name'], isset($data['games']) ? array_values($data['games']) : null));
    }

    public function launch(Request $request, Plugins $plugins): JsonResponse
    {
        $plugins->ensure(PcRemote::PLUGIN);
        $data = $request->validate(['device' => ['required', 'uuid'], 'game' => ['required', 'string', 'max:140']]);
        $user = $this->user($request);
        $id = $this->remote->launch($user, $data['device'], $data['game']);
        Log::info('pc: remote launch', ['user' => $user->id, 'command' => $id]);

        return response()->json(['id' => $id, 'status' => $this->remote->status($user, $id)]);
    }

    public function status(Request $request, Plugins $plugins, string $command): JsonResponse
    {
        $plugins->ensure(PcRemote::PLUGIN);

        return response()->json(['status' => $this->remote->status($this->user($request), $command)]);
    }

    public function result(Request $request, Plugins $plugins, string $command): JsonResponse
    {
        $plugins->ensure(PcRemote::PLUGIN);
        $data = $request->validate(['device' => ['required', 'uuid'], 'status' => ['required', 'string', Rule::in(PcRemote::RESULTS)]]);
        $this->remote->result($this->user($request), $data['device'], $command, $data['status']);

        return response()->json(['ok' => true]);
    }

    /** Без перевірки плагіна: прибрати свій комп’ютер можна завжди. */
    public function forget(Request $request, string $device): JsonResponse
    {
        $this->remote->forget($this->user($request), $device);

        return response()->json(['ok' => true]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
