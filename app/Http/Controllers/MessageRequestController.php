<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\UserBlock;
use App\Services\Chat\MessageRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Рішення щодо запиту на листування: прийняти, видалити (прибрати зі списку) чи заблокувати людину. */
class MessageRequestController extends Controller
{
    public function __construct(private readonly MessageRequests $requests) {}

    public function accept(Request $request, Conversation $conversation): JsonResponse
    {
        $this->pending($request, $conversation);
        $this->requests->accept($conversation, $request->user());

        return response()->json(['ok' => true]);
    }

    public function destroy(Request $request, Conversation $conversation): JsonResponse
    {
        $this->pending($request, $conversation);
        $this->requests->hide($conversation, $request->user());

        return response()->json(['ok' => true]);
    }

    public function block(Request $request, Conversation $conversation): JsonResponse
    {
        $this->pending($request, $conversation);
        $user = $request->user();
        $peerId = $conversation->participants()->where('user_id', '!=', $user->id)->value('user_id');
        if ($peerId !== null) {
            UserBlock::query()->firstOrCreate(['user_id' => $user->id, 'blocked_id' => (int) $peerId]);
        }
        $this->requests->hide($conversation, $user);

        return response()->json(['ok' => true]);
    }

    private function pending(Request $request, Conversation $conversation): void
    {
        abort_if($conversation->participantFor($request->user())?->request === null, 404);
    }
}
