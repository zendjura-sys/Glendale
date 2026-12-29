<?php

namespace App\Http\Controllers;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use App\Services\Chat\MessageRequests;
use App\Services\Messenger;
use App\Support\Plugins\Plugins;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * Кілька вибраних повідомлень за раз: переслати або видалити. Права — на кожне окремо:
 * що не можна, пропускаємо й кажемо скільки.
 */
class MessageBatchController extends Controller
{
    public const LIMIT = 50;

    public function __construct(private readonly Messenger $messenger) {}

    public function forward(Request $request, Conversation $conversation, MessageRequests $requests): JsonResponse
    {
        app(Plugins::class)->ensure('forward_message');
        /** @var User $user */
        $user = $request->user();
        $picked = $this->picked($request, $conversation, $user);
        $target = Conversation::query()->findOrFail((int) $request->validate(['conversation_id' => ['required', 'integer']])['conversation_id']);
        abort_if($target->participantFor($user) === null, 404);
        $this->messenger->assertCanSend($target, $user);
        if (! $target->isGroup()) {
            $peer = $target->activeParticipants()->where('user_id', '!=', $user->id)->with('user')->first()?->user;
            abort_unless($peer && $this->messenger->canMessage($user, $peer), 403);
        }

        $messages = $picked->filter(fn (Message $message) => $this->messenger->forwardable($message))->values();
        abort_if($messages->isEmpty(), 422, 'Ці повідомлення не пересилаються.');
        // Перевіряємо наперед: пів вибору в чужому чаті гірше, ніж нічого.
        abort_if(
            $messages->count() > 1 && (int) $target->slow_seconds > 0 && $target->isGroup() && ! $target->participantFor($user)?->canManage(),
            422,
            'У цій групі повільний режим — пересилайте по одному.',
        );
        $room = $requests->room($target, $user);
        abort_if($room !== null && $messages->count() > $room, 422, 'Людина ще не відповіла вам — стільки повідомлень надіслати не можна.');

        $messages->each(fn (Message $message) => $this->messenger->forward($target, $user, $message));

        return response()->json(['forwarded' => $messages->count(), 'skipped' => $picked->count() - $messages->count()], 201);
    }

    public function destroy(Request $request, Conversation $conversation): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $picked = $this->picked($request, $conversation, $user);
        $messages = $picked->filter(fn (Message $message) => $this->messenger->deletable($message, $user))->values();
        abort_if($messages->isEmpty(), 403, 'Видаляти можна лише свої повідомлення.');
        $messages->each(fn (Message $message) => $this->messenger->delete($message, $user));

        return response()->json(['deleted' => $messages->pluck('id')->all(), 'skipped' => $picked->count() - $messages->count()]);
    }

    /**
     * Вибрані повідомлення цієї бесіди в порядку чату.
     *
     * @return Collection<int, Message>
     */
    private function picked(Request $request, Conversation $conversation, User $user): Collection
    {
        abort_if($conversation->participantFor($user) === null, 404);
        $data = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:'.self::LIMIT],
            'ids.*' => ['integer', 'distinct'],
        ]);

        return $conversation->messages()
            ->with(['user', 'attachments', 'conversation'])
            ->whereIn('id', $data['ids'])
            ->where(fn ($query) => $query->whereNull('publish_at')->orWhere('publish_at', '<=', now())->orWhere('user_id', $user->id))
            ->orderBy('id')
            ->get()
            ->toBase();
    }
}
