<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\TimePoll;
use App\Models\TimePollOption;
use App\Services\Chat\TimePolls;
use App\Services\MessengerPresenter;
use App\Services\Moderation\ContentFilter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** «Коли всім зручно»: варіанти часу в груповому чаті, відповіді, з найкращого — дзвінок чи подія. */
class TimePollController extends Controller
{
    public function __construct(
        private readonly TimePolls $polls,
        private readonly MessengerPresenter $presenter,
        private readonly ContentFilter $filter,
        Plugins $plugins,
    ) {
        $plugins->ensure('time_polls');
    }

    public function store(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $request->user();
        abort_if($conversation->participantFor($user) === null, 404);
        abort_unless($conversation->isGroup(), 422, 'Опитування — лише в групових чатах.');
        $data = $request->validate([
            'title' => ['required', 'string', 'min:3', 'max:120'],
            'times' => ['required', 'array', 'min:'.TimePolls::MIN, 'max:'.TimePolls::MAX],
            'times.*' => ['required', 'date'],
        ]);
        $title = (string) $this->filter->guardMessage($user, $conversation, trim($data['title']));

        return $this->card($this->polls->create($conversation, $user, $title, array_values($data['times'])), 201);
    }

    public function answer(Request $request, Conversation $conversation, Message $message): JsonResponse
    {
        $poll = $this->poll($request, $conversation, $message);
        $data = $request->validate(['option' => ['required', 'integer'], 'answer' => ['present', 'nullable', Rule::in(TimePollOption::ANSWERS)]]);
        $this->polls->answer($poll, $request->user(), (int) $data['option'], $data['answer']);

        return $this->card($message);
    }

    /** Вирішує лише автор. */
    public function decide(Request $request, Conversation $conversation, Message $message): JsonResponse
    {
        $poll = $this->poll($request, $conversation, $message);
        abort_unless($message->user_id === $request->user()->id, 403);
        $data = $request->validate(['option' => ['required', 'integer'], 'as' => ['required', Rule::in([TimePoll::CALL, TimePoll::EVENT])]]);
        $this->polls->decide($poll, $request->user(), (int) $data['option'], $data['as']);

        return $this->card($message);
    }

    /** Закриває автор або адміністратор бесіди. */
    public function destroy(Request $request, Conversation $conversation, Message $message): JsonResponse
    {
        $poll = $this->poll($request, $conversation, $message);
        abort_unless($message->user_id === $request->user()->id || $conversation->participantFor($request->user())?->canManage(), 403);
        $this->polls->close($poll);

        return $this->card($message);
    }

    private function poll(Request $request, Conversation $conversation, Message $message): TimePoll
    {
        abort_if($conversation->participantFor($request->user()) === null || $message->conversation_id !== $conversation->id || $message->trashed(), 404);

        return TimePoll::query()->with(['message', 'conversation'])->where('message_id', $message->id)->firstOrFail();
    }

    private function card(Message $message, int $status = 200): JsonResponse
    {
        return response()->json(['message' => $this->presenter->message($this->presenter->load($message->refresh()))], $status);
    }
}
