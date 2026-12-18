<?php

namespace App\Services\Bots;

use App\Models\BotInstall;
use App\Models\ClanLog;
use App\Models\Community;
use App\Models\CommunityLog;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Family;
use App\Models\Message;
use App\Models\User;
use App\Services\Families\FamilyAudit;
use App\Services\Messenger;
use Carbon\CarbonInterface;
use Illuminate\Support\Str;

/**
 * Модерація ботами як у Discord: тайм-аут учасника (MODERATE_MEMBERS) і масове видалення повідомлень
 * (MANAGE_MESSAGES). Власника, адміністраторів групи й команду GameCon бот не чіпає. Кожна дія — службовий
 * рядок у чаті з іменем бота й запис у журнал групи (з причиною з X-Audit-Log-Reason).
 */
class BotModeration
{
    /** Тайм-аут — не довше 28 днів (як у Discord). */
    public const MAX_TIMEOUT_DAYS = 28;

    /** Масово — від 2 до 100 повідомлень не старших за 14 днів. */
    public const BULK_MAX = 100;

    public const BULK_DAYS = 14;

    public function __construct(
        private readonly BotHub $hub,
        private readonly Messenger $messenger,
    ) {}

    /** Учасник групи, якого бот може модерувати (у ЛС модерації немає). */
    public function member(BotInstall $install, User $target): ?ConversationParticipant
    {
        return ConversationParticipant::query()
            ->whereIn('conversation_id', $this->hub->channels($install)->pluck('id'))
            ->where('user_id', $target->id)->whereNull('left_at')
            ->orderByDesc('timeout_until')->first();
    }

    /**
     * Заборонити писати в усіх каналах групи до $until (null — зняти тайм-аут).
     */
    public function timeout(BotInstall $install, User $target, ?CarbonInterface $until, ?string $reason = null, ?Conversation $where = null): void
    {
        abort_if($install->target_type === 'user', 403, 'Missing Permissions');
        abort_unless($install->can(BotPermissions::MODERATE_MEMBERS), 403, 'Missing Permissions');
        abort_if($this->protected($install, $target), 403, 'Missing Permissions');
        abort_if($until !== null && ($until->isPast() || $until->gt(now()->addDays(self::MAX_TIMEOUT_DAYS))), 400, 'Invalid Form Body: communication_disabled_until');
        $channels = $this->hub->channels($install);
        $rows = ConversationParticipant::query()->whereIn('conversation_id', $channels->pluck('id'))
            ->where('user_id', $target->id)->whereNull('left_at')->get();
        abort_if($rows->isEmpty(), 404, 'Unknown Member');
        $was = $rows->contains(fn (ConversationParticipant $row) => $row->timedOut());
        ConversationParticipant::query()->whereKey($rows->modelKeys())->update(['timeout_until' => $until]);
        if ($until === null && ! $was) {
            return;
        }
        $reason = $this->reason($reason);
        $text = $until !== null
            ? "заборонив {$target->name} писати до ".$until->copy()->timezone('Europe/Kyiv')->format('d.m H:i')
            : "зняв тайм-аут з {$target->name}";
        $notice = $where ?? $channels->firstWhere('id', $rows->first()->conversation_id);
        if ($notice !== null) {
            $this->messenger->noticeByBot($notice, $install->app, $text.($reason !== null ? " · {$reason}" : ''));
        }
        $this->log($install, $until !== null ? 'timeout' : 'timeout_lift', $target, $text, $reason);
    }

    /**
     * Видалити до 100 повідомлень каналу разом (службові й старші за 14 днів — ні).
     *
     * @param  list<int>  $ids
     */
    public function bulkDelete(BotInstall $install, Conversation $conversation, array $ids, ?string $reason = null): int
    {
        abort_unless($install->can(BotPermissions::MANAGE_MESSAGES), 403, 'Missing Permissions');
        $ids = array_values(array_unique(array_map('intval', $ids)));
        abort_if(count($ids) < 2 || count($ids) > self::BULK_MAX, 400, 'Invalid Form Body: messages');
        $messages = Message::query()->where('conversation_id', $conversation->id)->whereKey($ids)->get();
        abort_if($messages->contains(fn (Message $m) => $m->created_at !== null && $m->created_at->lt(now()->subDays(self::BULK_DAYS))), 400, 'You can only bulk delete messages that are under 14 days old.');
        $deleted = 0;
        foreach ($messages as $message) {
            if ($message->type === Message::TYPE_SYSTEM) {
                continue;
            }
            $this->messenger->deleteByBot($message->setRelation('conversation', $conversation));
            $deleted++;
        }
        if ($deleted > 0) {
            $this->log($install, 'bulk_delete', null, "видалив {$deleted} повідомлень", $this->reason($reason));
        }

        return $deleted;
    }

    /** Власника, адміністраторів групи чи бесіди й команду GameCon бот не модерує. */
    public function protected(BotInstall $install, User $target): bool
    {
        if ($target->isStaff()) {
            return true;
        }
        $group = $this->hub->target($install->target_type, $install->target_id);
        if ($group === null || $group instanceof User || $this->hub->canManage($target, $group)) {
            return true;
        }

        return ConversationParticipant::query()->whereIn('conversation_id', $this->hub->channels($install)->pluck('id'))
            ->where('user_id', $target->id)->whereIn('role', [ConversationParticipant::ROLE_OWNER, ConversationParticipant::ROLE_ADMIN])->exists();
    }

    /** Запис у журнал групи: хто (бот), що, з ким і чому. */
    public function log(BotInstall $install, string $action, ?User $target, string $text, ?string $reason = null): void
    {
        $name = $install->app->botName();
        $note = trim("{$name}: {$text}".($reason !== null ? " · {$reason}" : ''));
        $group = $this->hub->target($install->target_type, $install->target_id);
        match (true) {
            $group instanceof Family => app(FamilyAudit::class)->log($group, 'BOT_MODERATION', null, null, array_filter([
                'bot' => $name, 'app_id' => $install->developer_app_id, 'action' => $action, 'user_id' => $target?->id, 'text' => $text, 'reason' => $reason,
            ], fn ($v) => $v !== null)),
            $install->target_type === 'clan' => ClanLog::query()->create(['clan_id' => $install->target_id, 'actor_id' => null, 'action' => 'bot.moderation', 'text' => Str::limit($note, 300, ''), 'created_at' => now()]),
            $group instanceof Community => CommunityLog::record($group, null, 'bot.moderation', $target, $note),
            default => null,
        };
    }

    /** Причина з X-Audit-Log-Reason (URL-кодована, до 512 символів). */
    public function reason(?string $raw): ?string
    {
        $text = trim(strip_tags(rawurldecode((string) $raw)));

        return $text === '' ? null : Str::limit($text, 512, '');
    }
}
