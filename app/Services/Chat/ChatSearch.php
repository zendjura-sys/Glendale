<?php

namespace App\Services\Chat;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Services\MessengerPresenter;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Request;

final class ChatSearch
{
    public function __construct(private readonly MessengerPresenter $presenter) {}

    /** @return list<array<string, mixed>> */
    public function forMember(Conversation $conversation, Request $request, bool $mainOnly = false): array
    {
        abort_if($conversation->participantFor($request->user()) === null, 404);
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
            ->when($mainOnly, fn ($q) => $q->whereNull('thread_root_id'))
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

        return array_values($messages->map(fn (Message $m) => $this->presenter->message($m))->all());
    }
}
