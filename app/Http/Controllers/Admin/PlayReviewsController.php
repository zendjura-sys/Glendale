<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Billing\GooglePlay;
use App\Services\Billing\GooglePlayException;
use App\Services\Billing\PlayReviews;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/** Адмінка → Відгуки Google Play: список, фільтр «без відповіді» й відповідь від імені GameCon. */
class PlayReviewsController extends Controller
{
    public function __construct(private readonly PlayReviews $reviews) {}

    public function index(Request $request, GooglePlay $play): Response
    {
        $filters = $request->validate([
            'show' => ['nullable', Rule::in(['all', 'unanswered'])],
            'stars' => ['nullable', 'integer', 'between:1,5'],
        ]);
        $show = $filters['show'] ?? 'unanswered';
        $stars = isset($filters['stars']) ? (int) $filters['stars'] : null;
        $data = $this->reviews->all();
        $items = collect($data['items']);

        return Inertia::render('admin/play-reviews', [
            'configured' => $this->reviews->configured(),
            'package' => $play->package(),
            'show' => $show,
            'stars' => $stars,
            'summary' => [
                'total' => $items->count(),
                'unanswered' => $items->where('answered', false)->count(),
                'average' => $items->isEmpty() ? null : round((float) $items->avg('stars'), 1),
            ],
            'reviews' => $items
                ->when($show === 'unanswered', fn ($list) => $list->where('answered', false))
                ->when($stars !== null, fn ($list) => $list->where('stars', $stars))
                ->values()->all(),
            'fetchedAt' => $data['fetched_at'],
            'error' => $data['error'],
            'replyMax' => PlayReviews::REPLY_MAX,
        ]);
    }

    public function refresh(): RedirectResponse
    {
        $data = $this->reviews->all(refresh: true);
        Inertia::flash('toast', $data['error'] === null
            ? ['type' => 'success', 'message' => 'Список відгуків оновлено.']
            : ['type' => 'error', 'message' => $data['error']]);

        return back();
    }

    public function reply(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'id' => ['required', 'string', 'max:200', 'regex:/^[A-Za-z0-9_\-:.=]+$/'],
            'text' => ['required', 'string', 'max:'.PlayReviews::REPLY_MAX],
        ], ['text.required' => 'Напишіть відповідь.', 'text.max' => 'Google Play приймає відповіді до '.PlayReviews::REPLY_MAX.' символів.']);
        abort_unless($this->reviews->configured(), 404);
        try {
            $reply = $this->reviews->reply($data['id'], trim($data['text']));
        } catch (GooglePlayException $e) {
            Log::warning('admin: google play review reply failed', ['review' => $data['id'], 'reason' => $e->getMessage(), 'by' => $request->user()?->id]);

            throw ValidationException::withMessages(['text' => $e->getMessage()]);
        }
        // Відповідь публічна, тож у журналі лишаємо й текст: видно, хто що написав від імені GameCon.
        Log::info('admin: google play review reply', ['review' => $data['id'], 'text' => $reply['text'], 'by' => $request->user()?->id]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Відповідь надіслано в Google Play.']);

        return back();
    }
}
