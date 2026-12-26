<?php

namespace App\Services\Chat;

use App\Models\ClanMember;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\FamilyMember;
use App\Models\Message;
use App\Models\User;
use App\Services\FriendshipService;
use Illuminate\Validation\ValidationException;

/**
 * Запити на листування: хто обрав «Через запит», бачить перші повідомлення незнайомих окремо — без сповіщень,
 * з розмитими фото й неактивними посиланнями. Стан лежить у рядку того, КОМУ пишуть; відправник про нього не знає.
 */
class MessageRequests
{
    public const PENDING = 'pending';

    public const HIDDEN = 'hidden';

    /** Скільки повідомлень можна надіслати, поки людина не відповіла. */
    public const LIMIT = 3;

    public function __construct(private readonly FriendshipService $friendships) {}

    /** Чи піде повідомлення від $from у «Запити» $to (або вже там чекає). */
    public function applies(User $from, User $to, ?Conversation $conversation = null): bool
    {
        $conversation ??= Conversation::query()->where('direct_key', Conversation::directKey($from->id, $to->id))->first();
        if ($conversation !== null && $this->started($conversation)) {
            return $this->rowOf($conversation, $to)?->request !== null;
        }

        return $to->message_privacy === User::MESSAGES_REQUEST && ! $this->known($from, $to);
    }

    /** Ліміт до відповіді вичерпано. */
    public function exhausted(User $from, User $to): bool
    {
        $conversation = Conversation::query()->where('direct_key', Conversation::directKey($from->id, $to->id))->first();

        return $conversation !== null && $this->rowOf($conversation, $to)?->request !== null && $this->sent($conversation, $from) >= self::LIMIT;
    }

    /** Перед кожним повідомленням особистої бесіди: відповідь приймає запит, перше від незнайомого — створює. */
    public function beforeSend(Conversation $conversation, User $sender): void
    {
        if ($conversation->isGroup() || $conversation->bot_app_id !== null) {
            return;
        }
        $rows = $conversation->participants()->with('user')->get();
        $mine = $rows->firstWhere('user_id', $sender->id);
        $other = $rows->firstWhere('user_id', '!=', $sender->id);
        if ($mine?->request !== null) {
            $mine->forceFill(['request' => null])->save();
        }
        if ($other === null || $other->user === null) {
            return;
        }
        if ($other->request === null) {
            if ($this->applies($sender, $other->user, $conversation)) {
                $other->forceFill(['request' => self::PENDING])->save();
            }

            return;
        }
        // Стали друзями чи людьми однієї сім’ї — далі звичайна бесіда.
        if ($this->known($sender, $other->user)) {
            $other->forceFill(['request' => null])->save();

            return;
        }
        if ($this->sent($conversation, $sender) >= self::LIMIT) {
            throw ValidationException::withMessages(['body' => 'До першої відповіді можна надіслати лише '.self::LIMIT.' повідомлення. Зачекайте, поки людина відпише.']);
        }
    }

    /** Скільки повідомлень ще можна надіслати до відповіді; null — без обмежень. */
    public function room(Conversation $conversation, User $sender): ?int
    {
        if ($conversation->isGroup() || $conversation->bot_app_id !== null) {
            return null;
        }
        $other = $conversation->participants()->with('user')->where('user_id', '!=', $sender->id)->first();
        if ($other?->user === null || $this->known($sender, $other->user)) {
            return null;
        }
        if ($other->request === null && ! $this->applies($sender, $other->user, $conversation)) {
            return null;
        }

        return max(0, self::LIMIT - $this->sent($conversation, $sender));
    }

    public function accept(Conversation $conversation, User $user): void
    {
        $conversation->participants()->where('user_id', $user->id)->update(['request' => null]);
    }

    /** Прибрати зі списку: повідомлення лишаються в базі, а відправник нічого не дізнається. */
    public function hide(Conversation $conversation, User $user): void
    {
        $conversation->participants()->where('user_id', $user->id)->where('request', self::PENDING)->update(['request' => self::HIDDEN]);
    }

    /** Стали друзями — бесіда повертається до звичайних. */
    public function becameFriends(User $a, User $b): void
    {
        $id = Conversation::query()->where('direct_key', Conversation::directKey($a->id, $b->id))->value('id');
        if ($id !== null) {
            ConversationParticipant::query()->where('conversation_id', $id)->whereNotNull('request')->update(['request' => null]);
        }
    }

    /** Знайомі пишуть без запиту: друзі, спільна сім’я чи клан, команда сайту. */
    private function known(User $from, User $to): bool
    {
        return $from->isStaff()
            || $this->friendships->status($from, $to) === FriendshipService::FRIENDS
            || FamilyMember::query()->where('user_id', $from->id)->where('status', FamilyMember::STATUS_ACTIVE)
                ->whereIn('family_id', FamilyMember::query()->where('user_id', $to->id)->where('status', FamilyMember::STATUS_ACTIVE)->select('family_id'))->exists()
            || ClanMember::query()->where('user_id', $from->id)->where('status', ClanMember::STATUS_ACTIVE)
                ->whereIn('clan_id', ClanMember::query()->where('user_id', $to->id)->where('status', ClanMember::STATUS_ACTIVE)->select('clan_id'))->exists();
    }

    private function started(Conversation $conversation): bool
    {
        return Message::withTrashed()->where('conversation_id', $conversation->id)->exists();
    }

    /** Разом із видаленими: стерти своє й написати знову — не обхід ліміту. */
    private function sent(Conversation $conversation, User $user): int
    {
        return Message::withTrashed()->where('conversation_id', $conversation->id)->where('user_id', $user->id)->count();
    }

    private function rowOf(Conversation $conversation, User $user): ?ConversationParticipant
    {
        return $conversation->participants()->where('user_id', $user->id)->first();
    }
}
