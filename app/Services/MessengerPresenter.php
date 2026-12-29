<?php

namespace App\Services;

use App\Models\BotInstall;
use App\Models\CallPlan;
use App\Models\CommunityChannel;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\DeveloperApp;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Models\MessageFavorite;
use App\Models\MessagePin;
use App\Models\TimePoll;
use App\Models\TimePollOption;
use App\Models\User;
use App\Services\Antispam\Lookalikes;
use App\Services\Chat\ChatBackgrounds;
use App\Services\Chat\ChatGames;
use App\Services\Chat\ChatSounds;
use App\Services\Chat\FolderMutes;
use App\Services\Chat\LinkCards;
use App\Services\Chat\MessageRequests;
use App\Services\Chat\TimePolls;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\RoleMentions;
use App\Services\Families\FamilyRallies;
use App\Services\Media\ImageTint;
use App\Support\Modules\ModuleManager;
use App\Support\TeenMode;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class MessengerPresenter
{
    public const PAGE = 40;

    /** Скільки непрочитаних завантажуємо одразу; більше — чат відкривається з кінця. */
    private const UNREAD_REACH = 200;

    /** @var array<int, User|null> */
    private array $contacts = [];

    /** @var array<int, array{family: Family, members: Collection<int, FamilyMember>}|null> */
    private array $families = [];

    public function load(Message $message): Message
    {
        return $message->loadMissing(['user', 'attachments', 'reactions', 'replyTo.user', 'replyTo.attachments']);
    }

    /**
     * @return array<string, mixed>
     */
    public function message(Message $message, bool $starred = false): array
    {
        $reply = $message->replyTo;
        $meta = $message->meta ?? [];
        $forward = is_array($meta['forward'] ?? null) ? $meta['forward'] : null;

        return [
            'id' => $message->id,
            'conversation_id' => $message->conversation_id,
            'type' => $message->type,
            'body' => LinkCards::withoutLink($message->body, is_array($meta['card'] ?? null) ? $meta['card'] : null),
            'user' => $this->author($message->conversation_id, $message->user),
            'guest' => is_array($meta['guest'] ?? null) ? ['name' => (string) ($meta['guest']['name'] ?? 'Гість')] : null,
            'bot' => is_array($meta['bot'] ?? null) ? [
                'name' => (string) ($meta['bot']['name'] ?? 'Бот'),
                'app_id' => isset($meta['bot']['app_id']) ? (int) $meta['bot']['app_id'] : null,
                'avatar' => is_string($meta['bot']['avatar'] ?? null) ? $meta['bot']['avatar'] : null,
            ] : null,
            // Боти розробників (як у Discord): картки, рядки кнопок і списки, хто викликав команду, «бот думає…».
            'embeds' => is_array($meta['embeds'] ?? null) ? $meta['embeds'] : null,
            'components' => is_array($meta['components'] ?? null) ? $meta['components'] : null,
            'interaction' => is_array($meta['interaction'] ?? null) ? [
                'name' => (string) ($meta['interaction']['name'] ?? ''),
                'user' => (string) ($meta['interaction']['user']['global_name'] ?? ''),
            ] : null,
            'loading' => (bool) ($meta['loading'] ?? false),
            'ephemeral' => (bool) ($meta['ephemeral'] ?? false),
            'scam' => is_string($meta['scam'] ?? null) ? $meta['scam'] : null,
            'reply_to' => $reply ? [
                'id' => $reply->id,
                'body' => $reply->trashed() ? null : Str::limit((string) $reply->body, 120),
                'preview' => $reply->trashed() ? null : $this->preview($reply),
                'author' => $this->author($message->conversation_id, $reply->user)['first_name'] ?? null,
                'has_attachments' => ! $reply->trashed() && $reply->attachments->isNotEmpty(),
                'deleted' => $reply->trashed(),
            ] : null,
            // Хто телефонував і не дочекався: йому під цим рядком — «Залишити голосове».
            'missed_call' => ($meta['call']['missed'] ?? false) === true ? (int) $meta['call']['started_by'] : null,
            'preview' => $this->preview($message),
            'thread_root_id' => $message->thread_root_id,
            'thread' => $message->thread_count > 0 ? ['count' => $message->thread_count, 'last_at' => $message->thread_last_at?->toIso8601String()] : null,
            'attachments' => $message->attachments->map(fn (MessageAttachment $a) => [
                'id' => $a->id,
                'type' => $a->type,
                // «На один перегляд»: посилання немає — фото відкривається лише через /once і лише раз.
                'url' => ($a->meta['view_once'] ?? false) ? null : $a->url,
                'view_once' => (bool) ($a->meta['view_once'] ?? false),
                'viewed_by' => ($a->meta['view_once'] ?? false) ? array_map('intval', DB::table('message_attachment_views')->where('message_attachment_id', $a->id)->pluck('user_id')->all()) : [],
                'width' => $a->width,
                'height' => $a->height,
                ...(($tint = ImageTint::shown($a->tint)) !== null && ! ($a->meta['view_once'] ?? false) ? ['tint' => $tint] : []),
                'name' => $a->name,
                'mime' => $a->mime,
                'size' => $a->size,
                'duration' => $a->duration,
                'waveform' => $a->meta['waveform'] ?? null,
                'transcript' => $a->type === MessageAttachment::TYPE_VOICE && is_string($a->meta['transcript'] ?? null) ? $a->meta['transcript'] : null,
                'preview' => $a->type === MessageAttachment::TYPE_FILE ? MessageAttachment::previewKind($a->mime, $a->name) : null,
            ])->all(),
            'sticker' => $message->type === Message::TYPE_STICKER && isset($message->meta['sticker']['path']) ? [
                'id' => $message->meta['sticker']['id'] ?? null,
                'url' => Storage::disk('public')->url($message->meta['sticker']['path']),
                'emoji' => $message->meta['sticker']['emoji'] ?? null,
                // Набір сім'ї/клану/сервера — бейдж «учасник …» видно всім.
                'group' => is_array($message->meta['sticker']['group'] ?? null) ? $message->meta['sticker']['group'] : null,
            ] : null,
            'emoji' => is_array($meta['emoji'] ?? null) ? $meta['emoji'] : null,
            'game' => $message->type === Message::TYPE_GAME && is_array($meta['game'] ?? null) ? ChatGames::present($meta['game']) : null,
            'contact' => $message->type === Message::TYPE_CONTACT ? $this->contact($message)?->toCard() : null,
            'poll' => $message->type === Message::TYPE_POLL ? $this->poll($message) : null,
            'time_poll' => $message->type === Message::TYPE_TIME_POLL ? $this->timePoll($message) : null,
            'call_plan' => $message->type === Message::TYPE_CALL_PLAN ? $this->callPlan($message) : null,
            'edited_at' => $message->edited_at?->toIso8601String(),
            'quiet' => $message->isQuiet(),
            'publish_at' => $message->publish_at?->isFuture() ? $message->publish_at->toIso8601String() : null,
            'expires_at' => $message->expires_at?->isFuture() ? $message->expires_at->toIso8601String() : null,
            'created_at' => $message->created_at->toIso8601String(),
            'starred' => $starred,
            'reactions' => $this->reactions($message),
            // Роль за реакцією: кнопки «реакція — роль» під повідомленням.
            'role_pick' => is_array($meta['role_pick'] ?? null) && $meta['role_pick'] !== [] ? array_values($meta['role_pick']) : null,
            'card' => is_array($meta['card'] ?? null) && is_string($meta['card']['title'] ?? null) && is_string($meta['card']['href'] ?? null) ? [
                'kind' => (string) ($meta['card']['kind'] ?? ''),
                'id' => (int) ($meta['card']['id'] ?? 0),
                'title' => $meta['card']['title'],
                'hint' => (string) ($meta['card']['hint'] ?? ''),
                'href' => $meta['card']['href'],
                'image' => is_string($meta['card']['image'] ?? null) ? $meta['card']['image'] : null,
                'tags' => array_values(array_filter((array) ($meta['card']['tags'] ?? []), 'is_string')),
            ] : null,
            'forward' => is_array($forward) && is_string($forward['name'] ?? null) ? [
                'name' => $forward['name'],
                'username' => is_string($forward['username'] ?? null) ? $forward['username'] : null,
            ] : null,
        ];
    }

    /**
     * Реакції під повідомленням: емодзі, скільки й хто (id — щоб клієнт знав свою; до 30 на емодзі).
     *
     * @return list<array{emoji: string, count: int, user_ids: list<int>}>
     */
    private function reactions(Message $message): array
    {
        if (! $message->relationLoaded('reactions')) {
            return [];
        }
        $groups = [];
        foreach ($message->reactions->sortBy('created_at') as $reaction) {
            $groups[$reaction->emoji] ??= ['emoji' => $reaction->emoji, 'count' => 0, 'user_ids' => []];
            $groups[$reaction->emoji]['count']++;
            if (count($groups[$reaction->emoji]['user_ids']) < 30) {
                $groups[$reaction->emoji]['user_ids'][] = $reaction->user_id;
            }
        }

        return array_values($groups);
    }

    /**
     * Картка автора; у чаті сім’ї — RP-нікнейм [Static ID] і ранг замість справжнього імені.
     *
     * @return array<string, mixed>|null
     */
    public function author(int $conversationId, ?User $user): ?array
    {
        if (! $user) {
            return null;
        }

        $card = $user->toCard();
        $context = $this->familyContext($conversationId);
        $member = $context['members'][$user->id] ?? null;

        if ($context && $member) {
            $card['name'] = $member->displayName();
            $card['first_name'] = $member->rp_nickname;
            $card['family_rank'] = [
                'rank' => $member->rank,
                'title' => $context['family']->rankTitle($member->rank),
                'tag' => $context['family']->tag,
            ];
        }

        return $card;
    }

    /**
     * @return array{family: Family, members: Collection<int, FamilyMember>}|null
     */
    private function familyContext(int $conversationId): ?array
    {
        if (! array_key_exists($conversationId, $this->families)) {
            $family = Family::query()->where('conversation_id', $conversationId)->first();
            $this->families[$conversationId] = $family ? [
                'family' => $family,
                'members' => FamilyMember::query()->where('family_id', $family->id)->get()->keyBy('user_id'),
            ] : null;
        }

        return $this->families[$conversationId];
    }

    /**
     * Короткий текст для списку бесід, відповідей і сповіщень.
     */
    public function preview(Message $message): string
    {
        return match ($message->type) {
            Message::TYPE_STICKER => trim(($message->meta['sticker']['emoji'] ?? '').' Стікер'),
            Message::TYPE_VOICE => 'Голосове повідомлення',
            Message::TYPE_VIDEO_NOTE => 'Відеоповідомлення',
            Message::TYPE_POLL => 'Опитування: '.Str::limit((string) $message->body, 80),
            Message::TYPE_TIME_POLL => 'Коли всім зручно: '.Str::limit((string) $message->body, 80),
            Message::TYPE_CALL_PLAN => 'Запланований дзвінок: '.Str::limit((string) $message->body, 80),
            Message::TYPE_CONTACT => 'Контакт: '.(($contact = $this->contact($message)) instanceof User ? $contact->name : 'видалений акаунт'),
            default => $this->textPreview($message),
        };
    }

    /**
     * Стан опитування: варіанти з кількістю голосів, мій вибір і (якщо не анонімне) хто за що.
     * «Мій вибір» — для того, хто відкрив чат; у трансляції іншим він не потрібен (клієнт тримає свій).
     *
     * @return array<string, mixed>
     */
    private function poll(Message $message): array
    {
        $poll = $message->meta['poll'] ?? [];
        $votes = DB::table('message_poll_votes')->where('message_id', $message->id)->get(['user_id', 'option']);
        $anonymous = (bool) ($poll['anonymous'] ?? false);
        $viewer = auth()->id();
        $voters = $anonymous ? collect() : User::query()->whereIn('id', $votes->pluck('user_id')->unique()->take(60))->get()->keyBy('id');

        return [
            'options' => array_values(array_map(fn (mixed $text, int|string $i) => [
                'text' => (string) $text,
                'count' => $votes->where('option', $i)->count(),
                'voters' => $anonymous ? [] : $votes->where('option', $i)->take(5)
                    ->map(fn ($v) => $voters->get((int) $v->user_id)?->toCard())->filter()->values()->all(),
            ], $poll['options'] ?? [], array_keys($poll['options'] ?? []))),
            'total' => $votes->pluck('user_id')->unique()->count(),
            'multiple' => (bool) ($poll['multiple'] ?? false),
            'anonymous' => $anonymous,
            'closed' => (bool) ($poll['closed'] ?? false),
            'mine' => $viewer ? $votes->where('user_id', $viewer)->pluck('option')->map(fn ($o) => (int) $o)->values()->all() : [],
        ];
    }

    /**
     * Запланований дзвінок. Хто буде — списком id: кожен пристрій сам знаходить у ньому свою відповідь.
     *
     * @return array<string, mixed>|null
     */
    private function callPlan(Message $message): ?array
    {
        $plan = CallPlan::query()->with('answers')->where('message_id', $message->id)->first();
        if ($plan === null) {
            return null;
        }
        // Хто вийшов із чату, той уже не в списку.
        $members = array_flip($message->loadMissing('conversation')->conversation->activeParticipants()->pluck('user_id')->all());
        $answers = $plan->answers->filter(fn (User $user) => isset($members[$user->id]));
        $going = $answers->filter(fn (User $user) => (bool) $user->getRelationValue('pivot')->going)->values();

        return [
            'starts_at' => $plan->starts_at->toIso8601String(),
            'opens_at' => $plan->opensAt()->toIso8601String(),
            'ends_at' => $plan->endsAt()->toIso8601String(),
            'cancelled' => $plan->cancelled_at !== null,
            'from_event' => $plan->event_kind !== null,
            'going_ids' => $going->pluck('id')->map(fn ($id) => (int) $id)->all(),
            'declined_ids' => $answers->reject(fn (User $user) => $going->contains('id', $user->id))->pluck('id')->map(fn ($id) => (int) $id)->values()->all(),
            'going' => $going->take(6)->map(fn (User $user) => $user->toCard())->all(),
        ];
    }

    /**
     * «Коли всім зручно». Відповіді — списками id: своє кожен пристрій знаходить сам, найкращий варіант теж рахує він —
     * час минає, а картка лишається.
     *
     * @return array<string, mixed>|null
     */
    private function timePoll(Message $message): ?array
    {
        $poll = TimePoll::query()->with(['options.answers', 'conversation'])->where('message_id', $message->id)->first();
        if ($poll === null) {
            return null;
        }
        $members = array_flip($poll->conversation?->activeParticipants()->pluck('user_id')->all() ?? []);
        $ids = fn (TimePollOption $option, string $answer): array => $option->answers
            ->filter(fn (User $user) => isset($members[$user->id]) && $user->getRelationValue('pivot')->answer === $answer)
            ->pluck('id')->map(fn ($id) => (int) $id)->values()->all();

        return [
            'options' => $poll->options->map(fn (TimePollOption $option) => [
                'id' => $option->id,
                'starts_at' => $option->starts_at->toIso8601String(),
                'yes' => $ids($option, 'yes'),
                'maybe' => $ids($option, 'maybe'),
                'no' => $ids($option, 'no'),
            ])->values()->all(),
            'people' => $poll->options->flatMap(fn (TimePollOption $option) => $option->answers)->filter(fn (User $user) => isset($members[$user->id]))
                ->unique('id')->take(20)->map(fn (User $user) => $user->toCard())->values()->all(),
            'closed' => $poll->closed_at !== null,
            'outcome' => $poll->outcome,
            'chosen_id' => $poll->chosen_id,
            // Що може зробити автор: кнопки бачить лише він.
            'can' => $poll->closed_at === null ? app(TimePolls::class)->can($poll, $message->user) : ['call' => false, 'event' => false],
        ];
    }

    private function textPreview(Message $message): string
    {
        if ($message->body !== null && $message->body !== '') {
            return $message->body;
        }

        $stored = $message->meta ?? [];
        $card = $stored['card'] ?? null;
        if (is_array($card) && is_string($card['title'] ?? null)) {
            return $card['title'];
        }

        $attachments = $message->attachments;
        $file = $attachments->firstWhere('type', MessageAttachment::TYPE_FILE);

        return match (true) {
            $file !== null => 'Файл: '.$file->name,
            $attachments->count() > 1 => 'Фотографії',
            $attachments->isNotEmpty() => 'Фотографія',
            default => 'Повідомлення',
        };
    }

    private function contact(Message $message): ?User
    {
        $id = (int) ($message->meta['contact_id'] ?? 0);

        if (! array_key_exists($id, $this->contacts)) {
            $this->contacts[$id] = User::query()->find($id);
        }

        return $this->contacts[$id];
    }

    /**
     * @param  iterable<Message>  $messages
     */
    private function preloadContacts(iterable $messages): void
    {
        $ids = collect($messages)
            ->filter(fn (Message $m) => $m->type === Message::TYPE_CONTACT)
            ->map(fn (Message $m) => (int) ($m->meta['contact_id'] ?? 0))
            ->reject(fn (int $id) => array_key_exists($id, $this->contacts))
            ->unique();

        if ($ids->isEmpty()) {
            return;
        }

        $found = User::query()->whereIn('id', $ids)->get()->keyBy('id');
        foreach ($ids as $id) {
            $this->contacts[$id] = $found[$id] ?? null;
        }
    }

    /**
     * Повідомлення й розмова навколо нього — коли до нього далеко гортати.
     *
     * @return list<array<string, mixed>>
     */
    public function around(Conversation $conversation, int $messageId, User $viewer): array
    {
        $query = fn () => $conversation->messages()
            ->with(['user', 'attachments', 'reactions', 'replyTo.user', 'replyTo.attachments'])
            ->where(fn ($q) => $q->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()));
        $target = $query()->whereKey($messageId)->first();
        abort_if($target === null, 404, 'Повідомлення вже немає.');
        $near = fn () => $query()->where(fn ($q) => $target->thread_root_id === null
            ? $q->whereNull('thread_root_id')
            : $q->where('thread_root_id', $target->thread_root_id)->orWhere('id', $target->thread_root_id));
        $before = $near()->where('id', '<', $messageId)->orderByDesc('id')->limit(15)->get()->reverse();
        $after = $near()->where('id', '>', $messageId)->orderBy('id')->limit(15)->get();
        $all = $before->concat([$target])->concat($after);
        $this->preloadContacts($all->concat($all->pluck('replyTo')->filter()));

        return array_values($all->map(fn (Message $m) => $this->message($m))->all());
    }

    /**
     * Межа «Нові повідомлення» на мить відкриття: перше непрочитане й скільки їх у стрічці (без гілок).
     *
     * @return array{after: int, first_id: int, count: int, far: bool}|null
     */
    private function unreadMark(Conversation $conversation, User $viewer, ConversationParticipant $me, Messenger $messenger): ?array
    {
        // Група, яку ще не читали жодного разу: межі немає, показуємо кінець.
        if ($me->last_read_message_id === null && $conversation->isGroup()) {
            return null;
        }
        $row = DB::query()
            ->fromSub(function (QueryBuilder $query) use ($conversation, $viewer, $me, $messenger) {
                $query->select('messages.id')->whereNull('messages.thread_root_id');
                $messenger->unreadMessages($query, $viewer->id, 'conversation_participants');
                $query->join('conversation_participants', 'conversation_participants.conversation_id', '=', 'messages.conversation_id')
                    ->where('conversation_participants.id', $me->id)
                    ->where('messages.conversation_id', $conversation->id);
            }, 'unread')
            ->selectRaw('count(*) as total, min(id) as first_id')
            ->first();
        $count = (int) ($row->total ?? 0);

        return $count === 0 ? null : [
            'after' => (int) $me->last_read_message_id,
            'first_id' => (int) ($row->first_id ?? 0),
            'count' => $count,
            'far' => $count > self::UNREAD_REACH,
        ];
    }

    /**
     * Історія на відкриття бесіди: непрочитаного більше за сторінку — беремо від першого непрочитаного
     * (і трохи прочитаного над ним), щоб чат відкрився там, де людина зупинилася.
     *
     * @param  array{first_id: int, far: bool}|null  $mark
     * @return array{messages: list<array<string, mixed>>, has_more: bool}
     */
    public function opening(Conversation $conversation, User $viewer, ?array $mark): array
    {
        $size = self::PAGE;
        if ($mark !== null && ! $mark['far']) {
            $size = min(self::UNREAD_REACH * 2, $conversation->messages()->whereNull('thread_root_id')->where('id', '>=', $mark['first_id'])->count() + 10);
        }

        return $this->history($conversation, null, $viewer, max(self::PAGE, $size));
    }

    /**
     * Останні повідомлення (або старіші за $beforeId) у хронологічному порядку.
     *
     * @return array{messages: list<array<string, mixed>>, has_more: bool}
     */
    public function history(Conversation $conversation, ?int $beforeId = null, ?User $viewer = null, int $size = self::PAGE): array
    {
        $messages = $this->timeline($conversation, $viewer)
            ->when($beforeId, fn ($q, int $id) => $q->where('id', '<', $id))
            ->orderByDesc('id')
            ->limit($size + 1)
            ->get();

        $hasMore = $messages->count() > $size;

        return ['messages' => $this->cards($messages->take($size)->reverse(), $viewer), 'has_more' => $hasMore];
    }

    /**
     * Новіші за $afterId: догортування вниз, коли чат відкрито на даті.
     *
     * @return array{messages: list<array<string, mixed>>, has_newer: bool}
     */
    public function newer(Conversation $conversation, int $afterId, User $viewer): array
    {
        $messages = $this->timeline($conversation, $viewer)->where('id', '>', $afterId)->orderBy('id')->limit(self::PAGE + 1)->get();

        return ['messages' => $this->cards($messages->take(self::PAGE), $viewer), 'has_newer' => $messages->count() > self::PAGE];
    }

    /**
     * Чат на даті: перше повідомлення від цієї миті (або найближче пізніше) і сторінка навколо. Пізніше нічого немає — null.
     *
     * @return array{message_id: int, messages: list<array<string, mixed>>, has_more: bool, has_newer: bool}|null
     */
    public function since(Conversation $conversation, CarbonInterface $from, User $viewer): ?array
    {
        $id = $this->timeline($conversation, $viewer)->withoutEagerLoads()->where('created_at', '>=', $from)->orderBy('created_at')->orderBy('id')->value('id');
        if ($id === null) {
            return null;
        }
        // Кілька рядків над датою: видно, що чат не починається з неї.
        $before = $this->history($conversation, $id, $viewer, 10);
        $after = $this->newer($conversation, $id - 1, $viewer);

        return [
            'message_id' => $id,
            'messages' => [...$before['messages'], ...$after['messages']],
            'has_more' => $before['has_more'],
            'has_newer' => $after['has_newer'],
        ];
    }

    /**
     * Стрічка бесіди, яку бачить ця людина: без гілок, зниклого й чужого відкладеного.
     *
     * @return HasMany<Message, Conversation>
     */
    private function timeline(Conversation $conversation, ?User $viewer): HasMany
    {
        return $conversation->messages()
            ->with(['user', 'attachments', 'reactions', 'replyTo.user', 'replyTo.attachments'])
            // Відповіді в гілках — лише у вікні гілки.
            ->whereNull('thread_root_id')
            ->where(function ($query) use ($viewer) {
                $query->where(fn ($visible) => $visible
                    ->where(fn ($q) => $q->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
                    ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now())));
                if ($viewer) {
                    $query->orWhere(fn ($own) => $own->where('user_id', $viewer->id)->where('publish_at', '>', now()));
                }
            });
    }

    /**
     * @param  Collection<int, Message>  $messages
     * @return list<array<string, mixed>>
     */
    private function cards(Collection $messages, ?User $viewer): array
    {
        $this->preloadContacts($messages->concat($messages->pluck('replyTo')->filter()));
        $starred = $viewer === null ? [] : array_map('intval', MessageFavorite::query()
            ->where('user_id', $viewer->id)
            ->whereIn('message_id', $messages->pluck('id'))
            ->pluck('message_id')
            ->all());

        return array_values($messages->map(fn (Message $m) => $this->message($m, in_array($m->id, $starred, true)))->all());
    }

    /**
     * Список бесід користувача для лівої колонки.
     *
     * @return list<array<string, mixed>>
     */
    public function inbox(User $viewer, Messenger $messenger, ?int $includeId = null): array
    {
        return $this->conversations($viewer, $messenger, null, $includeId);
    }

    /**
     * Запити на листування: перші повідомлення незнайомих, які ще чекають рішення.
     *
     * @return list<array<string, mixed>>
     */
    public function requests(User $viewer, Messenger $messenger): array
    {
        return $this->conversations($viewer, $messenger, MessageRequests::PENDING);
    }

    /** @return list<array<string, mixed>> */
    private function conversations(User $viewer, Messenger $messenger, ?string $request, ?int $includeId = null): array
    {
        $conversations = Conversation::query()
            ->join('conversation_participants as me', function ($join) use ($viewer) {
                $join->on('me.conversation_id', '=', 'conversations.id')
                    ->where('me.user_id', $viewer->id)
                    ->whereNull('me.left_at');
            })
            ->select('conversations.*', 'me.is_muted as my_muted', 'me.role as my_role', 'me.pinned_at as my_pinned_at', 'me.folder as my_folder', 'me.marked_unread as my_marked_unread')
            ->selectSub(fn ($q) => $messenger->unreadMessages($q->selectRaw('count(*)'), $viewer->id, 'me'), 'unread_count')
            ->withCount('activeParticipants as members_count')
            ->with(['lastMessage' => fn ($q) => $q->with(['user', 'attachments'])])
            ->where(fn ($q) => $q->whereNotNull('conversations.last_message_id')->when($includeId, fn ($q, int $id) => $q->orWhere('conversations.id', $id)))
            ->where('me.request', $request)
            // Канали спільнот живуть на сторінці спільноти, не в «Повідомленнях».
            ->whereNull('conversations.community_channel_id')
            ->orderByRaw('case when me.pinned_at is null then 1 else 0 end')
            ->orderByDesc('me.pinned_at')
            ->orderByDesc('conversations.last_message_at')
            ->orderByDesc('conversations.id')
            ->limit(100)
            ->get();

        $peers = $this->peers($conversations, $viewer);
        $this->preloadContacts($conversations->pluck('lastMessage')->filter());

        return array_values($conversations->map(fn (Conversation $c) => $this->summary($c, $viewer, $peers[$c->id] ?? null))->all());
    }

    /**
     * @return array<string, mixed>
     */
    public function summary(Conversation $conversation, User $viewer, ?User $peer): array
    {
        $last = $conversation->lastMessage;
        $folder = trim((string) $conversation->getAttribute('my_folder')) ?: null;

        return [
            'id' => $conversation->id,
            'type' => $conversation->type,
            'title' => $conversation->isGroup() ? $conversation->title : ($peer !== null ? $peer->name : 'Видалений акаунт'),
            'avatar_url' => $conversation->isGroup() ? $conversation->avatar_url : $peer?->avatar_url,
            'peer' => $peer?->toCard(),
            'members_count' => (int) ($conversation->members_count ?? 0),
            'unread' => max((int) ($conversation->unread_count ?? 0), $conversation->getAttribute('my_marked_unread') ? 1 : 0),
            // Мовчить сам чат або вся його папка; `own_muted` — лише перемикач самого чату.
            'is_muted' => (bool) ($conversation->my_muted ?? false) || app(FolderMutes::class)->covers($viewer, $folder),
            'own_muted' => (bool) ($conversation->my_muted ?? false),
            // Свій звук цього чату; null — як для всіх.
            'sound' => app(ChatSounds::class)->for($viewer, $conversation->id),
            'pinned' => $conversation->getAttribute('my_pinned_at') !== null,
            'folder' => $folder,
            'folder_muted' => app(FolderMutes::class)->active($viewer)[$folder ?? ''] ?? null,
            'last_message' => $last ? [
                'id' => $last->id,
                'type' => $last->type,
                'body' => $last->body !== null ? Str::limit($last->body, 90) : null,
                'preview' => Str::limit($this->preview($last), 90),
                'author' => $conversation->family_id ? ($this->author($conversation->id, $last->user)['first_name'] ?? null) : $last->user?->first_name,
                'is_own' => $last->user_id === $viewer->id,
                'quiet' => $last->isQuiet(),
                'has_attachments' => $last->relationLoaded('attachments') ? $last->attachments->isNotEmpty() : $last->attachments()->exists(),
                'created_at' => $last->created_at->toIso8601String(),
            ] : null,
        ];
    }

    /**
     * Повна інформація про відкриту бесіду: учасники, права глядача, межа прочитаного.
     *
     * @return array<string, mixed>
     */
    public function details(Conversation $conversation, User $viewer, ConversationParticipant $me, Messenger $messenger): array
    {
        $participants = $conversation->activeParticipants()->with('user')->get();
        $peer = $conversation->isGroup() ? null : $participants->firstWhere('user_id', '!=', $viewer->id)?->user;

        $others = $participants->where('user_id', '!=', $viewer->id);
        $channel = $conversation->community_channel_id === null
            ? null
            : CommunityChannel::query()->with('community')->find($conversation->community_channel_id);
        // Гостьовий чат спільноти — єдиний канал, де пишуть гості без акаунта.
        $guestChat = $channel !== null && $channel->community !== null
            && (int) $channel->community->guest_chat_channel_id === (int) $channel->id;
        $canBanGuest = $viewer->isStaff()
            || $me->canManage()
            || ($channel?->community !== null && app(CommunityChannels::class)->canManage($channel->community, $viewer));

        return [
            'id' => $conversation->id,
            'type' => $conversation->type,
            'title' => $conversation->isGroup() ? $conversation->title : ($peer !== null ? $peer->name : 'Видалений акаунт'),
            'avatar_url' => $conversation->isGroup() ? $conversation->avatar_url : $peer?->avatar_url,
            'peer' => $peer ? [...$peer->toCard(), 'last_seen_at' => $peer->hiddenFrom($viewer) ? null : $peer->last_seen_at?->toIso8601String(), 'gender' => $peer->gender] : null,
            // Незнайомець, схожий на друга чи лідера глядача: «Це не ваш друг …».
            'lookalike' => $peer !== null ? app(Lookalikes::class)->inChat($conversation->id, $viewer, $peer) : null,
            'can_write' => $conversation->isGroup() || ($peer !== null && $messenger->canMessage($viewer, $peer)),
            // Підлітку фото від незнайомих дорослих у групах приходять закритими; null — показувати всі.
            'photos_from' => match (true) {
                $me->request !== null => [$viewer->id],
                $conversation->isGroup() && TeenMode::on($viewer) => $this->trustedPhotoAuthors($viewer, $participants),
                default => null,
            },
            // Запит на листування: замість поля вводу — «Прийняти», «Видалити», «Заблокувати»; посилання неактивні.
            'request' => $me->request !== null,
            'is_muted' => $me->is_muted,
            'slow_seconds' => (int) $conversation->slow_seconds,
            'automod' => is_array($conversation->automod) ? $conversation->automod : null,
            // Чат сім’ї: у ньому видно терміновий збір і кнопку «покликати».
            'rally_family' => $conversation->family_id !== null && FamilyRallies::on() && app(ModuleManager::class)->enabled('families')
                ? $this->familyContext($conversation->id)['family']?->only('id', 'slug') : null,
            'share_receipts' => $me->share_receipts,
            'pinned' => $me->pinned_at !== null,
            'folder' => $me->folder,
            'sound' => app(ChatSounds::class)->for($viewer, $conversation->id),
            // Уся папка мовчить: до якого часу («on» — доки не вимкнуть) або null.
            'folder_muted' => app(FolderMutes::class)->active($viewer)[$me->folder ?? ''] ?? null,
            'my_role' => $me->role,
            // Гостьовий чат спільноти й право банити гостя (адміни каналу — у спільноті, персонал сайту — всюди).
            'community_channel_id' => $conversation->community_channel_id,
            'guest_chat' => $guestChat,
            'unread_mark' => $this->unreadMark($conversation, $viewer, $me, $messenger),
            // Ролі спільноти для підказок після @ і підсвічування згадок.
            'mention_roles' => $channel?->community !== null ? app(RoleMentions::class)->options($channel->community, $viewer) : [],
            'can_ban_guest' => ($guestChat || $viewer->isStaff()) && $canBanGuest,
            'note' => $me->note,
            'pins' => $this->pins($conversation),
            'can_pin' => ! $conversation->isGroup() || $me->canManage(),
            // Тайм-аут: до коли не можна писати; фон чату — особистий, інакше спільний від адміністраторів.
            'timeout_until' => $me->timedOut() ? $me->timeout_until?->toIso8601String() : null,
            'background' => app(ChatBackgrounds::class)->resolve($me->background ?? $conversation->background),
            'my_background' => $me->background,
            'shared_background' => $conversation->background,
            'read_up_to' => (int) $others->filter(fn (ConversationParticipant $participant) => $participant->share_receipts && $participant->request === null)->max('last_read_message_id'),
            'members' => $conversation->isGroup()
                ? $participants
                    ->sortBy(fn (ConversationParticipant $p) => [$p->role === ConversationParticipant::ROLE_OWNER ? 0 : ($p->role === ConversationParticipant::ROLE_ADMIN ? 1 : 2), $p->user->name])
                    ->map(fn (ConversationParticipant $p) => [
                        ...($this->author($conversation->id, $p->user) ?? []),
                        'role' => $p->role,
                        'timeout_until' => $p->timedOut() ? $p->timeout_until?->toIso8601String() : null,
                    ])
                    ->values()
                    ->all()
                : [],
            'members_count' => $participants->count(),
            // Особиста бесіда з ботом: хто це і чи не вимкнула його людина.
            'bot' => $conversation->bot_app_id !== null ? $this->directBot($conversation, $viewer) : null,
        ];
    }

    /**
     * @param  Collection<int, ConversationParticipant>  $participants
     * @return list<int>
     */
    private function trustedPhotoAuthors(User $viewer, Collection $participants): array
    {
        $friends = array_flip(app(FriendshipService::class)->friendIds($viewer));

        return array_values($participants
            ->filter(fn (ConversationParticipant $p) => $p->user_id === $viewer->id || isset($friends[$p->user_id]) || TeenMode::on($p->user))
            ->map(fn (ConversationParticipant $p) => (int) $p->user_id)->all());
    }

    /**
     * @return array{app_id: int, name: string, avatar: string|null, enabled: bool}|null
     */
    private function directBot(Conversation $conversation, User $viewer): ?array
    {
        $app = DeveloperApp::query()->find($conversation->bot_app_id);
        if ($app === null) {
            return null;
        }

        return [
            'app_id' => $app->id,
            'name' => $app->botName(),
            'avatar' => $app->bot_avatar_url,
            'enabled' => BotInstall::query()->where('developer_app_id', $app->id)->where('target_type', 'user')->where('target_id', $viewer->id)->exists(),
        ];
    }

    /**
     * Закріплені повідомлення: новіші — першими.
     *
     * @return list<array{id: int, preview: string, author: string|null}>
     */
    public function pins(Conversation $conversation): array
    {
        return array_values(MessagePin::query()->where('conversation_id', $conversation->id)
            ->with(['message.user', 'message.attachments'])->latest('id')->limit(MessagePin::MAX)->get()
            ->filter(fn (MessagePin $pin) => $pin->message !== null)
            ->map(fn (MessagePin $pin) => [
                'id' => (int) $pin->message_id,
                'preview' => $this->preview($pin->message),
                'author' => $pin->message->user?->first_name,
            ])->all());
    }

    /**
     * Співрозмовники в особистих діалогах.
     *
     * @param  Collection<int, Conversation>  $conversations
     * @return array<int, User>
     */
    private function peers(Collection $conversations, User $viewer): array
    {
        $directIds = $conversations->where('type', Conversation::TYPE_DIRECT)->pluck('id');

        if ($directIds->isEmpty()) {
            return [];
        }

        return ConversationParticipant::query()
            ->with('user')
            ->whereIn('conversation_id', $directIds)
            ->where('user_id', '!=', $viewer->id)
            ->get()
            ->mapWithKeys(fn (ConversationParticipant $p) => [$p->conversation_id => $p->user])
            ->all();
    }
}
