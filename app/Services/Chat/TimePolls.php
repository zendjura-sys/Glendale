<?php

namespace App\Services\Chat;

use App\Models\Clan;
use App\Models\CommunityChannel;
use App\Models\CommunityEvent;
use App\Models\CommunityLog;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\Message;
use App\Models\TimePoll;
use App\Models\TimePollOption;
use App\Models\User;
use App\Services\Clans\ClanService;
use App\Services\Families\FamilyEvents;
use App\Services\Families\FamilyGate;
use App\Services\Groups\GroupAudit;
use App\Services\Messenger;
use App\Services\Voice\CallPlans;
use App\Services\Voice\Calls;
use App\Services\Voice\LiveKit;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * «Коли всім зручно» в груповому чаті: 2–8 варіантів часу, відповіді «можу / якщо треба / ні».
 * Час зберігаємо в UTC — кожен бачить свій. Автор робить із варіанта дзвінок чи подію групи; саму подію веде її розділ.
 */
class TimePolls
{
    public const MIN = 2;

    public const MAX = 8;

    private const DAYS = 90;

    private const LIMIT = 5;

    public function __construct(
        private readonly Messenger $messenger,
        private readonly GroupAudit $groups,
        private readonly Plugins $plugins,
    ) {}

    /** @param  list<string>  $times */
    public function create(Conversation $conversation, User $user, string $title, array $times): Message
    {
        $this->messenger->assertCanSend($conversation, $user);
        $open = TimePoll::query()->where('conversation_id', $conversation->id)->whereNull('closed_at')
            ->whereHas('message', fn ($q) => $q->whereNull('deleted_at'))->whereHas('options', fn ($q) => $q->where('starts_at', '>', now()))->count();
        if ($open >= self::LIMIT) {
            throw ValidationException::withMessages(['times' => 'У чаті вже '.self::LIMIT.' відкритих опитувань про час. Закрийте зайві.']);
        }
        $slots = [];
        foreach ($times as $at) {
            $time = UserTime::parse($at)->startOfMinute();
            if ($time->lessThan(now()->addMinute()) || $time->greaterThan(now()->addDays(self::DAYS))) {
                throw ValidationException::withMessages(['times' => 'Оберіть час від хвилини до '.self::DAYS.' днів наперед.']);
            }
            $slots[$time->getTimestamp()] = $time;
        }
        if (count($slots) < self::MIN) {
            throw ValidationException::withMessages(['times' => 'Додайте щонайменше два різні варіанти.']);
        }
        ksort($slots);

        return $this->messenger->sendTimePoll($conversation, $user, $title, function (Message $message) use ($conversation, $user, $slots): void {
            $poll = TimePoll::query()->create(['message_id' => $message->id, 'conversation_id' => $conversation->id]);
            foreach ($slots as $time) {
                // Свій час автор пропонує сам — отже, може.
                $poll->options()->create(['starts_at' => $time])->answers()->attach($user->id, ['answer' => 'yes']);
            }
        });
    }

    /** Відповідь на один варіант; null — забрати. */
    public function answer(TimePoll $poll, User $user, int $option, ?string $answer): void
    {
        $slot = $this->slot($poll, $option);
        $answer === null ? $slot->answers()->detach($user->id) : $slot->answers()->syncWithoutDetaching([$user->id => ['answer' => $answer]]);
        $this->refresh($poll);
    }

    public function close(TimePoll $poll): void
    {
        $poll->update(['closed_at' => $poll->closed_at ?? now()]);
        $this->refresh($poll);
    }

    /** Варіант стає дзвінком чи подією групи. Другий дотик уже нічого не створить. */
    public function decide(TimePoll $poll, User $user, int $option, string $outcome): void
    {
        $slot = $this->slot($poll, $option);
        abort_unless($this->can($poll, $user)[$outcome], 403, $outcome === TimePoll::EVENT ? 'Події тут створюють керівники групи.' : 'Тут не можна запланувати дзвінок.');
        // Спершу позначка: два дотики не створять двох подій. Не вийшло — опитування знову відкрите.
        $claim = TimePoll::query()->whereKey($poll->id)->whereNull('closed_at');
        abort_if($claim->update(['closed_at' => now(), 'outcome' => $outcome, 'chosen_id' => $slot->id]) === 0, 422, 'Опитування закрито.');
        try {
            $conversation = $poll->conversation()->firstOrFail();
            $title = (string) $poll->message?->body;
            $outcome === TimePoll::CALL
                ? app(CallPlans::class)->create($conversation, $user, $title, $slot->starts_at->toIso8601String(), null)
                : $this->event($conversation, $user, $title, Carbon::instance($slot->starts_at)->utc());
        } catch (Throwable $e) {
            TimePoll::query()->whereKey($poll->id)->update(['closed_at' => null, 'outcome' => null, 'chosen_id' => null]);
            throw $e;
        }
        $this->refresh($poll->refresh());
    }

    /**
     * Що ця людина може зробити з варіанта.
     *
     * @return array{call: bool, event: bool}
     */
    public function can(TimePoll $poll, ?User $user): array
    {
        $conversation = $poll->conversation;
        if ($user === null || $conversation === null) {
            return ['call' => false, 'event' => false];
        }
        $group = $this->groups->forConversation($conversation);
        $kind = match (true) {
            $group instanceof Family => 'families',
            $group instanceof Clan => 'clans',
            default => 'communities',
        };
        $event = $group !== null && in_array($kind, app(NetworkModes::class)->modulesFor($user), true);
        if ($group instanceof Family) {
            $gate = app(FamilyGate::class);
            $event = $event && ! $group->isSuspended() && $gate->can($gate->member($group, $user), $group, 'events.manage');
        } elseif ($group instanceof Clan) {
            $clans = app(ClanService::class);
            $event = $event && $group->hasFeature('events') && $clans->can($clans->member($group, $user), $group, 'events.manage');
        } elseif ($group !== null) {
            $event = $event && $this->plugins->on('community_calendar') && (bool) $group->membershipFor($user)?->isManager();
        }

        return [
            // У каналах спільнот дзвінків із картки немає — там голосові канали.
            'call' => $this->plugins->on('call_plans') && app(LiveKit::class)->configured() && app(Calls::class)->canCall($conversation, $user)
                && ! CommunityChannel::query()->where('conversation_id', $conversation->id)->exists(),
            'event' => $event,
        ];
    }

    private function event(Conversation $conversation, User $user, string $title, Carbon $at): void
    {
        $group = $this->groups->forConversation($conversation);
        if ($group instanceof Family) {
            $member = app(FamilyGate::class)->member($group, $user) ?? abort(403);
            app(FamilyEvents::class)->create($group, $member, ['title' => $title, 'type' => 'meeting', 'starts_at' => $at->toDateTimeString()]);
        } elseif ($group instanceof Clan) {
            $clans = app(ClanService::class);
            $clans->createEvent($group, $clans->member($group, $user) ?? abort(403), $title, null, $at);
        } elseif ($group !== null) {
            CommunityEvent::query()->create(['community_id' => $group->id, 'user_id' => $user->id, 'title' => $title, 'kind' => 'online', 'starts_at' => $at]);
            CommunityLog::record($group, $user, 'event.create', null, $title);
        }
    }

    private function slot(TimePoll $poll, int $option): TimePollOption
    {
        abort_if($poll->closed_at !== null, 422, 'Опитування закрито.');
        $slot = $poll->options()->whereKey($option)->firstOrFail();
        abort_if($slot->starts_at->isPast(), 422, 'Цей час уже минув.');

        return $slot;
    }

    private function refresh(TimePoll $poll): void
    {
        $message = $poll->message()->first();
        if ($message !== null && ! $message->trashed()) {
            $this->messenger->updated($message);
        }
    }
}
