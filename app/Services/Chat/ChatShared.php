<?php

namespace App\Services\Chat;

use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageAttachment;
use Illuminate\Database\Eloquent\Builder;

/**
 * «Матеріали чату»: фото, відео, файли, голосові й посилання з бесіди — сторінками,
 * найновіші першими. Кожен елемент веде до свого повідомлення в історії.
 */
class ChatShared
{
    /** media — фото й відео разом (старі версії застосунку). */
    public const KINDS = ['media', 'photos', 'videos', 'files', 'voice', 'links'];

    private const PAGE = 40;

    private const URL = '~https?://[^\s<>"\']+~iu';

    /**
     * @return array{items: list<array<string, mixed>>, next: int|null}
     */
    public function page(Conversation $conversation, string $kind, ?int $before = null): array
    {
        return $kind === 'links' ? $this->links($conversation, $before) : $this->attachments($conversation, $kind, $before);
    }

    /**
     * Скільки чого є — для вкладок.
     *
     * @return array<string, int>
     */
    public function counts(Conversation $conversation): array
    {
        // Один запит на всі вкладки: у великих групах це десятки тисяч рядків.
        $rows = $this->base($conversation)
            ->selectRaw("message_attachments.type as kind, case when message_attachments.mime like 'video/%' or message_attachments.mime = 'application/mp4' then 1 else 0 end as video, count(*) as total")
            ->groupBy('kind', 'video')->toBase()->get();
        $sum = fn (string $type, ?int $video = null) => (int) $rows->where('kind', $type)->when($video !== null, fn ($list) => $list->where('video', $video))->sum('total');
        $photos = $sum(MessageAttachment::TYPE_IMAGE);
        $notes = $sum(MessageAttachment::TYPE_VIDEO_NOTE);

        return [
            'media' => $photos + $notes,
            'photos' => $photos,
            'videos' => $notes + $sum(MessageAttachment::TYPE_FILE, 1),
            'files' => $sum(MessageAttachment::TYPE_FILE, 0),
            'voice' => $sum(MessageAttachment::TYPE_VOICE),
            'links' => $this->visible(Message::query()->where('conversation_id', $conversation->id))->where('body', 'like', '%http%')->count(),
        ];
    }

    /**
     * @return array{items: list<array<string, mixed>>, next: int|null}
     */
    private function attachments(Conversation $conversation, string $kind, ?int $before): array
    {
        $rows = $this->base($conversation)->with('message.user')->select('message_attachments.*')
            ->where(fn (Builder $q) => match ($kind) {
                'photos' => $q->where('message_attachments.type', MessageAttachment::TYPE_IMAGE),
                'videos' => $q->where('message_attachments.type', MessageAttachment::TYPE_VIDEO_NOTE)
                    ->orWhere(fn (Builder $f) => $f->where('message_attachments.type', MessageAttachment::TYPE_FILE)->where(fn (Builder $v) => $v->where('mime', 'like', 'video/%')->orWhere('mime', 'application/mp4'))),
                'files' => $q->where('message_attachments.type', MessageAttachment::TYPE_FILE)->where(fn (Builder $f) => $f->whereNull('mime')->orWhere(fn (Builder $v) => $v->where('mime', 'not like', 'video/%')->where('mime', '!=', 'application/mp4'))),
                'voice' => $q->where('message_attachments.type', MessageAttachment::TYPE_VOICE),
                default => $q->whereIn('message_attachments.type', [MessageAttachment::TYPE_IMAGE, MessageAttachment::TYPE_VIDEO_NOTE]),
            })
            ->when($before, fn (Builder $q, int $id) => $q->where('message_attachments.id', '<', $id))
            ->orderByDesc('message_attachments.id')->limit(self::PAGE + 1)->get();
        $more = $rows->count() > self::PAGE;
        $rows = $rows->take(self::PAGE);

        return [
            'items' => array_values($rows->map(fn (MessageAttachment $a) => [
                'id' => $a->id,
                'message_id' => $a->message_id,
                'type' => $a->type,
                'url' => $a->url,
                'preview' => $a->type === MessageAttachment::TYPE_FILE ? MessageAttachment::previewKind($a->mime, $a->name) : null,
                'name' => $a->name,
                'mime' => $a->mime,
                'size' => $a->size,
                'duration' => $a->duration,
                'author' => $a->message?->user?->name,
                'created_at' => $a->message?->created_at->toIso8601String(),
            ])->all()),
            'next' => $more ? $rows->last()?->id : null,
        ];
    }

    /**
     * @return array{items: list<array<string, mixed>>, next: int|null}
     */
    private function links(Conversation $conversation, ?int $before): array
    {
        $rows = $this->visible(Message::query()->with('user')->where('conversation_id', $conversation->id))
            ->where('body', 'like', '%http%')
            ->when($before, fn (Builder $q, int $id) => $q->where('id', '<', $id))
            ->orderByDesc('id')->limit(self::PAGE + 1)->get();
        $more = $rows->count() > self::PAGE;
        $rows = $rows->take(self::PAGE);
        $items = [];
        foreach ($rows as $message) {
            preg_match_all(self::URL, (string) $message->body, $found);
            foreach (array_unique($found[0]) as $url) {
                $url = rtrim($url, '.,!?)»');
                $items[] = [
                    'id' => $message->id.'-'.md5($url),
                    'message_id' => $message->id,
                    'url' => $url,
                    'host' => (string) (parse_url($url, PHP_URL_HOST) ?: $url),
                    'author' => $message->user?->name,
                    'created_at' => $message->created_at->toIso8601String(),
                ];
            }
        }

        return ['items' => $items, 'next' => $more ? $rows->last()?->id : null];
    }

    /**
     * Вкладення бесіди без фото «на один перегляд»: їх видно лише в самому повідомленні й лише раз.
     *
     * @return Builder<MessageAttachment>
     */
    private function base(Conversation $conversation): Builder
    {
        return $this->visible(MessageAttachment::query()
            ->join('messages', 'messages.id', '=', 'message_attachments.message_id')
            ->where('messages.conversation_id', $conversation->id)
            ->whereNull('messages.deleted_at')
            ->whereNull('message_attachments.meta->view_once'));
    }

    /**
     * Лише опубліковані, не прострочені й не видалені повідомлення.
     *
     * @template TModel of \Illuminate\Database\Eloquent\Model
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    private function visible(Builder $query): Builder
    {
        return $query
            ->where(fn ($q) => $q->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()));
    }
}
