<?php

namespace App\Services;

use App\Events\Messenger\ConversationRead;
use App\Events\Messenger\ConversationUpdated;
use App\Events\Messenger\InboxUpdated;
use App\Events\Messenger\MessageDeleted;
use App\Events\Messenger\MessageSent;
use App\Events\Messenger\MessageUpdated;
use App\Jobs\TranscribeVoiceMessage;
use App\Models\CommunityChannel;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\DeveloperApp;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Models\MessageReaction;
use App\Models\Sticker;
use App\Models\User;
use App\Models\UserBlock;
use App\Notifications\Mention;
use App\Services\Antispam\LinkFilter;
use App\Services\Antispam\ScamGuard;
use App\Services\Bots\BotEvents;
use App\Services\Bots\BotStats;
use App\Services\Chat\ChatBots;
use App\Services\Chat\ChatStreaks;
use App\Services\Chat\FolderMutes;
use App\Services\Chat\GroupStickers;
use App\Services\Chat\LinkCards;
use App\Services\Chat\MessageRequests;
use App\Services\Communities\CommunityChannels;
use App\Services\Communities\RaidGuard;
use App\Services\Communities\ReactionRoles;
use App\Services\Communities\RoleMentions;
use App\Services\Groups\GroupAudit;
use App\Services\Hub\HubSpaces;
use App\Services\Push\PushNotifier;
use App\Support\Plugins\Plugins;
use App\Support\TeenMode;
use App\Support\TrustLevel;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class Messenger
{
    public function __construct(
        private readonly FriendshipService $friendships,
        private readonly ImageStorage $images,
        private readonly MessengerPresenter $presenter,
    ) {}

    /** Надсилаємо «без звуку» (quietly). */
    private bool $quiet = false;

    public function canMessage(User $from, User $to): bool
    {
        if ($from->is($to) || $to->isBanned() || UserBlock::either($from, $to)) {
            return false;
        }

        if ($to->message_privacy === User::MESSAGES_FRIENDS || TeenMode::on($to)) {
            return $this->friendships->status($from, $to) === FriendshipService::FRIENDS;
        }

        return true;
    }

    /** Чи варто кликати людину особистим повідомленням: запрошення не мають упиратися в ліміт запиту на листування. */
    public function canInvite(User $from, User $to): bool
    {
        return $this->canMessage($from, $to) && ! app(MessageRequests::class)->exhausted($from, $to);
    }

    /**
     * Особистий діалог пари користувачів; створюється при першому зверненні.
     */
    public function direct(User $a, User $b): Conversation
    {
        $key = Conversation::directKey($a->id, $b->id);

        if ($existing = Conversation::query()->where('direct_key', $key)->first()) {
            return $existing;
        }

        try {
            return DB::transaction(function () use ($a, $b, $key) {
                $conversation = Conversation::query()->create(['type' => Conversation::TYPE_DIRECT, 'direct_key' => $key]);

                foreach ([$a, $b] as $user) {
                    $conversation->participants()->create([
                        'user_id' => $user->id,
                        'role' => ConversationParticipant::ROLE_MEMBER,
                        'joined_at' => now(),
                    ]);
                }

                return $conversation;
            });
        } catch (QueryException) {
            return Conversation::query()->where('direct_key', $key)->firstOrFail();
        }
    }

    /**
     * @param  list<int>  $userIds
     */
    public function createGroup(User $owner, string $title, array $userIds): Conversation
    {
        $members = $this->invitableFriends($owner, $userIds);

        if ($members === []) {
            throw ValidationException::withMessages(['user_ids' => 'Додайте хоча б одного друга.']);
        }

        return DB::transaction(function () use ($owner, $title, $members) {
            $conversation = Conversation::query()->create([
                'type' => Conversation::TYPE_GROUP,
                'title' => $title,
                'owner_id' => $owner->id,
            ]);

            $conversation->participants()->create([
                'user_id' => $owner->id,
                'role' => ConversationParticipant::ROLE_OWNER,
                'joined_at' => now(),
            ]);

            foreach ($members as $id) {
                $conversation->participants()->create([
                    'user_id' => $id,
                    'role' => ConversationParticipant::ROLE_MEMBER,
                    'joined_at' => now(),
                ]);
            }

            $this->system($conversation, $owner, $owner->genderForm('створив', 'створила', 'створює')." чат «{$title}»");

            return $conversation;
        });
    }

    /**
     * @param  list<int>  $userIds
     */
    public function addMembers(Conversation $conversation, User $actor, array $userIds): int
    {
        $this->ensureGroup($conversation);

        $alreadyIn = $conversation->activeParticipants()->pluck('user_id')->all();
        $ids = array_values(array_diff($this->invitableFriends($actor, $userIds), $alreadyIn));
        // Виключених на час не можна повернути, доки строк не мине.
        $banned = $conversation->participants()->whereIn('user_id', $ids)->where('banned_until', '>', now())->pluck('user_id')->all();
        if ($banned !== [] && count($banned) === count($ids)) {
            throw ValidationException::withMessages(['user_ids' => 'Цю людину виключено з чату на час — додати її можна буде пізніше.']);
        }
        $ids = array_values(array_diff($ids, $banned));

        if (count($alreadyIn) + count($ids) > Conversation::MAX_MEMBERS) {
            throw ValidationException::withMessages(['user_ids' => 'У чаті може бути не більше '.Conversation::MAX_MEMBERS.' учасників.']);
        }

        if ($ids === []) {
            return 0;
        }

        DB::transaction(function () use ($conversation, $actor, $ids) {
            foreach ($ids as $id) {
                ConversationParticipant::query()->updateOrCreate(
                    ['conversation_id' => $conversation->id, 'user_id' => $id],
                    ['role' => ConversationParticipant::ROLE_MEMBER, 'joined_at' => now(), 'left_at' => null, 'last_read_message_id' => $conversation->last_message_id],
                );
            }

            $names = User::query()->whereIn('id', $ids)->pluck('name')->implode(', ');
            $this->system($conversation, $actor, $actor->genderForm('додав', 'додала', 'додає')." {$names}");
        });

        $this->broadcastUpdated($conversation);
        app(ChatBots::class)->greet($conversation, User::query()->whereIn('id', $ids)->get());

        return count($ids);
    }

    public function removeMember(Conversation $conversation, User $actor, User $target): void
    {
        $this->ensureGroup($conversation);

        $actorRow = $conversation->participantFor($actor);
        $targetRow = $conversation->participantFor($target);
        abort_if($actorRow === null || $targetRow === null, 404);

        $leaving = $actor->is($target);
        abort_unless($leaving || ($actorRow->canManage() && $targetRow->role !== ConversationParticipant::ROLE_OWNER), 403);

        DB::transaction(function () use ($conversation, $actor, $target, $targetRow, $leaving) {
            $targetRow->update(['left_at' => now(), 'role' => ConversationParticipant::ROLE_MEMBER]);

            if ($conversation->owner_id === $target->id) {
                $heir = $conversation->activeParticipants()
                    ->orderByRaw("case when role = 'admin' then 0 else 1 end")
                    ->orderBy('joined_at')
                    ->first();

                $heir?->update(['role' => ConversationParticipant::ROLE_OWNER]);
                $conversation->update(['owner_id' => $heir?->user_id]);
            }

            $this->system(
                $conversation,
                $actor,
                $leaving
                    ? $actor->genderForm('вийшов', 'вийшла', 'виходить').' з чату'
                    : $actor->genderForm('виключив', 'виключила', 'виключає')." {$target->name}",
            );
        });

        $this->broadcastUpdated($conversation);
    }

    /**
     * Рівні довіри: новачок не надсилає посилань незнайомим в особистих і починає не більше
     * кількох нових діалогів з незнайомими на добу.
     */
    private function checkTrust(Conversation $conversation, User $sender, ?string $body): void
    {
        if ($conversation->isGroup() || ! TrustLevel::newcomer($sender)) {
            return;
        }
        $otherId = $conversation->participants()->where('user_id', '!=', $sender->id)->value('user_id');
        $other = $otherId ? User::query()->find((int) $otherId) : null;
        if ($other === null || $this->friendships->status($sender, $other) === FriendshipService::FRIENDS) {
            return;
        }
        // Власні посилання GameCon (картки тайтлів, ігор, розділів) — не спам.
        $own = array_filter([(string) parse_url((string) config('app.url'), PHP_URL_HOST), 'gamecon.online', 'www.gamecon.online']);
        if ($body !== null && array_diff(LinkFilter::hosts($body), $own) !== []) {
            throw ValidationException::withMessages(['body' => 'Новачки поки не можуть надсилати посилання незнайомим — це захист від спаму. Обмеження зникне за кілька днів активності.']);
        }
        if (! Message::query()->where('conversation_id', $conversation->id)->where('user_id', $sender->id)->exists()) {
            $started = Message::query()->where('user_id', $sender->id)->where('created_at', '>=', now()->subDay())
                ->whereIn('conversation_id', Conversation::query()->whereNotNull('direct_key')->select('id'))
                ->distinct()->count('conversation_id');
            if ($started >= TrustLevel::NEWCOMER_DAILY_DMS) {
                throw ValidationException::withMessages(['body' => 'Новачки можуть почати до '.TrustLevel::NEWCOMER_DAILY_DMS.' нових чатів з незнайомими на добу. Спробуйте завтра або додайте людину в друзі.']);
            }
        }
    }

    public function rename(Conversation $conversation, User $actor, string $title): void
    {
        $this->ensureGroup($conversation);

        if ($conversation->title === $title) {
            return;
        }

        $conversation->update(['title' => $title]);
        $this->system($conversation, $actor, $actor->genderForm('змінив', 'змінила', 'змінює')." назву на «{$title}»");
        $this->broadcastUpdated($conversation);
    }

    /**
     * @param  list<UploadedFile>  $images
     * @param  list<UploadedFile>  $documents
     * @param  array{kind: string, id: int, title: string, hint: string, href: string, image: string|null}|null  $card
     */
    public function send(Conversation $conversation, User $sender, ?string $body, array $images = [], ?int $replyToId = null, array $documents = [], ?CarbonInterface $publishAt = null, ?CarbonInterface $expiresAt = null, ?array $card = null, bool $viewOnce = false): Message
    {
        $body = $body !== null ? trim($body) : null;

        if (($body === null || $body === '') && $images === [] && $documents === [] && $card === null) {
            throw ValidationException::withMessages(['body' => 'Повідомлення порожнє.']);
        }

        $attributes = [
            'type' => Message::TYPE_TEXT,
            'body' => $body === '' ? null : $body,
        ];
        // Внутрішнє посилання GameCon чи #розділ у тексті — картка з назвою, постером і кнопкою.
        if ($card === null && $body !== null && (str_contains($body, '/') || str_contains($body, '#'))) {
            $card = app(LinkCards::class)->fromText($body, $sender);
            // Посилання не дублюємо текстом: у чаті лишається тільки блок.
            if ($card !== null) {
                $attributes['body'] = LinkCards::withoutLink($attributes['body'], $card);
            }
        }
        if ($card !== null) {
            $attributes['meta'] = ['card' => $card];
        }
        // :код: — власні емодзі сім'ї/клану/сервера, доступні відправнику.
        if ($body !== null && str_contains($body, ':')) {
            $emoji = app(GroupStickers::class)->emojiIn($sender, $body);
            if ($emoji !== []) {
                $attributes['meta'] = [...($attributes['meta'] ?? []), 'emoji' => $emoji];
            }
        }
        // Схоже на шахрайство: не блокуємо, а розмиваємо в отримувача з поясненням.
        if (($scam = app(ScamGuard::class)->warning($body)) !== null) {
            $attributes['meta'] = [...($attributes['meta'] ?? []), 'scam' => $scam];
        }
        $this->checkTrust($conversation, $sender, $body);
        if ($publishAt?->isFuture()) {
            $attributes['publish_at'] = $publishAt;
        }
        if ($expiresAt?->isFuture()) {
            $attributes['expires_at'] = $expiresAt;
        }

        $message = $this->deliver($conversation, $sender, $attributes, $replyToId, function (Message $message) use ($images, $documents, $viewOnce) {
            $position = 0;

            // Фото «на один перегляд»: оригінал у приватному сховищі, віддається лише через одноразове відкриття.
            if ($viewOnce) {
                foreach ($images as $file) {
                    [$width, $height] = @getimagesize($file->getRealPath()) ?: [null, null];
                    $message->attachments()->create([
                        'type' => MessageAttachment::TYPE_IMAGE,
                        'disk' => MessageAttachment::PRIVATE_DISK,
                        'path' => $file->store('message-once/'.now()->format('Y/m'), MessageAttachment::PRIVATE_DISK),
                        'mime' => Str::limit((string) $file->getMimeType(), 64, ''),
                        'size' => $file->getSize(),
                        'width' => $width,
                        'height' => $height,
                        'meta' => ['view_once' => true],
                        'position' => $position++,
                    ]);
                }

                return;
            }

            foreach ($images as $file) {
                $message->attachments()->create([
                    'type' => MessageAttachment::TYPE_IMAGE,
                    ...$this->images->store($file, 'messages'),
                    'position' => $position++,
                ]);
            }

            foreach ($documents as $file) {
                $message->attachments()->create([
                    'type' => MessageAttachment::TYPE_FILE,
                    'disk' => MessageAttachment::PRIVATE_DISK,
                    'path' => $file->store('message-files/'.now()->format('Y/m'), MessageAttachment::PRIVATE_DISK),
                    'name' => Str::limit($this->cleanName($file->getClientOriginalName()), 180, ''),
                    'mime' => Str::limit((string) $file->getClientMimeType(), 64, ''),
                    'size' => $file->getSize(),
                    'position' => $position++,
                ]);
            }
        });
        app(ChatBots::class)->maybeAiReply($conversation, $message);
        if ($body !== null && str_contains($body, '@') && ! $publishAt?->isFuture()) {
            $this->notifyMentions($conversation, $sender, $body, $this->quiet);
            $this->notifyRoles($conversation, $sender, $body);
        }

        return $message;
    }

    /**
     * @ім’я в чаті: згаданий учасник бесіди отримує сповіщення, навіть якщо заглушив її.
     * Чужих людей не кличемо — лише тих, хто в цій бесіді.
     */
    public function notifyMentions(Conversation $conversation, User $sender, string $body, bool $quiet = false): void
    {
        $people = app(Mentions::class)->people($body, $sender);
        if ($people->isEmpty()) {
            return;
        }
        $inside = $conversation->participants()->whereNull('left_at')->whereNull('request')->whereIn('user_id', $people->pluck('id')->all())->pluck('user_id')->all();
        if ($inside === []) {
            return;
        }
        $space = app(Plugins::class)->on('hub') ? app(HubSpaces::class)->spaceOf($conversation) : null;
        $url = $space !== null ? "/hub/{$space}?room={$conversation->id}" : "/messages/{$conversation->id}";
        $excerpt = mb_substr($body, 0, 80);
        foreach ($people as $user) {
            if (in_array($user->id, $inside, false)) {
                $user->notify(new Mention($sender, $url, $excerpt, silent: $quiet));
            }
        }
    }

    /** @роль у каналі спільноти: сповіщення всім із цією роллю, хто бачить канал. */
    private function notifyRoles(Conversation $conversation, User $sender, string $body): void
    {
        $channel = $conversation->community_channel_id === null ? null : CommunityChannel::query()->with('community')->find($conversation->community_channel_id);
        if ($channel !== null) {
            app(RoleMentions::class)->notify($channel->community, $channel, $sender, $body, "/c/{$channel->community->slug}/channels/{$channel->id}");
        }
    }

    /**
     * Повідомлення гостя без акаунта (гостьовий чат каналу спільноти): без автора, з іменем у meta.
     * Відбиток IP — лише хеш, щоб адміністрація могла відсікти спамера.
     */
    public function sendAsGuest(Conversation $conversation, string $name, string $body, string $ipHash): Message
    {
        $message = DB::transaction(function () use ($conversation, $name, $body, $ipHash) {
            $message = $conversation->messages()->create([
                'type' => Message::TYPE_TEXT,
                'body' => trim($body),
                'user_id' => null,
                'meta' => ['guest' => ['name' => $name, 'ip' => $ipHash]],
            ]);
            $this->touch($conversation, $message);

            return $message;
        });
        $this->broadcastNew($conversation, $message);

        return $message;
    }

    /** Повідомлення від бота бесіди (привітання, автопост): без автора-людини, з іменем бота в meta. */
    public function sendAsBot(Conversation $conversation, string $botName, string $body): Message
    {
        $message = DB::transaction(function () use ($conversation, $botName, $body) {
            $message = $conversation->messages()->create([
                'type' => Message::TYPE_TEXT,
                'body' => trim($body),
                'user_id' => null,
                'meta' => ['bot' => ['name' => $botName]],
            ]);
            $this->touch($conversation, $message);

            return $message;
        });
        $this->broadcastNew($conversation, $message);

        return $message;
    }

    /**
     * Повідомлення бота GameCon (застосунок розробника): текст, картки й кнопки вже перевірені в BotMessages.
     *
     * @param  array{body: ?string, meta: array<string, mixed>, reply_to_id?: int|null}  $attributes
     */
    public function sendFromBot(Conversation $conversation, array $attributes): Message
    {
        $replyTo = $attributes['reply_to_id'] ?? null;
        if ($replyTo !== null && ! $conversation->messages()->whereKey($replyTo)->exists()) {
            $replyTo = null;
        }
        $message = DB::transaction(function () use ($conversation, $attributes, $replyTo) {
            $message = $conversation->messages()->create([
                'type' => Message::TYPE_TEXT,
                'body' => $attributes['body'],
                'user_id' => null,
                'reply_to_id' => $replyTo,
                'meta' => $attributes['meta'],
            ]);
            $this->touch($conversation, $message);

            return $message;
        });
        $this->broadcastNew($conversation, $message);
        if (is_int($appId = $attributes['meta']['bot']['app_id'] ?? null)) {
            BotStats::hit($appId, 'messages');
        }

        return $message;
    }

    /**
     * Бот змінює своє повідомлення (текст, картки, кнопки).
     *
     * @param  array{body: ?string, meta: array<string, mixed>}  $attributes
     */
    public function editFromBot(Message $message, array $attributes): Message
    {
        $message->update(['body' => $attributes['body'], 'meta' => $attributes['meta'], 'edited_at' => now()]);
        $payload = $this->presenter->message($this->presenter->load($message));
        $this->broadcast(new MessageUpdated($message->conversation_id, $payload));

        return $message;
    }

    /** Видалення ботом (своє повідомлення або чуже з правом MANAGE_MESSAGES). */
    public function deleteByBot(Message $message): void
    {
        $this->remove($message);
    }

    public function sendSticker(Conversation $conversation, User $sender, Sticker $sticker, ?int $replyToId = null): Message
    {
        $group = app(GroupStickers::class)->badge($sticker);

        return $this->deliver($conversation, $sender, [
            'type' => Message::TYPE_STICKER,
            'meta' => ['sticker' => ['id' => $sticker->id, 'path' => $sticker->path, 'emoji' => $sticker->emoji, ...($group !== null ? ['group' => $group] : [])]],
        ], $replyToId);
    }

    /**
     * Міні-гра в чаті (стан — у meta.game).
     *
     * @param  array<string, mixed>  $game
     */
    public function sendGame(Conversation $conversation, User $sender, string $title, array $game): Message
    {
        return $this->deliver($conversation, $sender, ['type' => Message::TYPE_GAME, 'body' => $title, 'meta' => ['game' => $game]], null);
    }

    /**
     * Новий стан гри — усім учасникам чату.
     *
     * @param  array<string, mixed>  $game
     */
    public function updateGame(Message $message, array $game): void
    {
        $meta = $message->meta ?? [];
        $meta['game'] = $game;
        $message->forceFill(['meta' => $meta])->save();
        $this->broadcast(new MessageUpdated($message->conversation_id, $this->presenter->message($this->presenter->load($message))));
    }

    /**
     * @param  list<int>  $waveform  Нормалізовані піки 0–100 для відмальовування хвилі.
     */
    public function sendVoice(Conversation $conversation, User $sender, UploadedFile $audio, int $duration, array $waveform, ?int $replyToId = null): Message
    {
        $extension = match (true) {
            str_contains((string) $audio->getMimeType(), 'ogg') => 'ogg',
            str_contains((string) $audio->getMimeType(), 'mp4'), str_contains((string) $audio->getMimeType(), 'm4a') => 'm4a',
            str_contains((string) $audio->getMimeType(), 'mpeg') => 'mp3',
            default => 'webm',
        };

        $message = $this->deliver($conversation, $sender, ['type' => Message::TYPE_VOICE], $replyToId, function (Message $message) use ($audio, $duration, $waveform, $extension) {
            $message->attachments()->create([
                'type' => MessageAttachment::TYPE_VOICE,
                'path' => $audio->storeAs('voice/'.now()->format('Y/m'), Str::random(32).'.'.$extension, 'public'),
                'mime' => Str::limit((string) $audio->getMimeType(), 64, ''),
                'size' => $audio->getSize(),
                'duration' => $duration,
                'meta' => ['waveform' => array_map(fn ($v) => max(0, min(100, (int) $v)), array_slice($waveform, 0, 64))],
            ]);
        });
        // Пошук по голосових: розшифровка у фоні, якщо підключено ключ.
        if (app(Plugins::class)->onForSite('voice_search')) {
            $attachment = $message->attachments()->first();
            if ($attachment !== null) {
                TranscribeVoiceMessage::dispatch($attachment->id);
            }
        }

        return $message;
    }

    /** Відеоповідомлення-кружок (до хвилини, з камери). */
    public function sendVideoNote(Conversation $conversation, User $sender, UploadedFile $video, int $duration, ?int $replyToId = null): Message
    {
        $mime = (string) $video->getMimeType();
        $extension = match (true) {
            str_contains($mime, 'mp4') => 'mp4',
            str_contains($mime, 'quicktime') => 'mov',
            default => 'webm',
        };

        return $this->deliver($conversation, $sender, ['type' => Message::TYPE_VIDEO_NOTE], $replyToId, function (Message $message) use ($video, $duration, $extension) {
            $message->attachments()->create([
                'type' => MessageAttachment::TYPE_VIDEO_NOTE,
                'path' => $video->storeAs('video-notes/'.now()->format('Y/m'), Str::random(32).'.'.$extension, 'public'),
                'mime' => Str::limit((string) $video->getMimeType(), 64, ''),
                'size' => $video->getSize(),
                'duration' => $duration,
            ]);
        });
    }

    /**
     * Відповідь у гілці під повідомленням групи: окремо від основної стрічки, лічильник — у кореня.
     */
    public function sendInThread(Conversation $conversation, User $sender, Message $root, string $body): Message
    {
        $body = trim($body);
        if ($body === '') {
            throw ValidationException::withMessages(['body' => 'Повідомлення порожнє.']);
        }
        abort_unless($conversation->isGroup() && $root->conversation_id === $conversation->id && $root->thread_root_id === null && ! $root->trashed() && $root->type !== Message::TYPE_SYSTEM, 404);

        $reply = $this->deliver($conversation, $sender, ['type' => Message::TYPE_TEXT, 'body' => $body, 'thread_root_id' => $root->id], null);
        $root->forceFill(['thread_count' => $root->thread_count + 1, 'thread_last_at' => $reply->created_at])->save();
        $this->broadcast(new MessageUpdated($conversation->id, $this->presenter->message($this->presenter->load($root))));

        return $reply;
    }

    /**
     * Реакція на повідомлення: одна на людину; та сама ще раз — прибрати. Усім у бесіді — оновлене повідомлення.
     */
    public function react(Message $message, User $user, ?string $emoji): Message
    {
        // Реакцію видно відправнику — отже, запит прийнято.
        if (! $message->conversation->isGroup()) {
            app(MessageRequests::class)->accept($message->conversation, $user);
        }
        $current = MessageReaction::query()->where('message_id', $message->id)->where('user_id', $user->id)->value('emoji');
        MessageReaction::query()->where('message_id', $message->id)->where('user_id', $user->id)->delete();
        if ($emoji !== null && $emoji !== $current) {
            MessageReaction::query()->create(['message_id' => $message->id, 'user_id' => $user->id, 'emoji' => $emoji, 'created_at' => now()]);
        }
        $message->unsetRelation('reactions');
        app(ReactionRoles::class)->apply($message, $user, $emoji !== $current ? $emoji : null);
        $payload = $this->presenter->message($this->presenter->load($message));
        $this->broadcast(new MessageUpdated($message->conversation_id, $payload));

        return $message;
    }

    /**
     * Повідомлення з вибором ролей: реакція дає роль (канал спільноти).
     *
     * @param  list<array{emoji: string, role_id: int, name: string, color: string|null}>  $items
     */
    public function sendRolePick(Conversation $conversation, User $sender, string $body, array $items): Message
    {
        return $this->deliver($conversation, $sender, ['type' => Message::TYPE_TEXT, 'body' => $body, 'meta' => ['role_pick' => $items]], null);
    }

    public function sendContact(Conversation $conversation, User $sender, User $contact, ?int $replyToId = null): Message
    {
        return $this->deliver($conversation, $sender, [
            'type' => Message::TYPE_CONTACT,
            'meta' => ['contact_id' => $contact->id],
        ], $replyToId);
    }

    /**
     * Опитування в груповому чаті.
     *
     * @param  list<string>  $options
     */
    public function sendPoll(Conversation $conversation, User $sender, string $question, array $options, bool $multiple, bool $anonymous): Message
    {
        return $this->deliver($conversation, $sender, [
            'type' => Message::TYPE_POLL,
            'body' => $question,
            'meta' => ['poll' => ['options' => array_values($options), 'multiple' => $multiple, 'anonymous' => $anonymous, 'closed' => false]],
        ], null);
    }

    /**
     * Голос в опитуванні: список обраних варіантів (порожній — забрати голос). Усім — оновлене повідомлення.
     *
     * @param  list<int>  $choices
     */
    public function votePoll(Message $message, User $user, array $choices): void
    {
        $poll = $message->meta['poll'] ?? [];
        abort_if($poll === [] || ($poll['closed'] ?? false), 422, 'Опитування закрито.');
        $count = count($poll['options'] ?? []);
        $choices = array_values(array_unique(array_filter($choices, fn (int $i) => $i >= 0 && $i < $count)));
        if (! ($poll['multiple'] ?? false)) {
            $choices = array_slice($choices, 0, 1);
        }
        DB::transaction(function () use ($message, $user, $choices) {
            DB::table('message_poll_votes')->where('message_id', $message->id)->where('user_id', $user->id)->delete();
            foreach ($choices as $i) {
                DB::table('message_poll_votes')->insertOrIgnore(['message_id' => $message->id, 'user_id' => $user->id, 'option' => $i, 'created_at' => now()]);
            }
        });
        $this->broadcast(new MessageUpdated($message->conversation_id, $this->presenter->message($this->presenter->load($message))));
    }

    /** Закрити опитування: голосувати більше не можна, підсумок лишається. */
    public function closePoll(Message $message): void
    {
        $meta = $message->meta ?? [];
        $meta['poll']['closed'] = true;
        $message->forceFill(['meta' => $meta])->save();
        $this->updated($message);
    }

    /**
     * Картка запланованого дзвінка (див. CallPlans).
     *
     * @param  callable(Message): void  $attach
     */
    public function sendCallPlan(Conversation $conversation, User $sender, string $title, callable $attach): Message
    {
        return $this->deliver($conversation, $sender, ['type' => Message::TYPE_CALL_PLAN, 'body' => $title], null, $attach);
    }

    /**
     * Картка «Коли всім зручно» (див. TimePolls).
     *
     * @param  callable(Message): void  $attach
     */
    public function sendTimePoll(Conversation $conversation, User $sender, string $title, callable $attach): Message
    {
        return $this->deliver($conversation, $sender, ['type' => Message::TYPE_TIME_POLL, 'body' => $title], null, $attach);
    }

    /** Картка в чаті змінилася — усім її новий вигляд. */
    public function updated(Message $message): void
    {
        $this->broadcast(new MessageUpdated($message->conversation_id, $this->presenter->message($this->presenter->load($message))));
    }

    public function forward(Conversation $target, User $sender, Message $source): Message
    {
        $source->loadMissing(['user', 'attachments']);
        $meta = $source->meta ?? [];
        // Без звуку — вибір того, хто надсилає, а не автора оригіналу.
        unset($meta['quiet']);
        $meta['forward'] = [
            'name' => $source->user->name ?? 'GameCon',
            'username' => $source->user?->username,
        ];

        return $this->deliver($target, $sender, [
            'type' => $source->type,
            'body' => $source->body,
            'meta' => $meta,
        ], null, function (Message $copy) use ($source): void {
            foreach ($source->attachments as $attachment) {
                $copy->attachments()->create($attachment->only([
                    'type', 'disk', 'path', 'name', 'mime', 'width', 'height', 'size', 'tint', 'duration', 'meta', 'position',
                ]));
            }
        });
    }

    /**
     * «Без звуку»: повідомлення, надіслані всередині, приходять тихо — без звуку й вібрації, але з лічильником.
     *
     * @template T
     *
     * @param  callable(): T  $send
     * @return T
     */
    public function quietly(bool $quiet, callable $send): mixed
    {
        $before = $this->quiet;
        $this->quiet = $quiet;
        try {
            return $send();
        } finally {
            $this->quiet = $before;
        }
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @param  (callable(Message): void)|null  $attach
     */
    private function deliver(Conversation $conversation, User $sender, array $attributes, ?int $replyToId, ?callable $attach = null): Message
    {
        if ($this->quiet) {
            $attributes['meta'] = [...($attributes['meta'] ?? []), 'quiet' => true];
        }
        if ($replyToId !== null && ! $conversation->messages()->whereKey($replyToId)->exists()) {
            $replyToId = null;
        }

        app(MessageRequests::class)->beforeSend($conversation, $sender);

        $publishAt = $attributes['publish_at'] ?? null;
        $scheduled = $publishAt instanceof CarbonInterface && $publishAt->isFuture();

        $message = DB::transaction(function () use ($conversation, $sender, $attributes, $replyToId, $attach, $scheduled) {
            $message = $conversation->messages()->create([
                ...$attributes,
                'user_id' => $sender->id,
                'reply_to_id' => $replyToId,
            ]);

            if ($attach) {
                $attach($message);
            }

            if (! $scheduled) {
                $this->touch($conversation, $message);
                $conversation->participants()->where('user_id', $sender->id)->update(['last_read_message_id' => $message->id]);
            }

            return $message;
        });

        if (! $scheduled) {
            $this->broadcastNew($conversation, $message);
            rescue(fn () => app(ChatStreaks::class)->touch($conversation, $sender), report: true);
            // Боти — після відповіді людині: ШІ-відповідь чи зайнятий шлюз не мають гальмувати надсилання.
            $bots = fn () => rescue(fn () => app(BotEvents::class)->created($conversation, $message, $sender), report: true);
            app()->runningInConsole() ? $bots() : defer($bots)->always();
        }

        return $message;
    }

    public function publishDue(): int
    {
        $count = 0;
        Message::query()
            ->whereNotNull('publish_at')
            ->where('publish_at', '<=', now())
            ->orderBy('id')
            ->limit(100)
            ->get()
            ->each(function (Message $message) use (&$count): void {
                $when = $message->publish_at ?? now();
                $message->forceFill(['publish_at' => null, 'created_at' => $when])->save();
                $conversation = $message->conversation;
                $this->touch($conversation, $message);
                if ($message->user_id) {
                    $conversation->participants()->where('user_id', $message->user_id)->update(['last_read_message_id' => $message->id]);
                }
                $this->broadcastNew($conversation, $message);
                // @ім’я у відкладеному повідомленні: сповіщення — коли воно вийшло, а не коли його написали.
                if ($message->user !== null && str_contains((string) $message->body, '@')) {
                    $this->notifyMentions($conversation, $message->user, (string) $message->body, $message->isQuiet());
                }
                $count++;
            });

        return $count;
    }

    public function expireDue(): int
    {
        $count = 0;
        Message::query()
            ->whereNotNull('expires_at')
            ->where('expires_at', '<=', now())
            ->orderBy('id')
            ->limit(100)
            ->get()
            ->each(function (Message $message) use (&$count): void {
                if (! $message->trashed()) {
                    $this->remove($message);
                    $count++;
                }
            });

        return $count;
    }

    private function cleanName(string $name): string
    {
        $name = preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', '', $name) ?? '';

        return trim($name) !== '' ? trim($name) : 'file';
    }

    public function edit(Message $message, User $user, string $body): Message
    {
        abort_unless($message->isEditableBy($user), 403, 'Редагувати можна лише власні повідомлення протягом доби.');

        $message->update(['body' => trim($body), 'edited_at' => now()]);

        $payload = $this->presenter->message($this->presenter->load($message));
        $this->broadcast(new MessageUpdated($message->conversation_id, $payload));
        rescue(fn () => app(BotEvents::class)->updated($message), report: true);

        return $message;
    }

    /** Своє — завжди, чуже — лише керівник групи. */
    public function deletable(Message $message, User $user): bool
    {
        return $message->type !== Message::TYPE_SYSTEM
            && ($message->user_id === $user->id || ($message->conversation->isGroup() && $message->conversation->participantFor($user)?->canManage()));
    }

    /** Зникаюче й фото «на один перегляд» не пересилаються: копія пережила б оригінал. */
    public function forwardable(Message $message): bool
    {
        // Запланований дзвінок і вибір часу живуть лише у своєму чаті: вони — для його учасників.
        return ! in_array($message->type, [Message::TYPE_SYSTEM, Message::TYPE_CALL_PLAN, Message::TYPE_TIME_POLL], true)
            && $message->expires_at === null
            && ! $message->publish_at?->isFuture()
            && ! $message->attachments->contains(fn (MessageAttachment $file) => ($file->meta['view_once'] ?? false) === true);
    }

    public function delete(Message $message, User $user): void
    {
        $conversation = $message->conversation;
        abort_unless($this->deletable($message, $user), 403);

        // Чуже повідомлення прибрав керівник — у журнал групи.
        if ($message->user_id !== $user->id) {
            rescue(function () use ($conversation, $message, $user) {
                $audit = app(GroupAudit::class);
                $group = $audit->forConversation($conversation);
                if ($group !== null) {
                    $author = $message->user;
                    $snippet = Str::limit(trim((string) $message->body), 80);
                    $audit->record($group, $user, 'message.delete', $snippet !== '' ? "«{$snippet}»" : '', $author);
                }
            }, report: true);
        }

        $this->remove($message);
    }

    /** Видалення модератором за скаргою: без перевірки прав учасника. */
    public function moderatorDelete(Message $message): void
    {
        if (! $message->trashed()) {
            $this->remove($message);
        }
    }

    private function remove(Message $message): void
    {
        $conversation = $message->conversation;
        rescue(fn () => app(BotEvents::class)->deleted($message), report: true);

        DB::transaction(function () use ($message, $conversation) {
            $message->delete();

            if ($conversation->last_message_id === $message->id) {
                $previous = $conversation->messages()
                    ->where(fn ($query) => $query->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
                    ->where(fn ($query) => $query->whereNull('expires_at')->orWhere('expires_at', '>', now()))
                    ->latest('id')
                    ->first();
                $conversation->update([
                    'last_message_id' => $previous?->id,
                    'last_message_at' => $previous !== null ? $previous->created_at : $conversation->last_message_at,
                ]);
            }
        });

        $this->broadcast(new MessageDeleted($conversation->id, $message->id));
    }

    public function markRead(Conversation $conversation, User $user, int $messageId): void
    {
        $messageId = min($messageId, (int) $conversation->last_message_id);
        $me = $conversation->participantFor($user);

        $conversation->participants()
            ->where('user_id', $user->id)
            ->whereNull('left_at')
            ->update(['marked_unread' => false]);

        $updated = $conversation->participants()
            ->where('user_id', $user->id)
            ->whereNull('left_at')
            ->where(fn (Builder $q) => $q->whereNull('last_read_message_id')->orWhere('last_read_message_id', '<', $messageId))
            ->update(['last_read_message_id' => $messageId]);

        if ($updated) {
            // Запит на листування: відправник не має дізнатися, що його прочитали.
            if ($me?->share_receipts !== false && $me?->request === null) {
                $this->broadcast(new ConversationRead($conversation->id, $user->id, $messageId));
            }
            $this->broadcast(new InboxUpdated($user->id, $conversation->id, null));
            rescue(fn () => app(PushNotifier::class)->read($user->id, 'chat-'.$conversation->id), report: false);
        }
    }

    public function markUnread(Conversation $conversation, User $user): void
    {
        $conversation->participants()
            ->where('user_id', $user->id)
            ->whereNull('left_at')
            ->update(['marked_unread' => true]);
    }

    public function setMuted(Conversation $conversation, User $user, bool $muted): void
    {
        $conversation->participants()->where('user_id', $user->id)->update(['is_muted' => $muted]);
    }

    public function setSlow(Conversation $conversation, User $actor, int $seconds): void
    {
        $this->ensureGroup($conversation);
        abort_unless($conversation->participantFor($actor)?->canManage(), 403);
        abort_unless(in_array($seconds, [0, 10, 30, 60], true), 422);
        $conversation->forceFill(['slow_seconds' => $seconds])->save();
    }

    /**
     * Автомодерація групи (керують власник і адміни): посилання, капс, флуд, свої заборонені слова.
     *
     * @param  array{links?: bool, caps?: bool, flood?: bool, words?: list<string>}  $settings
     */
    public function setAutomod(Conversation $conversation, User $actor, array $settings): void
    {
        $this->ensureGroup($conversation);
        abort_unless($conversation->participantFor($actor)?->canManage(), 403);
        $words = array_values(array_unique(array_filter(array_map(
            fn ($w) => mb_strtolower(trim((string) $w)),
            array_slice($settings['words'] ?? [], 0, 50),
        ), fn (string $w) => $w !== '' && mb_strlen($w) <= 40)));
        $conversation->forceFill(['automod' => [
            'links' => (bool) ($settings['links'] ?? false),
            'caps' => (bool) ($settings['caps'] ?? false),
            'flood' => (bool) ($settings['flood'] ?? false),
            'words' => $words,
        ]])->save();
    }

    public function setMemberRole(Conversation $conversation, User $actor, User $target, string $role): void
    {
        $this->ensureGroup($conversation);
        abort_unless($conversation->participantFor($actor)?->role === ConversationParticipant::ROLE_OWNER, 403);
        abort_unless(in_array($role, [ConversationParticipant::ROLE_ADMIN, ConversationParticipant::ROLE_MEMBER], true), 422);
        $row = $conversation->participantFor($target);
        abort_if($row === null || $row->role === ConversationParticipant::ROLE_OWNER || $actor->is($target), 422);
        $row->forceFill(['role' => $role])->save();
    }

    public function assertCanSend(Conversation $conversation, User $user): void
    {
        // Канал спільноти: «Оголошення» — лише адміністратори, приватний — лише ті, хто має доступ.
        if ($conversation->community_channel_id !== null) {
            $channel = CommunityChannel::query()->with('community')->find($conversation->community_channel_id);
            abort_unless($channel !== null && app(CommunityChannels::class)->canPost($channel, $user), 403, 'У цьому каналі пишуть лише адміністратори.');
            abort_if(app(RaidGuard::class)->silences($channel->community, $channel->community->membershipFor($user)), 403, 'У спільноті тимчасовий захист від нальоту — новачки зможуть писати трохи згодом.');
        }
        // Тайм-аут від адміністраторів: читати можна, писати — ні до вказаного часу.
        $me = $conversation->participantFor($user);
        if ($me?->timedOut() && $me->timeout_until !== null) {
            abort(403, 'Вам тимчасово заборонено писати тут — до '.$me->timeout_until->timezone('Europe/Kyiv')->format('d.m H:i').'.');
        }
        $seconds = (int) $conversation->slow_seconds;
        if ($seconds <= 0 || ! $conversation->isGroup()) {
            return;
        }
        if ($conversation->participantFor($user)?->canManage()) {
            return;
        }
        $last = $conversation->messages()->where('user_id', $user->id)->latest('id')->first();
        if ($last && $last->created_at->gt(now()->subSeconds($seconds))) {
            throw ValidationException::withMessages(['body' => 'Повільний режим: зачекайте перед наступним повідомленням.']);
        }
    }

    /**
     * Кількість бесід з непрочитаними повідомленнями (без вимкнених сповіщень).
     */
    public function unreadConversations(User $user): int
    {
        return ConversationParticipant::query()
            ->where('user_id', $user->id)
            ->whereNull('left_at')
            ->tap(fn ($q) => app(FolderMutes::class)->audible($q, $user))
            ->whereNull('request')
            ->whereIn('conversation_id', Conversation::query()->whereNull('community_channel_id')->select('id'))
            ->where(fn ($query) => $query
                ->where('marked_unread', true)
                ->orWhereExists(fn ($q) => $this->unreadMessages($q, $user->id, 'conversation_participants')))
            ->count();
    }

    /**
     * Підзапит непрочитаних повідомлень для рядка учасника з таблиці $participants.
     */
    public function unreadMessages(QueryBuilder $query, int $userId, string $participants): void
    {
        $query->from('messages')
            ->whereColumn('messages.conversation_id', $participants === 'me' ? 'me.conversation_id' : 'conversation_participants.conversation_id')
            ->whereRaw($participants === 'me'
                ? 'messages.id > coalesce(me.last_read_message_id, 0)'
                : 'messages.id > coalesce(conversation_participants.last_read_message_id, 0)')
            ->whereNull('messages.deleted_at')
            ->where(fn ($q) => $q->whereNull('messages.publish_at')->orWhere('messages.publish_at', '<=', now()))
            ->where(fn ($q) => $q->whereNull('messages.expires_at')->orWhere('messages.expires_at', '>', now()))
            ->where(fn ($q) => $q->whereNull('messages.user_id')->orWhere('messages.user_id', '!=', $userId));
    }

    /**
     * @param  list<int>  $userIds
     * @return list<int>
     */
    private function invitableFriends(User $actor, array $userIds): array
    {
        $friendIds = $this->friendships->friendIds($actor);
        $ids = array_values(array_unique(array_map('intval', array_intersect($userIds, $friendIds))));
        if ($ids === []) {
            return [];
        }
        // «Хто може додавати мене в бесіди: ніхто» — таких лише за посиланням-запрошенням.
        $closed = User::query()->whereIn('id', $ids)->where('preferences->group_add', 'nobody')->pluck('id')->map(fn ($id) => (int) $id)->all();

        return array_values(array_diff($ids, $closed));
    }

    private function ensureGroup(Conversation $conversation): void
    {
        abort_unless($conversation->isGroup(), 422, 'Дія доступна лише в груповому чаті.');
        abort_if($conversation->isFamily(), 422, 'Учасниками чату сім’ї керує сама сім’я.');
    }

    /**
     * Системне повідомлення без автора (бот сім’ї, тижневі звіти).
     *
     * @param  array<string, mixed>  $meta
     */
    public function announce(Conversation $conversation, string $text, array $meta = []): Message
    {
        $message = $conversation->messages()->create([
            'user_id' => null,
            'type' => Message::TYPE_SYSTEM,
            'body' => $text,
            'meta' => $meta ?: null,
        ]);

        $this->touch($conversation, $message);
        DB::afterCommit(fn () => $this->broadcastNew($conversation, $message));

        return $message;
    }

    /** Службовий рядок у бесіді від імені людини («… обмежив …») і оновлення бесіди в усіх. */
    public function noticeBy(Conversation $conversation, User $actor, string $text): Message
    {
        $message = DB::transaction(fn () => $this->system($conversation, $actor, $text));
        $this->broadcastUpdated($conversation);

        return $message;
    }

    /** Службовий рядок від імені бота (модерація: тайм-аут, фільтр слів). */
    public function noticeByBot(Conversation $conversation, DeveloperApp $app, string $text): Message
    {
        $message = DB::transaction(function () use ($conversation, $app, $text) {
            $message = $conversation->messages()->create([
                'user_id' => null,
                'type' => Message::TYPE_SYSTEM,
                'body' => $app->botName().' '.$text,
                'meta' => ['bot_app_id' => $app->id],
            ]);
            $this->touch($conversation, $message);
            DB::afterCommit(fn () => $this->broadcastNew($conversation, $message));

            return $message;
        });
        $this->broadcastUpdated($conversation);

        return $message;
    }

    private function system(Conversation $conversation, User $actor, string $text): Message
    {
        $message = $conversation->messages()->create([
            'user_id' => null,
            'type' => Message::TYPE_SYSTEM,
            'body' => "{$actor->name} {$text}",
            'meta' => ['actor_id' => $actor->id],
        ]);

        $this->touch($conversation, $message);
        $conversation->participants()->where('user_id', $actor->id)->update(['last_read_message_id' => $message->id]);

        DB::afterCommit(fn () => $this->broadcastNew($conversation, $message));

        return $message;
    }

    private function touch(Conversation $conversation, Message $message): void
    {
        $conversation->forceFill(['last_message_id' => $message->id, 'last_message_at' => $message->created_at])->save();
    }

    private function broadcastNew(Conversation $conversation, Message $message): void
    {
        $payload = $this->presenter->message($this->presenter->load($message));
        $this->broadcast(new MessageSent($conversation->id, $payload));

        $conversation->activeParticipants()->whereNull('request')->pluck('user_id')->each(
            fn (int $userId) => $this->broadcast(new InboxUpdated($userId, $conversation->id, $payload)),
        );

        // Push у застосунок — як і реальний час, не має ламати відправку повідомлення.
        rescue(fn () => app(PushNotifier::class)->message($conversation, $message, $payload), report: true);
    }

    private function broadcastUpdated(Conversation $conversation): void
    {
        $this->broadcast(new ConversationUpdated($conversation->id));
    }

    /**
     * Реальний час — бонус: якщо Reverb недоступний, повідомлення все одно зберігається.
     */
    private function broadcast(object $event): void
    {
        rescue(fn () => broadcast($event), report: true);
    }
}
