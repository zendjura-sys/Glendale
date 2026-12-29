<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\Message;
use App\Services\Chat\ChatBingo;
use App\Services\Chat\ChatGames;
use App\Services\Chat\ChatSearch;
use App\Services\Chat\ChatStreaks;
use App\Services\Chat\SmartReplies;
use App\Services\MessengerPresenter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Чат, група 9: міні-ігри, ШІ-підказки відповіді, серія з другом, пошук (і по розшифровках голосових).
 */
class ChatFunController extends Controller
{
    public function __construct(private readonly MessengerPresenter $presenter) {}

    public function game(Request $request, Conversation $conversation, ChatGames $games): JsonResponse
    {
        $this->participant($conversation, $request);
        $data = $request->validate([
            'kind' => ['required', 'string', 'in:'.implode(',', ChatGames::KINDS)],
            'set' => ['nullable', 'string', 'max:20'],
            'phrases' => ['nullable', 'array', 'max:40'],
            'phrases.*' => ['nullable', 'string', 'max:200'],
        ]);
        $phrases = array_values(array_map(strval(...), $data['phrases'] ?? []));
        $message = $games->start($conversation, $request->user(), $data['kind'], (string) ($data['set'] ?? ''), $phrases);

        return response()->json(['message' => $this->presenter->message($this->presenter->load($message))], 201);
    }

    public function move(Request $request, Conversation $conversation, Message $message, ChatGames $games): JsonResponse
    {
        $this->participant($conversation, $request);
        abort_unless($message->conversation_id === $conversation->id, 404);
        $data = $request->validate(['option' => ['nullable', 'integer', 'min:0', 'max:9'], 'cell' => ['nullable', 'integer', 'min:0', 'max:'.(ChatBingo::MAX - 1)]]);

        return response()->json($games->move($message, $request->user(), $data['option'] ?? null, $data['cell'] ?? null));
    }

    public function replies(Request $request, Conversation $conversation, SmartReplies $replies): JsonResponse
    {
        $this->participant($conversation, $request);

        return response()->json(['replies' => $replies->suggest($conversation, $request->user())]);
    }

    public function streak(Request $request, Conversation $conversation, ChatStreaks $streaks): JsonResponse
    {
        $this->participant($conversation, $request);
        $on = app(Plugins::class)->on('chat_streaks') && $conversation->type === Conversation::TYPE_DIRECT;

        return response()->json(['streak' => $on ? $streaks->of($conversation->id) : null]);
    }

    /** Пошук у чаті: текст, розшифровки голосових та вкладення. */
    public function search(Request $request, Conversation $conversation, ChatSearch $search): JsonResponse
    {
        return response()->json(['messages' => $search->forMember($conversation, $request)]);
    }

    private function participant(Conversation $conversation, Request $request): void
    {
        abort_if($conversation->participantFor($request->user()) === null, 404);
    }
}
