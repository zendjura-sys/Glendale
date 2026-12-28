<?php

namespace App\Http\Middleware;

use App\Support\NetworkModes;
use Closure;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

/**
 * Шлях новачка: GameCon+ відкривається після шостого дня. До того — сторінка з поясненням і кнопкою
 * «Відкрити все». Подарунки, промокоди й уже почата оплата працюють завжди.
 */
class EnsurePlusOpen
{
    public function __construct(private readonly NetworkModes $modes) {}

    public function handle(Request $request, Closure $next): Response
    {
        if ($this->modes->plusOpen($request->user())) {
            return $next($request);
        }
        $message = 'GameCon+ відкриється після шостого дня. Або відкрийте все зараз — у лобі.';
        if ($request->expectsJson() || ! $request->isMethod('GET')) {
            abort(403, $message);
        }

        return Inertia::render('plus/later', ['path' => $this->modes->simpleCard($request->user())])->toResponse($request)->setStatusCode(403);
    }
}
