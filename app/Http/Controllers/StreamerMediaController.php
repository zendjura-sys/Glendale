<?php

namespace App\Http\Controllers;

use App\Models\Game;
use App\Models\Livecast;
use App\Models\Moment;
use App\Models\User;
use App\Services\Broadcasts\MediaKit;
use App\Services\Broadcasts\StreamHighlights;
use App\Services\Media\CoverMaker;
use App\Services\Moments\MomentFiles;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Група 8B для стримера: ШІ-таймкоди ефіру з нарізкою в «Моменти», ШІ-обкладинки (ефір, допис,
 * «Момент») і медіакит для спонсорів. Ті самі дії — на сайті, у застосунку й ПК (/api/v1/site/…).
 */
class StreamerMediaController extends Controller
{
    public function __construct(private readonly StreamHighlights $highlights) {}

    private function host(Request $request, Livecast $livecast): void
    {
        abort_unless($livecast->host_id === $request->user()->id || $request->user()->isStaff(), 403, 'Лише ведучий бачить таймкоди свого ефіру.');
    }

    public function highlights(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('stream_highlights');
        $this->host($request, $livecast);

        return response()->json(['highlights' => $this->highlights->list($livecast)]);
    }

    /** Знайти таймкоди заново (наприклад, коли глядачі доставили міток у записі). */
    public function detectHighlights(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('stream_highlights');
        $this->host($request, $livecast);
        abort_if($livecast->isLive(), 422, 'Таймкоди з’являться після завершення ефіру.');
        $this->highlights->detect($livecast);

        return response()->json(['highlights' => $this->highlights->list($livecast->fresh() ?? $livecast)]);
    }

    public function cutHighlight(Request $request, Livecast $livecast, int $index): JsonResponse
    {
        app(Plugins::class)->ensure('stream_highlights');
        $this->host($request, $livecast);

        return response()->json($this->highlights->cut($livecast, $request->user(), $index));
    }

    /**
     * ШІ-обкладинка: для ефіру й «Моменту» одразу ставиться їм, для допису — картинка, яку додають до допису.
     */
    public function cover(Request $request, CoverMaker $covers): JsonResponse
    {
        app(Plugins::class)->ensure('stream_covers');
        $data = $request->validate([
            'target' => ['required', Rule::in(['livecast', 'moment', 'post'])],
            'id' => ['nullable', 'integer', 'min:1'],
            'title' => ['nullable', 'string', 'max:120'],
            'caption' => ['nullable', 'string', 'max:40'],
            'game' => ['nullable', 'string', 'max:120'],
        ]);
        $user = $request->user();
        $game = ($data['game'] ?? null) ? Game::query()->where('slug', $data['game'])->orWhere('name', $data['game'])->first() : null;

        if ($data['target'] === 'livecast') {
            $livecast = Livecast::query()->findOrFail((int) ($data['id'] ?? 0));
            abort_unless($livecast->host_id === $user->id, 403, 'Обкладинку ефіру змінює лише ведучий.');
            $game ??= $livecast->category ? Game::query()->where('name', $livecast->category)->first() : null;
            $title = trim((string) ($data['title'] ?? '')) ?: $livecast->title;
            $caption = trim((string) ($data['caption'] ?? '')) ?: $covers->caption($title, $game, $livecast->category);
            $old = $livecast->cover_path;
            $path = $covers->make('livecasts', $title, $caption, $game);
            $livecast->forceFill(['cover_path' => $path])->save();
            if ($old !== null) {
                Storage::disk('public')->delete($old);
            }
        } elseif ($data['target'] === 'moment') {
            $moment = Moment::query()->with('game')->findOrFail((int) ($data['id'] ?? 0));
            abort_unless($moment->user_id === $user->id, 403, 'Обкладинку «Моменту» змінює лише автор.');
            $game ??= $moment->game;
            $title = trim((string) ($data['title'] ?? '')) ?: $moment->title;
            $caption = trim((string) ($data['caption'] ?? '')) ?: $covers->caption($title, $game);
            // Тло — кадр самого кліпу (його поточна обкладинка), а без нього — арт гри.
            $files = app(MomentFiles::class);
            $frame = $files->locate($moment, 'poster');
            $frame = $frame !== null ? (@imagecreatefromstring((string) file_get_contents($frame)) ?: null) : $moment->thumbnail;
            $path = $covers->make('moments', $title, $caption, $game, $frame);
            $moment->forceFill(['thumbnail' => Storage::disk('public')->url($path)])->save();
            $files->sync($moment);

            return response()->json(['url' => $files->url($moment, 'poster'), 'caption' => $caption]);
        } else {
            $title = trim((string) ($data['title'] ?? ''));
            abort_if($title === '', 422, 'Напишіть заголовок обкладинки.');
            $caption = trim((string) ($data['caption'] ?? '')) ?: $covers->caption($title, $game);
            $path = $covers->make('posts/'.$user->id, $title, $caption, $game);
        }

        return response()->json(['url' => Storage::disk('public')->url($path), 'caption' => $caption]);
    }

    /** Медіакит людини: дані, посилання і чи відкрите воно. */
    public function mediaKit(Request $request, MediaKit $kit): JsonResponse|RedirectResponse
    {
        app(Plugins::class)->ensure('media_kit');
        // Посилання «Медіакит» на сайті — одразу на свою сторінку.
        if (! $request->expectsJson()) {
            return redirect('/media-kit/'.$request->user()->username);
        }

        return response()->json(['kit' => $kit->for($request->user())]);
    }

    public function shareMediaKit(Request $request, MediaKit $kit): JsonResponse
    {
        app(Plugins::class)->ensure('media_kit');
        $data = $request->validate(['public' => ['required', 'boolean']]);
        $user = $request->user();
        $user->forceFill(['preferences' => [...($user->preferences ?? []), 'media_kit_public' => (bool) $data['public']]])->save();

        return response()->json(['kit' => $kit->for($user)]);
    }

    /** Сторінка медіакиту за посиланням: відкрита всім, якщо власник поділився; ?print=1 — версія для PDF. */
    public function showMediaKit(Request $request, string $username, MediaKit $kit): Response
    {
        app(Plugins::class)->ensure('media_kit');
        $user = User::query()->where('username', $username)->firstOrFail();
        $viewer = $request->user();
        abort_unless(MediaKit::isPublic($user) || $viewer?->id === $user->id || (bool) $viewer?->isStaff(), 404);

        return Inertia::render('media-kit/show', [
            'kit' => $kit->for($user),
            'mine' => $viewer?->id === $user->id,
            'print' => $request->boolean('print'),
        ]);
    }
}
