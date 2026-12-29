<?php

namespace App\Services\Communities;

use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\User;
use App\Notifications\AccountNotice;
use App\Services\Billing\AuthorSubscriptions;
use App\Services\Billing\InsufficientFunds;
use App\Services\Billing\Wallet;
use App\Support\Plugins\Plugins;
use App\Support\TeenMode;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Платні квитки на офлайн-зустрічі — за GC з балансу, лише на сайті.
 *
 * GC покупця списуються одразу, але організатор отримує їх через добу після зустрічі (мінус частка
 * платформи). До того гроші не належать нікому з них, тож повернення завжди забезпечене: гість повертає
 * квиток не пізніше ніж за добу до початку, а скасована подія повертає все всім.
 */
class EventTickets
{
    public const MIN_PRICE = 1000;

    public const MAX_PRICE = 500000;

    /** За скільки годин до початку ще можна повернути квиток. */
    public const REFUND_HOURS = 24;

    public function __construct(private readonly Wallet $wallet, private readonly Meetups $meetups, private readonly AuthorSubscriptions $authors) {}

    /**
     * @return array{ticket: string, new: bool}
     *
     * @throws InsufficientFunds
     */
    public function buy(CommunityEvent $event, User $user, int $agreedPrice): array
    {
        app(Plugins::class)->ensure('community_tickets');
        TeenMode::denyPayments($user);
        abort_if($event->user_id === $user->id, 422, 'Організатору квиток не потрібен.');

        return DB::transaction(function () use ($event, $user, $agreedPrice) {
            // Рядок події блокуємо: останнє місце не продасться двічі.
            $event = CommunityEvent::query()->whereKey($event->id)->lockForUpdate()->firstOrFail();
            abort_unless($event->ticket_price > 0 && $agreedPrice === $event->ticket_price, 422, 'Ціна змінилася — оновіть сторінку.');
            abort_if($event->starts_at->isPast() || $event->tickets_settled_at !== null, 422, 'Продаж квитків завершено.');
            $result = $this->meetups->register($event, $user, paid: $event->ticket_price);
            if ($result['new']) {
                $this->wallet->debit($user, $event->ticket_price, 'event_ticket', 'Квиток: '.$event->title, 'event_ticket', 'event:'.$event->id);
            }

            return $result;
        });
    }

    /** Повернути свій квиток: не пізніше ніж за добу до початку. */
    public function giveBack(CommunityEvent $event, User $user): void
    {
        abort_if($event->starts_at->lt(now()->addHours(self::REFUND_HOURS)), 422, 'Квиток можна повернути не пізніше ніж за добу до початку.');
        $this->refund($event, $user->id, 'Повернення квитка: '.$event->title);
        $this->meetups->cancel($event, $user);
    }

    /** Подію скасовано (чи видалено спільноту) — GC повертаються всім, хто купив. */
    public function refundAll(CommunityEvent $event): int
    {
        if ($event->tickets_settled_at !== null) {
            return 0;
        }
        $count = 0;
        // Не на сторінку оплати: сповіщення відкриває й застосунок (правила Google Play).
        $slug = Community::withTrashed()->whereKey($event->community_id)->value('slug');
        foreach (DB::table('community_event_rsvps')->where('event_id', $event->id)->where('paid', '>', 0)->pluck('user_id') as $id) {
            if ($this->refund($event, (int) $id, 'Подію скасовано: '.$event->title)) {
                $count++;
                User::query()->whereKey((int) $id)->first()?->notify(new AccountNotice('event_ticket', null, 'Подію «'.$event->title.'» скасовано — GC за квиток повернено', '', '/c/'.$slug));
            }
        }
        $event->forceFill(['tickets_settled_at' => now()])->save();
        Log::info('community: event tickets refunded', ['event' => $event->id, 'count' => $count]);

        return $count;
    }

    public function refundCommunity(Community $community): void
    {
        CommunityEvent::query()->where('community_id', $community->id)->where('ticket_price', '>', 0)->whereNull('tickets_settled_at')
            ->where('starts_at', '>', now())->get()->each(fn (CommunityEvent $event) => $this->refundAll($event));
    }

    /** Щогодини: зустріч минула понад добу тому — нарахувати організатору. */
    public function settleDue(): int
    {
        $done = 0;
        CommunityEvent::query()->with(['user', 'community' => fn ($q) => $q->withTrashed()->with('owner')])
            ->where('ticket_price', '>', 0)->whereNull('tickets_settled_at')
            ->where('starts_at', '<', now()->subDay())
            ->get()->each(function (CommunityEvent $event) use (&$done) {
                if (($event->ends_at ?? $event->starts_at->copy()->addHours(12))->gt(now()->subDay())) {
                    return;
                }
                $organizer = $event->user ?? $event->community->owner;
                // Заблокованому організатору не платимо — рішення лишається за командою сайту.
                if ($organizer === null || $organizer->banned_at !== null) {
                    return;
                }
                $done += (int) DB::transaction(function () use ($event, $organizer) {
                    $locked = CommunityEvent::query()->whereKey($event->id)->whereNull('tickets_settled_at')->lockForUpdate()->first();
                    if ($locked === null) {
                        return false;
                    }
                    $sum = (int) DB::table('community_event_rsvps')->where('event_id', $event->id)->sum('paid');
                    $fee = intdiv($sum * $this->authors->feePercent(), 100);
                    $locked->forceFill(['tickets_settled_at' => now(), 'tickets_fee' => $fee])->save();
                    if ($sum > 0) {
                        $this->wallet->credit($organizer, $sum - $fee, 'event_income', 'Квитки: '.$event->title, 'event_ticket', 'event:'.$event->id);
                        $organizer->notify(new AccountNotice('event_ticket', null, 'Квитки на «'.$event->title.'»: '.Wallet::units($sum - $fee).' на балансі', '', '/c/'.$event->community->slug.'/calendar?month='.$event->starts_at->format('Y-m').'&event='.$event->id));
                    }

                    return $sum > 0;
                });
            });

        return $done;
    }

    private function refund(CommunityEvent $event, int $userId, string $why): bool
    {
        return DB::transaction(function () use ($event, $userId, $why) {
            CommunityEvent::query()->whereKey($event->id)->whereNull('tickets_settled_at')->lockForUpdate()->firstOrFail();
            $row = DB::table('community_event_rsvps')->where('event_id', $event->id)->where('user_id', $userId)->where('paid', '>', 0)->first();
            $user = User::query()->find($userId);
            if ($row === null || $user === null) {
                return false;
            }
            DB::table('community_event_rsvps')->where('event_id', $event->id)->where('user_id', $userId)->update(['paid' => 0]);
            $this->wallet->credit($user, (int) $row->paid, 'event_refund', $why, 'event_ticket', 'event:'.$event->id);

            return true;
        });
    }
}
