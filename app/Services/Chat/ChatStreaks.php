<?php

namespace App\Services\Chat;

use App\Models\ChatStreak;
use App\Models\Conversation;
use App\Models\User;
use App\Notifications\ChatStreakNotice;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;

/**
 * Серія спілкування з другом: день зараховується, коли в особистому чаті написали обоє.
 * Пропущений день обнуляє серію; ввечері — нагадування, якщо серія від 3 днів ось-ось згорить.
 */
class ChatStreaks
{
    public const TZ = 'Europe/Kyiv';

    public function __construct(private readonly Plugins $plugins) {}

    public function touch(Conversation $conversation, User $sender): void
    {
        if ($conversation->type !== Conversation::TYPE_DIRECT || ! $this->plugins->onForSite('chat_streaks')) {
            return;
        }
        $today = $this->today();
        $streak = ChatStreak::query()->firstOrCreate(['conversation_id' => $conversation->id], ['count' => 0, 'best' => 0]);
        $users = $streak->day?->toDateString() === $today ? ($streak->day_users ?? []) : [];
        if (in_array($sender->id, $users, true)) {
            return;
        }
        $users[] = $sender->id;
        $attrs = ['day' => $today, 'day_users' => $users];
        if (count($users) >= 2 && $streak->last_day?->toDateString() !== $today) {
            $continues = $streak->last_day?->toDateString() === $this->yesterday();
            $count = $continues ? $streak->count + 1 : 1;
            $attrs += ['count' => $count, 'best' => max($streak->best, $count), 'last_day' => $today];
        }
        $streak->update($attrs);
    }

    /**
     * Поточна серія для чату (згоріла — нуль).
     *
     * @return array{count: int, best: int, today: bool, at_risk: bool}|null
     */
    public function of(int $conversationId): ?array
    {
        $streak = ChatStreak::query()->where('conversation_id', $conversationId)->first();

        return $streak === null ? null : $this->card($streak);
    }

    /**
     * Серії для списку чатів одним запитом.
     *
     * @param  list<int>  $conversationIds
     * @return array<int, array{count: int, best: int, today: bool, at_risk: bool}>
     */
    public function many(array $conversationIds): array
    {
        if ($conversationIds === [] || ! $this->plugins->on('chat_streaks')) {
            return [];
        }
        $out = [];
        foreach (ChatStreak::query()->whereIn('conversation_id', $conversationIds)->where('count', '>', 0)->get() as $streak) {
            $card = $this->card($streak);
            if ($card['count'] > 0) {
                $out[$streak->conversation_id] = $card;
            }
        }

        return $out;
    }

    /** @return array{count: int, best: int, today: bool, at_risk: bool} */
    private function card(ChatStreak $streak): array
    {
        $last = $streak->last_day?->toDateString();
        $done = $last === $this->today();
        $alive = $done || $last === $this->yesterday();

        return ['count' => $alive ? $streak->count : 0, 'best' => $streak->best, 'today' => $done, 'at_risk' => $alive && ! $done && $streak->count >= 3];
    }

    /** Вечірнє нагадування: серія від 3 днів, сьогодні ще не зарахована. Раз на день. */
    public function remind(): int
    {
        if (! $this->plugins->onForSite('chat_streaks')) {
            return 0;
        }
        $today = $this->today();
        $sent = 0;
        ChatStreak::query()->with('conversation.participants.user')->where('count', '>=', 3)
            ->whereDate('last_day', $this->yesterday())
            ->where(fn ($q) => $q->whereNull('reminded_on')->orWhereDate('reminded_on', '<', $today))
            ->chunkById(200, function ($streaks) use ($today, &$sent) {
                foreach ($streaks as $streak) {
                    $people = $streak->conversation->participants->map->user->filter()->values();
                    if ($people->count() !== 2) {
                        continue;
                    }
                    foreach ($people as $i => $user) {
                        if (! in_array($user->id, $streak->day_users ?? [], true) || $streak->day?->toDateString() !== $today) {
                            $user->notify(new ChatStreakNotice($people[1 - $i], $streak->count, $streak->conversation_id));
                            $sent++;
                        }
                    }
                    $streak->update(['reminded_on' => $today]);
                }
            });

        return $sent;
    }

    private function today(): string
    {
        return Carbon::now(self::TZ)->toDateString();
    }

    private function yesterday(): string
    {
        return Carbon::now(self::TZ)->subDay()->toDateString();
    }
}
