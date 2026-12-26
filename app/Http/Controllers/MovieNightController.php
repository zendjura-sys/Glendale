<?php

namespace App\Http\Controllers;

use App\Models\MovieNight;
use App\Models\User;
use App\Services\Cinema\MovieNights;
use App\Services\FriendshipService;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** Кіновечір: голосування друзів за фільм і спільний перегляд у призначений час. */
class MovieNightController extends Controller
{
    public function __construct(private readonly MovieNights $nights) {}

    public function index(Request $request, FriendshipService $friendships): Response|JsonResponse
    {
        app(Plugins::class)->ensure('movie_night');
        $user = $request->user();
        $props = [
            'nights' => $this->nights->list($user),
            'friends' => $friendships->friendsQuery($user)->orderBy('first_name')->limit(200)->get()->map(fn (User $f) => $f->toCard())->values(),
            'focus' => $request->integer('night') ?: null,
        ];

        return $request->is('api/*') || ($request->wantsJson() && ! $request->header('X-Inertia'))
            ? response()->json($props)
            : Inertia::render('cinema/nights', $props);
    }

    public function store(Request $request): JsonResponse
    {
        app(Plugins::class)->ensure('movie_night');
        $data = $request->validate([
            'title' => ['required', 'string', 'min:2', 'max:80'],
            'starts_at' => ['required', 'date', 'after:now', 'before:+60 days'],
            'movies' => ['required', 'array', 'min:1', 'max:'.MovieNights::MAX_OPTIONS],
            'movies.*' => ['integer'],
            'guests' => ['required', 'array', 'min:1', 'max:'.MovieNights::MAX_GUESTS],
            'guests.*' => ['integer'],
        ]);
        $night = $this->nights->create(
            $request->user(),
            trim($data['title']),
            UserTime::parse($data['starts_at'])->toImmutable(),
            array_values(array_map('intval', $data['movies'])),
            array_values(array_map('intval', $data['guests'])),
        );

        return response()->json(['message' => 'Кіновечір створено — друзі отримали запрошення.', 'night' => $this->nights->state($night, $request->user())], 201);
    }

    public function show(Request $request, MovieNight $night): JsonResponse
    {
        app(Plugins::class)->ensure('movie_night');
        abort_unless($this->nights->isGuest($night, $request->user()), 404);

        return response()->json(['night' => $this->nights->state($night, $request->user())]);
    }

    public function vote(Request $request, MovieNight $night): JsonResponse
    {
        app(Plugins::class)->ensure('movie_night');
        $data = $request->validate(['movie_id' => ['required', 'integer']]);
        $this->nights->vote($night, $request->user(), (int) $data['movie_id']);

        return response()->json(['message' => 'Голос зараховано.', 'night' => $this->nights->state($night, $request->user())]);
    }

    public function start(Request $request, MovieNight $night): JsonResponse
    {
        app(Plugins::class)->ensure('movie_night');
        abort_unless($night->host_id === $request->user()->id, 403, 'Почати може лише ведучий.');
        $night = $this->nights->start($night);

        return response()->json(['message' => 'Починаємо! Кімнату спільного перегляду відкрито.', 'night' => $this->nights->state($night, $request->user())]);
    }

    public function destroy(Request $request, MovieNight $night): JsonResponse
    {
        app(Plugins::class)->ensure('movie_night');
        $this->nights->cancel($night, $request->user());

        return response()->json(['message' => 'Кіновечір скасовано.']);
    }
}
