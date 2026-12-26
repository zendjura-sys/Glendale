<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageReminder;
use App\Services\Chat\MessageReminders;
use App\Support\Plugins\Plugins;
use App\Support\RemindTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** «Нагадати про це повідомлення» і список «Мої нагадування». */
class MessageReminderController extends Controller
{
    public function __construct(private readonly MessageReminders $reminders, Plugins $plugins)
    {
        $plugins->ensure('message_reminders');
    }

    public function index(Request $request): JsonResponse
    {
        return response()->json(['items' => $this->reminders->list($request->user())]);
    }

    public function store(Request $request, Conversation $conversation, Message $message): JsonResponse
    {
        $user = $request->user();
        abort_if($conversation->participantFor($user) === null, 404);
        abort_unless($message->conversation_id === $conversation->id && $message->type !== Message::TYPE_SYSTEM
            && ($message->publish_at === null || $message->publish_at->isPast() || $message->user_id === $user->id), 404);
        $data = $request->validate([
            'preset' => ['nullable', 'required_without:at', Rule::in(RemindTime::PRESETS)],
            'at' => ['nullable', 'date'],
        ]);

        return response()->json(['reminder' => $this->reminders->card($user, $this->reminders->set($user, $message, $data['preset'] ?? null, $data['at'] ?? null))]);
    }

    public function destroy(Request $request, MessageReminder $reminder): JsonResponse
    {
        abort_unless($reminder->user_id === $request->user()->id, 404);
        $reminder->delete();

        return response()->json(['ok' => true]);
    }
}
