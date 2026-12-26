<?php

namespace App\Services\Billing;

use App\Http\Controllers\PlusController;
use App\Models\Clan;
use App\Models\Family;
use App\Models\PlusGrant;
use App\Models\PlusRenewal;
use App\Models\PlusSubscription;
use App\Models\User;
use App\Notifications\BillingNotice;
use App\Services\Developer\DeveloperPro;
use App\Services\Partners\Packs;
use App\Services\Plus\PlusHousehold;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Усі підписки людини в одному місці: до коли діють, чи буде списання й скільки, що сховається після кінця.
 * З цього ж списку йдуть чесні нагадування: перед списанням, перед кінцем і коли строк минув.
 */
class Subscriptions
{
    /** За скільки днів попереджати. */
    public const WARN_DAYS = 3;

    public function __construct(
        private readonly Catalog $catalog,
        private readonly Checkout $checkout,
        private readonly DeveloperPro $dev,
    ) {}

    /**
     * Підписки, якими людина користується або керує. Минулі — теж (щоб було видно, що закінчилося).
     *
     * @return list<array<string, mixed>>
     */
    public function for(User $user): array
    {
        $rows = [];
        // Покупка скінчилась, але GameCon+ діє за партнерською програмою — «закінчилась» було б неправдою.
        if ($user->plus_until !== null && ($user->hasPaidPlus() || ! $user->isPlus())) {
            $rows[] = $this->person($user);
        }
        foreach (PlusController::ledFamilies($user) as $family) {
            if ($family->plus_until !== null) {
                $rows[] = $this->family($user, $family);
            }
        }
        foreach (Clan::query()->where('owner_id', $user->id)->whereNotNull('plus_until')->orderBy('name')->get() as $clan) {
            $rows[] = $this->clan($clan);
        }
        if (($until = Packs::studioUntil($user)) !== null) {
            $rows[] = $this->row('studio:'.$user->id, 'studio', 'Студія+', null, $until, '/livecast');
        }
        if (($until = $this->dev->until($user)) !== null) {
            $rows[] = $this->row('dev:'.$user->id, 'dev', 'GameCon Dev Pro', null, $until, '/developers/pro');
        }

        return $rows;
    }

    /**
     * Що зміниться після кінця строку. Лише правда: нічого зі створеного не видаляється.
     *
     * @return list<string>
     */
    public function loses(string $kind): array
    {
        $limits = (array) config('plus.limits');
        $free = fn (string $key) => (int) ($limits[$key][0] ?? 0);

        return match ($kind) {
            'plus' => [
                'сховаються значок, колір ніку, рамка й тема профілю',
                'нові персонажі — до '.$free('characters').', закріплені записи — до '.$free('pinned_posts'),
                'додаткові реакції та стікери GameCon+',
            ],
            'family' => [
                'картка сім’ї в каталозі стане звичайною',
                'сховаються кольори сторінки сім’ї',
                'нові голосові кімнати — до '.$free('family_voice_rooms'),
            ],
            'clan', 'guild' => [
                'нові учасники — до '.Packs::limit('clan_members', false).' (хто вже вступив, лишається)',
                'зникне значок на картці',
            ],
            'studio' => [
                'рестрім — лише на одну платформу',
                'спільний ефір — до '.(1 + Packs::limit('costream_guests', false)).' стримерів',
            ],
            'dev' => ['ліміти застосунків, запитів API й конструктора ботів стануть звичайними'],
            default => [],
        };
    }

    /** @return array<string, int> */
    private function after(string $kind): array
    {
        $limits = (array) config('plus.limits');

        return match ($kind) {
            'plus' => ['characters' => (int) $limits['characters'][0], 'pinned' => (int) $limits['pinned_posts'][0]],
            'family' => ['rooms' => (int) $limits['family_voice_rooms'][0]],
            'clan', 'guild' => ['members' => Packs::limit('clan_members', false)],
            'studio' => ['streamers' => 1 + Packs::limit('costream_guests', false)],
            default => [],
        };
    }

    /** Надіслати нагадування всім, кому час. Повертає кількість. */
    public function remind(): int
    {
        $from = now()->subDay();
        $to = now()->addDays(self::WARN_DAYS + 3);
        $sent = 0;

        User::query()->whereBetween('plus_until', [$from, $to])->orderBy('id')
            ->each(function (User $user) use (&$sent) {
                $sent += $this->notify($user, $this->person($user));
            });
        Family::query()->with('owner')->whereBetween('plus_until', [$from, $to])->orderBy('id')
            ->each(function (Family $family) use (&$sent) {
                $payer = PlusRenewal::query()->with('user')->where('owner_type', 'family')->where('owner_id', $family->id)->where('active', true)->first()?->user;
                if (($to = $payer ?? $family->owner) !== null) {
                    $sent += $this->notify($to, $this->family($to, $family));
                }
            });
        Clan::query()->with('owner')->whereBetween('plus_until', [$from, $to])->orderBy('id')
            ->each(function (Clan $clan) use (&$sent) {
                $sent += $clan->owner !== null ? $this->notify($clan->owner, $this->clan($clan)) : 0;
            });
        foreach (['studio_plus_until' => 'studio', 'dev_pro_until' => 'dev'] as $pref => $kind) {
            // У налаштуваннях дата лежить рядком ISO 8601 — порівнюється як текст.
            User::query()->whereBetween('preferences->'.$pref, [$from->toIso8601String(), $to->toIso8601String()])->orderBy('id')
                ->each(function (User $user) use ($kind, &$sent) {
                    $row = collect($this->for($user))->firstWhere('kind', $kind);
                    $sent += $row !== null ? $this->notify($user, $row) : 0;
                });
        }
        DB::table('billing_reminders')->where('created_at', '<', now()->subMonths(3))->delete();

        return $sent;
    }

    /** @param  array<string, mixed>  $row */
    private function notify(User $user, array $row): int
    {
        $until = Carbon::parse((string) $row['until']);
        $charge = $row['charge'];
        $losses = implode('; ', $this->loses((string) $row['kind']));
        $name = $row['name'].($row['for'] !== null ? ' («'.$row['for'].'»)' : '');

        if ($charge !== null) {
            $at = Carbon::parse($charge['at']);
            if ($at->isPast() || $at->gt(now()->addDays(self::WARN_DAYS))) {
                return 0;
            }

            return $this->once($user, $row, 'charge', $until, $name.' продовжиться '.$this->day($at).': спишемо '.Wallet::uah($charge['amount'])
                .($charge['card'] !== null ? ' з картки '.$charge['card'] : ' із залишку балансу').'. Не потрібно — вимкніть автопродовження.');
        }
        // Google сам пише про свої списання; учаснику спільної підписки нагадує її власник; пробний період — PlusTrial.
        if ($until->isFuture()) {
            if ($row['quiet'] || $until->gt(now()->addDays(self::WARN_DAYS))) {
                return 0;
            }

            return $this->once($user, $row, 'soon', $until, $name.' діє до '.$this->day($until).', само не продовжиться. Після цього: '.$losses.'. Створене вами лишиться.');
        }

        return $this->once($user, $row, 'ended', $until, $name.' закінчилася. Що змінилося: '.$losses.'. Налаштування збережено — повернуться з новою підпискою.');
    }

    /** @param  array<string, mixed>  $row */
    private function once(User $user, array $row, string $stage, CarbonInterface $until, string $text): int
    {
        $new = DB::table('billing_reminders')->insertOrIgnore([
            'user_id' => $user->id, 'subject' => $row['id'], 'stage' => $stage, 'until' => $until->toDateString(), 'created_at' => now(),
        ]);
        if ($new === 0) {
            return 0;
        }
        $user->notify(new BillingNotice('plus_'.$stage, $text));

        return 1;
    }

    /** @return array<string, mixed> */
    private function person(User $user): array
    {
        $grants = PlusGrant::query()->where('owner_type', 'user')->where('owner_id', $user->id)->where('ends_at', '>', now()->subDay())->pluck('source');
        $store = PlusSubscription::query()->where('provider', PlusSubscription::GOOGLE_PLAY)->where('user_id', $user->id)
            ->whereIn('status', PlusSubscription::ENTITLED)->where('auto_renew', true)->where('renews_at', '>', now()->subDays(3))->exists();
        $shared = $grants->contains('household_member') && $grants->unique()->count() === 1;
        $renewal = $store ? null : $this->renewal('user', $user->id);

        return [
            ...$this->row('plus:'.$user->id, 'plus', 'GameCon+', null, $user->plus_until, '/plus'),
            'charge' => $user->isPlus() ? $this->charge($renewal, $user->plus_until) : null,
            'store' => $store,
            'shared' => $shared,
            'household' => app(PlusHousehold::class)->until($user) !== null,
            'quiet' => $store || $shared || ($grants->isNotEmpty() && $grants->unique()->values()->all() === ['trial']),
        ];
    }

    /** @return array<string, mixed> */
    private function family(User $user, Family $family): array
    {
        $renewal = $this->renewal('family', $family->id);

        return [
            ...$this->row('family:'.$family->id, 'family', 'GameCon+ для сім’ї', $family->name, $family->plus_until, '/plus'),
            'charge' => $family->isPlus() && $renewal?->user_id === $user->id ? $this->charge($renewal, $family->plus_until) : null,
            'quiet' => $renewal !== null && $renewal->user_id !== $user->id,
        ];
    }

    /** @return array<string, mixed> */
    private function clan(Clan $clan): array
    {
        $guild = $clan->type === 'guild';

        return $this->row('clan:'.$clan->id, $guild ? 'guild' : 'clan', $guild ? 'Гільдія+' : 'Клан+', $clan->name, $clan->plus_until, '/clans/'.$clan->slug);
    }

    /** @return array<string, mixed> */
    private function row(string $id, string $kind, string $name, ?string $for, ?CarbonInterface $until, string $url): array
    {
        return [
            'id' => $id, 'kind' => $kind, 'name' => $name, 'for' => $for,
            'until' => $until?->toIso8601String(), 'active' => (bool) $until?->isFuture(),
            'url' => $url,
            // Числа для «що зміниться після кінця» (сам текст сторінка складає своєю мовою).
            'after' => $this->after($kind),
            'charge' => null, 'store' => false, 'shared' => false, 'household' => false, 'quiet' => false,
        ];
    }

    private function renewal(string $type, int $id): ?PlusRenewal
    {
        return PlusRenewal::query()->with(['user', 'card'])->where('owner_type', $type)->where('owner_id', $id)->where('active', true)->first();
    }

    /**
     * Майбутнє списання: коли, скільки й з чого. null — нічого не спишеться (немає картки чи автопродовження вимкнено).
     *
     * @return array{at: string, amount: int, card: string|null}|null
     */
    private function charge(?PlusRenewal $renewal, ?CarbonInterface $until): ?array
    {
        if ($renewal === null || $until === null || ! $this->catalog->enabled($renewal->product) || ! in_array($renewal->product, $this->catalog->renewable(), true)) {
            return null;
        }
        $rules = $this->catalog->rules();
        ['price' => $price, 'amount' => $amount] = $this->checkout->totals($renewal->user, $renewal->product);
        $byCard = $amount > 0 && $renewal->card !== null && $rules['card_renewals'] && $this->checkout->available();
        if ($amount > 0 && ! $byCard) {
            return null;
        }

        return [
            'at' => $until->copy()->subHours($rules['renew_before_hours'])->toIso8601String(),
            'amount' => $byCard ? $amount : $price,
            'card' => $byCard ? $renewal->card?->masked_pan : null,
        ];
    }

    private function day(CarbonInterface $at): string
    {
        return $at->copy()->timezone('Europe/Kyiv')->format('d.m.Y');
    }
}
