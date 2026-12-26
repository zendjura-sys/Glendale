<?php

namespace App\Http\Controllers;

use App\Models\Movie;
use App\Services\Cinema\Waiting;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** «Чекаю»: список виходів (кіно й ігри зі списку бажаного) і кнопка на сторінці тайтлу. */
class WaitingController extends Controller
{
    public function __construct(private readonly Waiting $waiting) {}

    public function index(Request $request): Response|JsonResponse
    {
        app(Plugins::class)->ensure('waiting_list');
        $items = $this->waiting->list($request->user());
        if ($request->wantsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['items' => $items]);
        }

        return Inertia::render('waiting/index', ['items' => $items]);
    }

    public function store(Request $request, Movie $movie): RedirectResponse|JsonResponse
    {
        app(Plugins::class)->ensure('waiting_list');
        $data = $request->validate([
            'label' => ['nullable', 'string', 'max:60'],
            'release_on' => ['nullable', 'date', 'after_or_equal:2000-01-01', 'before:2100-01-01'],
        ]);
        $this->waiting->wait($request->user(), $movie, $data['label'] ?? null, $data['release_on'] ?? null);

        return $this->done($request, $movie, 'Додано в «Чекаю» — нагадаємо в день виходу.');
    }

    public function destroy(Request $request, Movie $movie): RedirectResponse|JsonResponse
    {
        app(Plugins::class)->ensure('waiting_list');
        $this->waiting->stop($request->user(), $movie);

        return $this->done($request, $movie, 'Прибрано з «Чекаю».');
    }

    private function done(Request $request, Movie $movie, string $message): RedirectResponse|JsonResponse
    {
        if ($request->wantsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['message' => $message, 'waiting' => $this->waiting->movieState($request->user(), $movie)]);
        }

        return back()->with('success', $message);
    }
}
