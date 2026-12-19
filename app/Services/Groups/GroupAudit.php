<?php

namespace App\Services\Groups;

use App\Models\Clan;
use App\Models\ClanLog;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityLog;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\User;
use App\Services\Families\FamilyAudit;
use Illuminate\Support\Str;

/**
 * Єдиний вхід у журнал групи (сім’я, клан, спільнота) для дій, спільних для всіх груп:
 * видалення чужих повідомлень у чаті групи, додавання й прибирання ботів.
 */
class GroupAudit
{
    /** Дії журналу і їхні ключі в журналі сім’ї. */
    public const FAMILY_ACTIONS = [
        'message.delete' => 'MESSAGE_DELETE',
        'bot.install' => 'BOT_INSTALL',
        'bot.remove' => 'BOT_REMOVE',
    ];

    /** Підписи дій для журналу клану (там лише вільний текст). */
    public const LABELS = [
        'message.delete' => 'Видалив повідомлення',
        'bot.install' => 'Додав бота',
        'bot.remove' => 'Прибрав бота',
    ];

    /** Група, якій належить чат (загальний чат сім’ї чи клану, канал спільноти). */
    public function forConversation(Conversation $conversation): Family|Clan|Community|null
    {
        if (! $conversation->isGroup()) {
            return null;
        }
        $channel = CommunityChannel::query()->where('conversation_id', $conversation->id)->first();
        if ($channel !== null) {
            return Community::query()->find($channel->community_id);
        }

        return Family::query()->where('conversation_id', $conversation->id)->first()
            ?? Clan::query()->where('conversation_id', $conversation->id)->first();
    }

    /** @param  string  $note  деталі без назви дії: «текст повідомлення», «Назва бота» */
    public function record(Family|Clan|Community $group, ?User $actor, string $action, string $note, ?User $target = null): void
    {
        $note = Str::limit($note, 280, '');
        $text = trim((self::LABELS[$action] ?? $action).($target !== null ? ' · '.$target->name : '').' '.$note);
        match (true) {
            $group instanceof Community => CommunityLog::record($group, $actor, $action, $target, $note),
            $group instanceof Clan => ClanLog::query()->create(['clan_id' => $group->id, 'actor_id' => $actor?->id, 'action' => $action, 'text' => Str::limit($text, 300, ''), 'created_at' => now()]),
            default => app(FamilyAudit::class)->log(
                $group,
                self::FAMILY_ACTIONS[$action] ?? strtoupper(str_replace('.', '_', $action)),
                $this->familyMember($group, $actor),
                $this->familyMember($group, $target),
                ['text' => $note],
                $actor,
            ),
        };
    }

    private function familyMember(Family $family, ?User $user): ?FamilyMember
    {
        return $user === null ? null : FamilyMember::query()->where('family_id', $family->id)->where('user_id', $user->id)->first();
    }
}
