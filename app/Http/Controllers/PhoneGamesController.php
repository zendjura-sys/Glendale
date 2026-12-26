<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Presence\PhoneGames;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «Ігри на телефоні»: каталог для розпізнавання й «Показувати друзям». */
class PhoneGamesController extends Controller
{
    public function __construct(private readonly PhoneGames $games, Plugins $plugins)
    {
        $plugins->ensure(PhoneGames::PLUGIN);
    }

    public function index(Request $request): JsonResponse
    {
        return $this->state($this->user($request));
    }

    public function share(Request $request): JsonResponse
    {
        $data = $request->validate([
            'packages' => ['present', 'array', 'max:'.PhoneGames::MAX],
            'packages.*' => ['string', 'max:160', 'regex:/^[A-Za-z0-9_.]+$/'],
        ]);
        $user = $this->user($request);
        $this->games->share($user, array_values($data['packages']));

        return $this->state($user);
    }

    public function forget(Request $request): JsonResponse
    {
        $user = $this->user($request);
        $this->games->forget($user);

        return $this->state($user);
    }

    private function state(User $user): JsonResponse
    {
        $state = $this->games->forUser($user);

        // Порожній список друзів — теж об’єкт, а не масив.
        return response()->json([...$state, 'friends' => (object) $state['friends']]);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
