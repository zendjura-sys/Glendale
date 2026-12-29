<?php

namespace App\Http\Controllers;

use App\Models\Call;
use App\Models\Conversation;
use App\Models\User;
use App\Services\Pc\GameFocus;
use App\Services\Voice\CallPlans;
use App\Services\Voice\Calls;
use App\Services\Voice\LiveKit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Дзвінки в бесідах (JSON для сайту й застосунку): почати, приєднатися, відхилити, покласти слухавку.
 */
class CallController extends Controller
{
    public function __construct(
        private readonly Calls $calls,
        private readonly LiveKit $livekit,
    ) {}

    public function show(Request $request, Conversation $conversation): JsonResponse
    {
        abort_if($conversation->participantFor($this->user($request)) === null, 404);

        return response()->json(['call' => $this->calls->stateFor($conversation)]);
    }

    /** Хто зараз дзвонить людині — для програм без push (ПК): показати дзвінок поверх будь-якого розділу. */
    public function incoming(Request $request): JsonResponse
    {
        $user = $request->user();
        $focus = app(GameFocus::class);
        // «Не турбувати» в грі: ПК показує лише дзвінки від близьких, решта — у зведенні після гри.
        $calls = array_map(fn (array $c) => [...$c, 'close' => $focus->isClose($user, isset($c['caller']['id']) ? (int) $c['caller']['id'] : null)], $this->calls->incoming($user));

        return response()->json(['calls' => $calls, 'focus' => $focus->active($user), 'current' => $this->calls->current($user)]);
    }

    /** Дзвінок, у якому людина вже розмовляє на іншому своєму пристрої. */
    public function current(Request $request): JsonResponse
    {
        return response()->json(['current' => $this->calls->current($this->user($request))]);
    }

    public function start(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $this->user($request);
        abort_if($conversation->participantFor($user) === null, 404);
        abort_unless($this->calls->canCall($conversation, $user), 403, 'Ви не можете зателефонувати цьому користувачу.');
        abort_unless($this->livekit->configured(), 503, 'Дзвінки ще не налаштовані адміністратором.');

        $data = $request->validate(['plan' => ['nullable', 'integer']]);
        $quiet = isset($data['plan']) && app(CallPlans::class)->open($conversation, (int) $data['plan']);
        abort_if(isset($data['plan']) && ! $quiet && $this->calls->live($conversation) === null, 422, 'Зайти можна за 10 хвилин до початку й до трьох годин після нього.');

        return response()->json($this->calls->start($conversation, $user, Calls::device($request), $quiet));
    }

    public function join(Request $request, Call $call): JsonResponse
    {
        $user = $this->live($request, $call);
        abort_unless($this->livekit->configured(), 503, 'Дзвінки ще не налаштовані адміністратором.');

        $data = $request->validate(['move' => ['nullable', 'boolean'], 'link' => ['nullable', 'string', 'max:16']]);

        return response()->json($this->calls->join($call, $user, Calls::device($request), (bool) ($data['move'] ?? false), $data['link'] ?? null));
    }

    public function decline(Request $request, Call $call): JsonResponse
    {
        $this->calls->decline($call, $this->live($request, $call));

        return response()->json(['ok' => true]);
    }

    public function leave(Request $request, Call $call): JsonResponse
    {
        $user = $this->user($request);
        abort_if($call->conversation?->participantFor($user) === null, 404);
        $this->calls->leave($call, $user, $request->validate(['link' => ['nullable', 'string', 'max:16']])['link'] ?? null);

        return response()->json(['ok' => true]);
    }

    /** Учасник бесіди, а дзвінок ще триває. */
    private function live(Request $request, Call $call): User
    {
        $user = $this->user($request);
        abort_if($call->conversation?->participantFor($user) === null, 404);
        abort_unless($call->isLive(), 410, 'Дзвінок уже завершено.');

        return $user;
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }
}
