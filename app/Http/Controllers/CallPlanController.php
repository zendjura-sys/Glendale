<?php

namespace App\Http\Controllers;

use App\Models\CallPlan;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\MessengerPresenter;
use App\Services\Moderation\ContentFilter;
use App\Services\Voice\CallPlans;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** «Запланувати дзвінок»: створити, змінити, скасувати, відповісти «Буду / Не зможу». */
class CallPlanController extends Controller
{
    public function __construct(
        private readonly CallPlans $plans,
        private readonly MessengerPresenter $presenter,
        private readonly ContentFilter $filter,
        Plugins $plugins,
    ) {
        $plugins->ensure('call_plans');
    }

    /** Події групи цього чату, до яких можна прив’язати дзвінок. */
    public function events(Request $request, Conversation $conversation): JsonResponse
    {
        abort_if($conversation->participantFor($request->user()) === null, 404);

        return response()->json(['events' => $this->plans->events($conversation, $request->user())]);
    }

    public function store(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $request->user();
        abort_if($conversation->participantFor($user) === null, 404);
        $data = $request->validate([
            'event' => ['nullable', 'string', 'max:40'],
            'title' => ['required_without:event', 'nullable', 'string', 'min:2', 'max:120'],
            'at' => ['required_without:event', 'nullable', 'date'],
        ]);
        $title = isset($data['title']) ? (string) $this->filter->guardMessage($user, $conversation, trim($data['title'])) : null;

        return $this->card($this->plans->create($conversation, $user, $title, $data['at'] ?? null, $data['event'] ?? null), 201);
    }

    public function update(Request $request, Conversation $conversation, Message $message): JsonResponse
    {
        $plan = $this->plan($request, $conversation, $message, manage: true);
        $data = $request->validate(['title' => ['required', 'string', 'min:2', 'max:120'], 'at' => ['required', 'date']]);
        $this->plans->update($plan, $request->user(), (string) $this->filter->guardMessage($request->user(), $conversation, trim($data['title'])), $data['at']);

        return $this->card($message);
    }

    public function destroy(Request $request, Conversation $conversation, Message $message): JsonResponse
    {
        $this->plans->cancel($this->plan($request, $conversation, $message, manage: true), $request->user());

        return $this->card($message);
    }

    public function answer(Request $request, Conversation $conversation, Message $message): JsonResponse
    {
        $plan = $this->plan($request, $conversation, $message);
        $data = $request->validate(['going' => ['present', 'nullable', 'boolean']]);
        $this->plans->answer($plan, $request->user(), $data['going'] === null ? null : (bool) $data['going']);

        return $this->card($message);
    }

    /** Керує автор картки або адміністратор бесіди. */
    private function plan(Request $request, Conversation $conversation, Message $message, bool $manage = false): CallPlan
    {
        $me = $conversation->participantFor($request->user());
        abort_if($me === null || $message->conversation_id !== $conversation->id || $message->trashed(), 404);
        abort_if($manage && $message->user_id !== $request->user()->id && ! ($conversation->isGroup() && $me->canManage()), 403);

        return CallPlan::query()->with(['message', 'conversation'])->where('message_id', $message->id)->firstOrFail();
    }

    private function card(Message $message, int $status = 200): JsonResponse
    {
        return response()->json(['message' => $this->presenter->message($this->presenter->load($message->refresh()))], $status);
    }
}
