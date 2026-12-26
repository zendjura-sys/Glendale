<?php

namespace App\Services\Voice;

use App\Models\CallPlan;
use App\Models\Clan;
use App\Models\ClanEvent;
use App\Models\CommunityEvent;
use App\Models\Conversation;
use App\Models\Family;
use App\Models\FamilyEvent;
use App\Models\Message;
use App\Models\User;
use App\Notifications\CallPlanNotice;
use App\Services\EventCalendar;
use App\Services\Groups\GroupAudit;
use App\Services\Messenger;
use App\Support\Plugins\Plugins;
use App\Support\UserTime;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

/**
 * «Запланувати дзвінок» у чаті: картка з темою й часом, відповіді «Буду / Не зможу»,
 * нагадування за 10 хвилин і кнопка входу. Сам дзвінок нікому не дзвонить: кожен заходить з картки.
 */
class CallPlans
{
    private const LIMIT = 10;

    private const DAYS = 90;

    public function __construct(
        private readonly Messenger $messenger,
        private readonly Calls $calls,
        private readonly GroupAudit $groups,
    ) {}

    /**
     * Найближчі події сім’ї, клану чи спільноти цього чату: дзвінок можна прив’язати до наявної, а не вести дві.
     *
     * @return list<array{key: string, title: string, starts_at: string}>
     */
    public function events(Conversation $conversation, User $user): array
    {
        $group = $this->groups->forConversation($conversation);
        if ($group === null) {
            return [];
        }
        [$kind, $url] = match (true) {
            $group instanceof Family => ['family', '/f/'.$group->slug.'/events'],
            $group instanceof Clan => ['clan', '/clans/'.$group->slug],
            default => ['community', '/c/'.$group->slug],
        };
        $taken = CallPlan::query()->where('conversation_id', $conversation->id)->where('event_kind', $kind)->whereNull('cancelled_at')
            ->whereHas('message', fn ($q) => $q->whereNull('deleted_at'))->pluck('event_id')->all();
        $events = [];
        foreach (app(EventCalendar::class)->upcoming($user, $kind) as $event) {
            [$source, $id] = explode(':', (string) $event['key']) + [1 => '0'];
            // У календарі клану є ще рейди, зміни й скріми — у них свої сторінки й відповіді.
            if ($source !== $kind || $event['where']['url'] !== $url || in_array((int) $id, $taken, true) || Carbon::parse($event['starts_at'])->isPast()) {
                continue;
            }
            $events[] = ['key' => $kind.':'.$id, 'title' => (string) $event['title'], 'starts_at' => (string) $event['starts_at']];
        }

        return array_slice($events, 0, 5);
    }

    public function create(Conversation $conversation, User $user, ?string $title, ?string $at, ?string $event): Message
    {
        abort_unless($this->calls->canCall($conversation, $user), 403, 'Ви не можете зателефонувати цьому користувачу.');
        $this->messenger->assertCanSend($conversation, $user);
        $active = CallPlan::query()->where('conversation_id', $conversation->id)->whereNull('cancelled_at')->where('starts_at', '>', now())
            ->whereHas('message', fn ($q) => $q->whereNull('deleted_at'))->count();
        if ($active >= self::LIMIT) {
            throw ValidationException::withMessages(['at' => 'У чаті вже '.self::LIMIT.' запланованих дзвінків. Скасуйте зайві.']);
        }

        $link = null;
        if ($event !== null) {
            $link = collect($this->events($conversation, $user))->firstWhere('key', $event);
            if ($link === null) {
                throw ValidationException::withMessages(['event' => 'Цієї події вже немає або для неї дзвінок заплановано.']);
            }
        }
        $time = $link !== null ? Carbon::parse($link['starts_at'])->utc() : $this->time((string) $at);
        [$kind, $id] = $link !== null ? explode(':', $link['key']) : [null, null];

        return $this->messenger->sendCallPlan($conversation, $user, $link['title'] ?? (string) $title, function (Message $message) use ($conversation, $user, $time, $kind, $id): void {
            $plan = CallPlan::query()->create([
                'message_id' => $message->id,
                'conversation_id' => $conversation->id,
                'starts_at' => $time,
                'event_kind' => $kind,
                'event_id' => $id === null ? null : (int) $id,
                'reminded_at' => $this->reminded($time),
            ]);
            $plan->answers()->attach($user->id, ['going' => true]);
        });
    }

    /** Нова тема чи час. Час змінився — відповіді збираємо заново, тих, хто збирався, попереджаємо. */
    public function update(CallPlan $plan, User $user, string $title, string $at): void
    {
        $this->ensureActive($plan);
        abort_if($plan->event_kind !== null, 422, 'Час і назву бере з події — змініть їх у самій події.');
        $time = $this->time($at);
        $moved = ! $time->equalTo($plan->starts_at);
        $plan->message?->forceFill(['body' => $title])->save();
        if ($moved) {
            $this->move($plan, $time, $user);
        }
        $this->refresh($plan);
    }

    public function cancel(CallPlan $plan, ?User $by): void
    {
        if ($plan->cancelled_at !== null) {
            return;
        }
        $this->ensureActive($plan);
        $going = $this->going($plan, $by);
        $plan->update(['cancelled_at' => now()]);
        Notification::send($going, new CallPlanNotice("Дзвінок «{$this->title($plan)}» скасовано.", $this->url($plan)));
        $this->refresh($plan);
    }

    /** «Буду» (true), «Не зможу» (false) або забрати відповідь (null). */
    public function answer(CallPlan $plan, User $user, ?bool $going): void
    {
        $this->ensureActive($plan);
        $going === null ? $plan->answers()->detach($user->id) : $plan->answers()->syncWithoutDetaching([$user->id => ['going' => $going]]);
        $this->refresh($plan);
    }

    /** Картка, з якої зараз можна зайти в дзвінок цієї бесіди. */
    public function open(Conversation $conversation, int $messageId): bool
    {
        $plan = CallPlan::query()->where('conversation_id', $conversation->id)->where('message_id', $messageId)->with('message')->first();

        return $plan !== null && $plan->isOpen() && $plan->message?->trashed() === false && app(Plugins::class)->on('call_plans');
    }

    /** Щохвилини: зміни в подіях і нагадування за 10 хвилин. */
    public function tick(): int
    {
        if (! app(Plugins::class)->on('call_plans')) {
            return 0;
        }
        $live = fn () => CallPlan::query()->whereNull('cancelled_at')->where('starts_at', '>', now())
            ->whereHas('message', fn ($q) => $q->whereNull('deleted_at'))->with(['message', 'conversation']);
        $live()->whereNotNull('event_kind')->each(fn (CallPlan $plan) => $this->follow($plan));

        $sent = 0;
        foreach ($live()->whereNull('reminded_at')->where('starts_at', '<=', now()->addMinutes(CallPlan::LEAD_MINUTES))->limit(300)->get() as $plan) {
            // Спершу позначка: два процеси не нагадають двічі.
            if (CallPlan::query()->whereKey($plan->id)->whereNull('reminded_at')->update(['reminded_at' => now()]) === 0) {
                continue;
            }
            $users = $this->expected($plan);
            $minutes = max(1, (int) ceil(now()->diffInSeconds($plan->starts_at) / 60));
            Notification::send($users, new CallPlanNotice("Через {$minutes} хв дзвінок «{$this->title($plan)}». Зайти можна вже зараз.", $this->url($plan)));
            $sent += $users->count();
        }

        return $sent;
    }

    /** Подію перенесли, перейменували чи скасували — картка йде за нею. */
    private function follow(CallPlan $plan): void
    {
        $event = match ($plan->event_kind) {
            'family' => FamilyEvent::query()->where('status', FamilyEvent::STATUS_PLANNED)->find($plan->event_id),
            'clan' => ClanEvent::query()->find($plan->event_id),
            'community' => CommunityEvent::query()->find($plan->event_id),
            default => null,
        };
        if ($event === null) {
            $this->cancel($plan, null);

            return;
        }
        $moved = ! $event->starts_at->equalTo($plan->starts_at);
        $renamed = $plan->message !== null && $plan->message->body !== $event->title;
        if ($renamed) {
            $plan->message->forceFill(['body' => $event->title])->save();
        }
        if ($moved) {
            $this->move($plan, $event->starts_at, null);
        }
        if ($moved || $renamed) {
            $this->refresh($plan);
        }
    }

    private function move(CallPlan $plan, CarbonInterface $time, ?User $by): void
    {
        $going = $this->going($plan, $by);
        $plan->update(['starts_at' => $time, 'reminded_at' => $this->reminded($time)]);
        $by === null ? $plan->answers()->detach() : $plan->answers()->sync([$by->id => ['going' => true]]);
        $title = $this->title($plan);
        UserTime::notify($going, fn (string $zone) => new CallPlanNotice(
            "Дзвінок «{$title}» перенесено на ".$plan->starts_at->copy()->setTimezone($zone)->format('d.m H:i').'. Підтвердьте, що будете.',
            $this->url($plan),
        ));
    }

    /**
     * Ті, хто сказав «Буду» й досі в чаті.
     *
     * @return Collection<int, User>
     */
    private function going(CallPlan $plan, ?User $except = null): Collection
    {
        $members = $plan->conversation?->activeParticipants()->pluck('user_id')->all() ?? [];

        return $plan->answers()->wherePivot('going', true)->whereIn('users.id', $members ?: [0])->get()
            ->reject(fn (User $user) => $user->id === $except?->id)->values();
    }

    /**
     * Кому нагадати: хто буде, а в особистому чаті — ще й той, хто не відповів.
     *
     * @return Collection<int, User>
     */
    private function expected(CallPlan $plan): Collection
    {
        $conversation = $plan->conversation;
        if ($conversation === null || $conversation->isGroup()) {
            return $this->going($plan);
        }
        $declined = $plan->answers()->wherePivot('going', false)->pluck('users.id')->all();

        return User::query()->whereIn('id', $conversation->activeParticipants()->whereNull('request')->pluck('user_id'))->whereNotIn('id', $declined)->get();
    }

    private function ensureActive(CallPlan $plan): void
    {
        abort_if($plan->cancelled_at !== null, 422, 'Дзвінок уже скасовано.');
        abort_if($plan->endsAt()->isPast(), 422, 'Цей дзвінок уже минув.');
    }

    private function time(string $at): Carbon
    {
        $time = UserTime::parse($at)->startOfMinute();
        if ($time->lessThan(now()->addMinute()) || $time->greaterThan(now()->addDays(self::DAYS))) {
            throw ValidationException::withMessages(['at' => 'Виберіть час від хвилини до '.self::DAYS.' днів наперед.']);
        }

        return $time;
    }

    /** До дзвінка менше ніж 10 хвилин — картка щойно прийшла, окремо не нагадуємо. */
    private function reminded(CarbonInterface $time): ?CarbonInterface
    {
        return $time->lessThanOrEqualTo(now()->addMinutes(CallPlan::LEAD_MINUTES)) ? now() : null;
    }

    private function title(CallPlan $plan): string
    {
        return (string) $plan->message?->body;
    }

    private function url(CallPlan $plan): string
    {
        return "/messages/{$plan->conversation_id}?m={$plan->message_id}";
    }

    private function refresh(CallPlan $plan): void
    {
        if ($plan->message !== null && ! $plan->message->trashed()) {
            $this->messenger->updated($plan->message->refresh());
        }
    }
}
