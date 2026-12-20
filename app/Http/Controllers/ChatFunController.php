<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Services\Chat\ChatGames;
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
        $data = $request->validate(['kind' => ['required', 'string', 'in:'.implode(',', ChatGames::KINDS)]]);
        $message = $games->start($conversation, $request->user(), $data['kind']);

        return response()->json(['message' => $this->presenter->message($this->presenter->load($message))], 201);
    }

    public function move(Request $request, Conversation $conversation, Message $message, ChatGames $games): JsonResponse
    {
        $this->participant($conversation, $request);
        abort_unless($message->conversation_id === $conversation->id, 404);
        $data = $request->validate(['option' => ['nullable', 'integer', 'min:0', 'max:9'], 'cell' => ['nullable', 'integer', 'min:0', 'max:8']]);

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
    public function search(Request $request, Conversation $conversation): JsonResponse
    {
        $this->participant($conversation, $request);
        $data = $request->validate([
            'q' => ['nullable', 'string', 'max:255'],
            'type' => ['sometimes', 'string', 'in:all,image,file'],
        ]);
        $term = trim($data['q'] ?? '');
        $type = $data['type'] ?? 'all';
        abort_if($type === 'all' && mb_strlen($term) < 2, 422, 'Введіть щонайменше 2 символи.');

        $like = '%'.strtr($term, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
        $voice = $type === 'all' && app(Plugins::class)->on('voice_search');
        $messages = $conversation->messages()
            ->where(fn ($q) => $q->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->when($type !== 'all', fn ($q) => $q->whereHas('attachments', fn ($a) => $a->where('type', $type)))
            ->when($term !== '', fn ($q) => $q->where(fn ($q) => $q
                ->whereRaw("body like ? escape '!'", [$like])
                ->orWhereHas('attachments', fn ($a) => $a
                    ->whereIn('type', $type === 'all' ? [MessageAttachment::TYPE_IMAGE, MessageAttachment::TYPE_FILE] : [$type])
                    ->whereRaw("name like ? escape '!'", [$like]))
                ->when($voice, fn ($q) => $q->orWhereHas('attachments', fn ($a) => $a
                    ->where('type', MessageAttachment::TYPE_VOICE)
                    ->where('meta->transcript', 'like', '%'.addcslashes($term, '%_\\').'%')))))
            ->with(['user', 'attachments', 'reactions', 'replyTo.user', 'replyTo.attachments'])
            ->latest('id')->limit(30)->get();

        return response()->json(['messages' => array_values($messages->map(fn (Message $m) => $this->presenter->message($m))->all())]);
    }

    private function participant(Conversation $conversation, Request $request): void
    {
        abort_if($conversation->participantFor($request->user()) === null, 404);
    }
}
