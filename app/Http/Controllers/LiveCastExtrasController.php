<?php

namespace App\Http\Controllers;

use App\Models\Livecast;
use App\Models\LivecastSchedule;
use App\Models\User;
use App\Services\Broadcasts\CoStream;
use App\Services\Broadcasts\LiveCastExtras;
use App\Services\Broadcasts\LiveCastService;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

/**
 * LiveCast, група 8: цілі, «Ставка ефіру», гість в ефірі, рейд, розклад і підсумок.
 * Ті самі дії — на сайті (/livecast/…), у застосунку й ПК (/api/v1/site/livecast/…).
 */
class LiveCastExtrasController extends Controller
{
    public function __construct(
        private readonly LiveCastExtras $extras,
        private readonly LiveCastService $streams,
    ) {}

    private function state(Request $request, Livecast $livecast): JsonResponse
    {
        $fromApp = $request->is('api/*') || str_contains((string) $request->userAgent(), 'Flutter');

        return response()->json($this->streams->state($livecast->fresh() ?? $livecast, $request->user(), $fromApp));
    }

    public function goals(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast');
        $data = $request->validate([
            'goals' => ['present', 'array', 'max:3'],
            'goals.*.kind' => ['required', Rule::in(array_keys(LiveCastExtras::GOALS))],
            'goals.*.target' => ['required', 'integer', 'min:1', 'max:1000000'],
        ]);
        $this->extras->setGoals($livecast, $request->user(), $data['goals']);

        return $this->state($request, $livecast);
    }

    /** Віджет цілей для студії (OBS / ПК-студія — «браузерне джерело»): прозорий, оновлюється сам. */
    public function goalsWidget(Livecast $livecast): Response
    {
        app(Plugins::class)->ensure('livecast');

        return response()->view('livecast.goals-widget', ['livecast' => $livecast, 'goals' => $this->extras->goals($livecast)])
            ->header('Content-Security-Policy', 'frame-ancestors *');
    }

    /** Цілі для віджета (опитування раз на 10 с). */
    public function goalsData(Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast');

        return response()->json(['goals' => $this->extras->goals($livecast), 'live' => $livecast->isLive()]);
    }

    /** Прозорий віджет «Чат ефіру» для браузерного джерела студії. */
    public function chatWidget(Livecast $livecast): Response
    {
        app(Plugins::class)->ensure('livecast');

        return response()->view('livecast.chat-widget', ['livecast' => $livecast, 'messages' => $this->extras->widgetChat($livecast)])
            ->header('Content-Security-Policy', 'frame-ancestors *');
    }

    /** Нові повідомлення чату після after (опитування раз на 3 с). */
    public function chatData(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast');

        return response()->json(['messages' => $this->extras->widgetChat($livecast, max(0, (int) $request->query('after', '0'))), 'live' => $livecast->isLive()]);
    }

    /** Прозорий віджет «Нові підписники»: сповіщення про кожну нову підписку за ефір. */
    public function subscribersWidget(Livecast $livecast): Response
    {
        app(Plugins::class)->ensure('livecast');

        return response()->view('livecast.subscribers-widget', ['livecast' => $livecast, 'subscribers' => $this->extras->widgetSubscribers($livecast)])
            ->header('Content-Security-Policy', 'frame-ancestors *');
    }

    public function subscribersData(Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast');

        return response()->json(['subscribers' => $this->extras->widgetSubscribers($livecast), 'live' => $livecast->isLive()]);
    }

    /** Прозорий віджет «Момент дня»: кліп стримера з «Моментів» (оновлюється щохвилини). */
    public function momentWidget(Livecast $livecast): Response
    {
        app(Plugins::class)->ensure('livecast');
        abort_unless(app(ModuleManager::class)->enabled('moments'), 404);

        return response()->view('livecast.moment-widget', ['moment' => $this->extras->widgetMoment($livecast)])
            ->header('Content-Security-Policy', 'frame-ancestors *');
    }

    public function openPoll(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_poll');
        $data = $request->validate([
            'question' => ['nullable', 'string', 'max:120'],
            'options' => ['required', 'array', 'min:2', 'max:5'],
            'options.*' => ['required', 'string', 'max:60'],
            'minutes' => ['nullable', 'integer', 'min:1', 'max:30'],
        ]);
        $this->extras->openPoll($livecast, $request->user(), (string) ($data['question'] ?? ''), $data['options'], (int) ($data['minutes'] ?? 3));

        return $this->state($request, $livecast);
    }

    public function vote(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_poll');
        $data = $request->validate(['option' => ['required', 'integer', 'min:0', 'max:4']]);
        $this->extras->vote($livecast, $request->user(), (int) $data['option']);

        return $this->state($request, $livecast);
    }

    public function closePoll(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_poll');
        $this->extras->closePoll($livecast, $request->user());

        return $this->state($request, $livecast);
    }

    public function requestGuest(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_guests');
        $data = $request->validate(['camera' => ['nullable', 'boolean'], 'note' => ['nullable', 'string', 'max:120']]);
        $this->extras->requestGuest($livecast, $request->user(), (bool) ($data['camera'] ?? false), $data['note'] ?? null);

        return $this->state($request, $livecast);
    }

    public function cancelGuest(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_guests');
        $this->extras->cancelGuest($livecast, $request->user());

        return $this->state($request, $livecast);
    }

    public function invite(Request $request, Livecast $livecast, int $guest): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_guests');
        $this->extras->invite($livecast, $request->user(), User::query()->findOrFail($guest));

        return $this->state($request, $livecast);
    }

    public function dropGuest(Request $request, Livecast $livecast, int $guest): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_guests');
        $this->extras->dropGuest($livecast, $request->user(), User::query()->findOrFail($guest));

        return $this->state($request, $livecast);
    }

    public function raidTargets(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_raid');
        abort_unless($livecast->host_id === $request->user()->id || $request->user()->isStaff(), 403);

        return response()->json(['targets' => $this->extras->raidTargets($livecast, $request->user())]);
    }

    public function raid(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_raid');
        $data = $request->validate(['target' => ['required', 'integer']]);
        $target = Livecast::query()->findOrFail((int) $data['target']);
        $viewers = $this->streams->card($livecast)['viewers'];
        $sent = $this->extras->raid($livecast, $request->user(), $target, (int) $viewers);

        return response()->json(['raid' => ['to' => $target->id, 'viewers' => $sent]]);
    }

    public function summary(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast');

        return response()->json(['summary' => $this->extras->summary($livecast, $request->user()), 'broadcast' => $this->streams->card($livecast)]);
    }

    public function publishSummary(Request $request, Livecast $livecast): JsonResponse
    {
        app(Plugins::class)->ensure('livecast');
        $post = $this->extras->publishSummary($livecast, $request->user());

        return response()->json(['post' => ['id' => $post->id, 'url' => '/posts/'.$post->id]], 201);
    }

    public function schedule(Request $request): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_schedule');

        return response()->json([
            'mine' => $this->extras->upcoming($request->user()),
            'upcoming' => $this->extras->upcoming(),
        ]);
    }

    public function storeSchedule(Request $request): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_schedule');
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:80'],
            'category' => ['nullable', 'string', 'max:60'],
            'starts_at' => ['required', 'date'],
        ]);
        $this->extras->schedule($request->user(), $data['title'], $data['category'] ?? null, Carbon::parse($data['starts_at']));

        return $this->schedule($request);
    }

    public function destroySchedule(Request $request, LivecastSchedule $schedule): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_schedule');
        $this->extras->unschedule($schedule, $request->user());

        return $this->schedule($request);
    }

    // ---- Спільний ефір (2–4 стримери) і рестрім ----

    public function costreamCandidates(Request $request, Livecast $livecast, CoStream $co): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_costream');
        abort_unless($livecast->host_id === $request->user()->id, 403, 'Це може лише ведучий ефіру.');

        return response()->json(['friends' => $co->candidates($livecast, $request->user())]);
    }

    public function costreamInvite(Request $request, Livecast $livecast, int $user, CoStream $co): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_costream');
        $co->invite($livecast, $request->user(), User::query()->findOrFail($user));

        return $this->state($request, $livecast);
    }

    public function costreamAccept(Request $request, Livecast $livecast, CoStream $co): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_costream');
        $co->accept($livecast, $request->user());

        return $this->state($request, $livecast);
    }

    /** Без {user} — іду сам (чи відхиляю запрошення); з {user} — ведучий прибирає співведучого. */
    public function costreamLeave(Request $request, Livecast $livecast, CoStream $co, ?int $user = null): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_costream');
        $co->leave($livecast, $request->user(), $user === null ? $request->user() : User::query()->findOrFail($user));

        return $this->state($request, $livecast);
    }

    public function costreamLayout(Request $request, Livecast $livecast, CoStream $co): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_costream');
        $data = $request->validate(['layout' => ['required', Rule::in(['grid', 'focus'])], 'focus' => ['nullable', 'integer', 'min:1']]);
        $co->layout($livecast, $request->user(), $data['layout'], isset($data['focus']) ? (int) $data['focus'] : null);

        return $this->state($request, $livecast);
    }

    /** Мої запрошення в спільні ефіри, що йдуть зараз. */
    public function costreamInvites(Request $request, CoStream $co): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_costream');

        return response()->json(['invites' => $co->invites($request->user())]);
    }

    /** ПК-студія повідомляє, куди ще йде рестрім (без адрес і ключів — лише назви платформ). */
    public function restream(Request $request, Livecast $livecast, CoStream $co): JsonResponse
    {
        app(Plugins::class)->ensure('livecast_restream');
        $data = $request->validate(['platforms' => ['present', 'array', 'max:8'], 'platforms.*' => ['string', Rule::in(array_keys(CoStream::PLATFORMS))]]);
        $co->restream($livecast, $request->user(), $data['platforms']);

        return $this->state($request, $livecast);
    }
}
