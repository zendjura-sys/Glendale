<?php

namespace App\Services\Pc;

use App\Models\Clan;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Message;
use App\Models\MessageAttachment;
use App\Models\User;
use App\Services\Chat\FolderMutes;
use App\Services\Families\FamilyRallies;
use App\Services\MessengerPresenter;
use App\Services\Party\Reputation;
use App\Support\LiveCast\StreamerMode;
use App\Support\Modules\ModuleManager;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Str;

/**
 * Повідомлення чатів поверх гри (ПК-програма): лише вибрані людиною чати, без приглушених і заблокованих.
 * Що саме можна показати, вирішує сервер, тож програма не отримує зайвого тексту:
 * зникаючі, одноразові й підозрілі повідомлення приходять без нього.
 */
class ChatOverlay
{
    public const KINDS = ['family', 'clan', 'direct'];

    /** Скільки повідомлень віддаємо за один запит: у грі важливі останні. */
    public const LIMIT = 5;

    public function __construct(private readonly MessengerPresenter $presenter, private readonly GameFocus $focus) {}

    /**
     * Нове після `$after`. Без `$after` — лише точка відліку, щоб на початку гри не висипати старе.
     *
     * `$duringFocus` і `$duringStream` — людина сама дозволила показ під час «Не турбувати» в грі та в режимі
     * стримера. У режимі стримера навіть тоді не віддаємо ні імен, ні тексту: екран бачать глядачі.
     *
     * @param  list<string>  $kinds
     * @return array{cursor: int, quiet: 'dnd'|'focus'|'streamer'|null, messages: list<array<string, mixed>>, rally: array<string, mixed>|null}
     */
    public function poll(User $user, array $kinds, ?int $after, bool $duringFocus, bool $duringStream = false): array
    {
        $chats = $this->conversations($user, $kinds);
        // Точка відліку спільна для всіх чатів: щойно ввімкнений чи розглушений чат не висипає старе.
        $latest = (int) Message::query()->withTrashed()->max('id');
        $streaming = StreamerMode::active($user);
        $quiet = $this->quiet($user, $duringFocus, $streaming && ! $duringStream);
        $cursor = max($latest, (int) $after);
        $rally = $this->rally($user, $streaming);
        if ($after === null || $quiet !== null || $chats === [] || $latest <= $after) {
            return ['cursor' => $cursor, 'quiet' => $quiet, 'messages' => [], 'rally' => $rally];
        }

        $messages = Message::query()
            ->with(['user', 'attachments'])
            ->whereIn('conversation_id', array_keys($chats))
            ->where('id', '>', $after)
            ->where('id', '<=', $latest)
            ->whereNotNull('user_id')
            ->where('user_id', '!=', $user->id)
            ->whereNotIn('user_id', Reputation::blockedIds($user))
            ->where('type', '!=', Message::TYPE_SYSTEM)
            ->where(fn (Builder $q) => $q->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
            ->where(fn (Builder $q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->latest('id')->limit(self::LIMIT)->get()->reverse();

        return [
            'cursor' => $cursor,
            'quiet' => null,
            'rally' => $rally,
            'messages' => array_values($messages->map(function (Message $m) use ($chats, $streaming) {
                $chat = $chats[$m->conversation_id];
                $hidden = $streaming ? 'streamer' : $this->hidden($m);

                return [
                    'id' => $m->id,
                    'conversation_id' => $m->conversation_id,
                    'kind' => $chat['kind'],
                    'title' => $streaming ? null : $chat['title'],
                    // У сім’ї людину знають за ігровим ніком, як і в самому чаті.
                    'author' => $streaming ? null : (string) ($this->presenter->author($m->conversation_id, $m->user)['name'] ?? 'Гравець'),
                    'text' => $hidden === null ? Str::limit($this->presenter->preview($m), 160) : null,
                    'hidden' => $hidden,
                    'created_at' => $m->created_at->toIso8601String(),
                ];
            })->all()),
        ];
    }

    /**
     * Терміновий збір сім’ї, на який людина ще не відповіла. Приходить і під час автоматичної тиші в грі:
     * він саме для тих, хто грає. У режимі стримера, у тихі години й при ручному «Не турбувати» — ні.
     *
     * @return array<string, mixed>|null
     */
    private function rally(User $user, bool $streaming): ?array
    {
        if ($streaming || $user->silenced() || $user->inQuietHours() || ! app(ModuleManager::class)->enabled('families') || ! FamilyRallies::on()) {
            return null;
        }

        return collect(app(FamilyRallies::class)->nowFor($user))->first(fn (array $r) => $r['my'] === null);
    }

    /**
     * Чому мовчимо: ручне «Не турбувати», автоматичне на час гри чи режим стримера.
     *
     * @return 'dnd'|'focus'|'streamer'|null
     */
    private function quiet(User $user, bool $duringFocus, bool $streaming): ?string
    {
        return match (true) {
            $streaming => 'streamer',
            $user->silenced() => 'dnd',
            ! $duringFocus && $this->focus->active($user) => 'focus',
            default => null,
        };
    }

    /** Чому текст не показуємо на екрані гри (null — показуємо). */
    private function hidden(Message $message): ?string
    {
        return match (true) {
            $message->expires_at !== null => 'disappearing',
            $message->attachments->contains(fn (MessageAttachment $a) => (bool) ($a->meta['view_once'] ?? false)) => 'view_once',
            is_string($message->meta['scam'] ?? null) => 'suspicious',
            default => null,
        };
    }

    /**
     * Неприглушені бесіди людини вибраних видів: id → вид і назва.
     *
     * @param  list<string>  $kinds
     * @return array<int, array{kind: string, title: string|null}>
     */
    private function conversations(User $user, array $kinds): array
    {
        $modules = app(ModuleManager::class);
        $kinds = array_values(array_filter($kinds, fn (string $kind) => match ($kind) {
            'family' => $modules->enabled('families'),
            'clan' => $modules->enabled('clans'),
            default => $kind === 'direct',
        }));
        $ids = $kinds === [] ? [] : ConversationParticipant::query()
            ->where('user_id', $user->id)->whereNull('left_at')->whereNull('request')
            ->tap(fn ($q) => app(FolderMutes::class)->audible($q, $user))
            ->pluck('conversation_id')->all();
        if ($ids === []) {
            return [];
        }
        $clans = in_array('clan', $kinds, true)
            ? Clan::query()->whereIn('conversation_id', $ids)->pluck('name', 'conversation_id')->all()
            : [];

        $out = [];
        foreach (Conversation::query()->whereIn('id', $ids)->whereNull('community_channel_id')->get(['id', 'type', 'title', 'family_id', 'bot_app_id']) as $c) {
            $kind = match (true) {
                $c->family_id !== null => 'family',
                isset($clans[$c->id]) => 'clan',
                $c->type === Conversation::TYPE_DIRECT && $c->bot_app_id === null => 'direct',
                default => null,
            };
            if ($kind !== null && in_array($kind, $kinds, true)) {
                $out[$c->id] = ['kind' => $kind, 'title' => $kind === 'direct' ? null : ($kind === 'clan' ? (string) $clans[$c->id] : $c->title)];
            }
        }

        return $out;
    }
}
