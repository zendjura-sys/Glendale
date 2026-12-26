<?php

namespace App\Services\Billing;

use App\Http\Controllers\PlusController;
use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\PaymentOrder;
use App\Models\PhoneNumber;
use App\Models\PlusGift;
use App\Models\PlusGrant;
use App\Models\PlusPayment;
use App\Models\PlusRenewal;
use App\Models\ServerPromotion;
use App\Models\User;
use App\Models\WalletTransaction;
use App\Notifications\BillingNotice;
use App\Services\Developer\DeveloperPro;
use App\Services\Partners\Packs;
use App\Services\Phones\PhoneNumbers;
use App\Services\Plus\Plus;
use App\Services\Plus\PlusGifts;
use App\Services\Plus\PlusHousehold;
use App\Services\Plus\ServerPromotions;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Покупки з рахунку: GameCon+, GameCon+ для сім’ї, подарунки, просування серверів; автопродовження й повернення.
 */
class Shop
{
    public function __construct(
        private readonly Wallet $wallet,
        private readonly Plus $plus,
        private readonly ServerPromotions $promotions,
    ) {}

    /** Ціна товару в копійках (з урахуванням правок адмінки). */
    public static function price(string $product): int
    {
        return app(Catalog::class)->price($product);
    }

    /** Товар у продажу: є в каталозі й не знятий адміністратором. */
    public static function enabled(string $product): bool
    {
        return app(Catalog::class)->enabled($product);
    }

    /**
     * Товари в продажу з цінами (₴) — для сторінок цін, GameCon+ і просування.
     *
     * @return array<string, array{kind: string, promo: string|null, name: string, price: int, old_price: int|null, days: int, recurring: bool, badge: string|null, available: bool}>
     */
    public static function catalog(): array
    {
        $out = [];
        foreach (app(Catalog::class)->products() as $key => $product) {
            $out[$key] = [
                'kind' => $product['kind'],
                'promo' => $product['promo'],
                'name' => $product['name'],
                'price' => $product['price'],
                'old_price' => $product['old_price'],
                'days' => $product['days'],
                'recurring' => $product['recurring'],
                'badge' => $product['badge'],
                'available' => $product['enabled'],
            ];
        }

        return $out;
    }

    public static function label(string $product): string
    {
        return app(Catalog::class)->label($product);
    }

    /**
     * Для кого купують: GameCon+ — собі, подарунок — людині за ніком, сім’я — та, де платник лідер,
     * просування — сервер, яким платник володіє.
     *
     * @param  array<string, mixed>  $input
     */
    public function target(User $payer, string $product, array $input): User|Family|GtaServer|PhoneNumber|Clan|Community
    {
        $kind = (string) (app(Catalog::class)->get($product)['kind'] ?? '');
        // Учасник дарує підписку своїй сім’ї чи клану: разова оплата, керувати нею він не починає.
        $asGift = filter_var($input['as_gift'] ?? false, FILTER_VALIDATE_BOOLEAN);

        return match ($kind) {
            'plus', 'balance', 'household', 'studio', 'dev' => $payer,
            'clan' => $this->clanFor($payer, (int) ($input['clan_id'] ?? 0), $asGift),
            'gift' => tap($this->recipient($payer, (string) ($input['username'] ?? '')), function (User $to) use ($payer, $product, $input) {
                if (filled($input['gift_message'] ?? null) || filled($input['gift_theme'] ?? null) || filled($input['gift_at'] ?? null)) {
                    app(PlusGifts::class)->draft($payer, $to, $product, (int) (app(Catalog::class)->get($product)['days'] ?? 0), $input);
                }
            }),
            'family' => $this->familyFor($payer, (int) ($input['family_id'] ?? 0), $asGift),
            'promo' => $this->ownServer($payer, (int) ($input['server_id'] ?? 0)),
            // Просування спільноти: лише її керівники, і спільнота має бути в каталозі.
            'community' => tap(Community::query()->find((int) ($input['community_id'] ?? 0)), function (?Community $c) use ($payer) {
                if ($c === null || ! ((bool) $c->membershipFor($payer)?->isAdmin() || $payer->isStaff())) {
                    throw ValidationException::withMessages(['community_id' => 'Просувати спільноту можуть лише її керівники.']);
                }
                if (! $c->is_listed) {
                    throw ValidationException::withMessages(['community_id' => 'Спершу зробіть спільноту видимою в каталозі.']);
                }
            }),
            // Оформлення з магазину — назавжди; вдруге те саме не купують.
            'cosmetic' => tap($payer, fn (User $u) => app(CosmeticsShop::class)->assertBuyable($u, $product)),
            // Номер тримається за покупцем, поки триває оплата (без дублікатів — PhoneNumbers::hold).
            'phone' => app(PhoneNumbers::class)->hold(
                $payer,
                (string) ($input['phone_operator'] ?? ''),
                (string) ($input['phone_digits'] ?? ''),
                $product,
                // Подарунок другові (оплачує дарувальник, друг приймає).
                filled($input['gift_to'] ?? null) ? (User::query()->find((int) $input['gift_to']) ?? throw ValidationException::withMessages(['friend' => 'Друга не знайдено.'])) : null,
            ),
            default => throw ValidationException::withMessages(['product' => 'Невідомий товар.']),
        };
    }

    /**
     * Купити з рахунку. renew — увімкнути автопродовження (для GameCon+ і GameCon+ сім’ї).
     *
     * @param  array<string, mixed>  $input
     *
     * @throws InsufficientFunds
     */
    public function buy(User $payer, string $product, array $input, bool $renew = false): PlusPayment
    {
        if (! self::enabled($product)) {
            throw ValidationException::withMessages(['product' => 'Цей товар зараз не продається.']);
        }
        if (! app(Catalog::class)->payableWithPoints($product)) {
            throw ValidationException::withMessages(['product' => 'Це оплачується карткою через банк — балансом можна оплатити лише GameCon+.']);
        }
        $target = $this->target($payer, $product, $input);

        return DB::transaction(function () use ($payer, $product, $target, $renew) {
            $payment = $this->charge($payer, $product, $target, 'purchase', 'Покупка: '.self::label($product));
            $this->apply($payment, $product, $target, $payer, 'purchase');

            if (($target instanceof User || $target instanceof Family) && $this->ownPlan($payer, $target, $product)) {
                $this->setRenewal($payer, $product, $target, $renew);
            }

            return $payment;
        });
    }

    /** Увімкнути / вимкнути автопродовження для власника (людини чи сім’ї). */
    public function setRenewal(User $payer, string $product, User|Family $owner, bool $active, ?int $cardId = null): ?PlusRenewal
    {
        $where = ['owner_type' => $this->plus->type($owner), 'owner_id' => $owner->id];
        if (! $active) {
            PlusRenewal::query()->where($where)->where('user_id', $payer->id)->update(['active' => false]);

            return null;
        }

        $values = ['user_id' => $payer->id, 'product' => $product, 'active' => true, 'failed_at' => null, 'attempts' => 0];
        if ($cardId !== null) {
            $values['card_id'] = $cardId;
        }

        return PlusRenewal::query()->updateOrCreate($where, $values);
    }

    /**
     * Продовжити, якщо період закінчується найближчим часом (Catalog::rules renew_before_hours) або вже закінчився.
     * Спершу — залишок старого балансу (якщо покриває ціну), далі — збережена картка (оплата приходить вебхуком).
     * Невдалі спроби повторюються через retry_hours, не більше retry_max разів.
     */
    public function renew(PlusRenewal $renewal): bool
    {
        if (! $renewal->active) {
            return false;
        }
        $catalog = app(Catalog::class);
        $rules = $catalog->rules();
        $owner = $this->plus->owner($renewal->owner_type, $renewal->owner_id);
        $payer = $renewal->user;
        $stillLeader = ! $owner instanceof Family || PlusController::ledFamilies($payer)->contains('id', $owner->id);
        if ($owner === null || ! $stillLeader || ! self::enabled($renewal->product) || ! in_array($renewal->product, $catalog->renewable(), true)) {
            $renewal->update(['active' => false]);

            return false;
        }
        if ($owner->plus_until !== null && $owner->plus_until->gt(now()->addHours($rules['renew_before_hours']))) {
            return false;
        }
        if ($renewal->failed_at !== null && $renewal->failed_at->gt(now()->subHours(max(1, $rules['retry_hours'])))) {
            return false;
        }
        if ($renewal->attempts >= max(1, $rules['retry_max'])) {
            return false;
        }

        // Залишок старого балансу покриває ціну — списуємо з нього.
        if ((int) $payer->balance >= app(Catalog::class)->priceFor($payer, $renewal->product)) {
            DB::transaction(function () use ($renewal, $owner, $payer) {
                $payment = $this->charge($payer, $renewal->product, $owner, 'renewal', 'Автопродовження: '.self::label($renewal->product));
                $this->apply($payment, $renewal->product, $owner, $payer, 'renewal');
                $renewal->update(['renewed_at' => now(), 'failed_at' => null, 'attempts' => 0]);
            });
            $owner->refresh();
            $payer->notify(new BillingNotice('plus_renewed', self::label($renewal->product).' продовжено до '.$owner->plus_until?->format('d.m.Y').'.'));

            return true;
        }

        $checkout = app(Checkout::class);
        $card = $renewal->card;
        if ($card === null || ! $rules['card_renewals'] || ! $checkout->available()) {
            $first = $renewal->attempts === 0;
            $renewal->update(['failed_at' => now(), 'attempts' => $renewal->attempts + 1]);
            if (! $first) {
                return false;
            }
            $payer->notify(new BillingNotice(
                'plus_renewal_failed',
                self::label($renewal->product).' закінчується — оплатіть продовження в GameCon+'.($card === null ? ' (збережіть картку, щоб наступного разу продовження було автоматичним).' : '.'),
            ));

            return false;
        }
        // Не списувати двічі, поки попередня спроба ще в банку.
        $busy = PaymentOrder::query()->where('renewal_id', $renewal->id)->where('status', PaymentOrder::PENDING)
            ->where('created_at', '>=', now()->subHours(2))->exists();
        if ($busy) {
            return false;
        }

        return $checkout->chargeSaved($renewal, $card)->status === PaymentOrder::PAID;
    }

    /**
     * Видати товар за оплачене замовлення (викликає Checkout після успіху в monobank): запис оплати,
     * GameCon+ / просування, автопродовження з карткою. Залишок старого балансу, зарахований у ціну, списується.
     */
    public function fulfil(PaymentOrder $order): PlusPayment
    {
        if ($order->payment_id !== null && ($existing = PlusPayment::query()->find($order->payment_id)) !== null) {
            return $existing;
        }
        $payer = $order->user;
        $target = $this->targetOf($order->target_type, $order->target_id);
        abort_if($target === null, 422, 'Отримувача покупки більше немає.');

        if ($order->credit_used > 0) {
            try {
                $this->wallet->debit($payer, $order->credit_used, $order->kind === 'renewal' ? 'renewal' : 'purchase', 'Залишок балансу в оплату: '.self::label($order->product), $order->product, 'order:'.$order->id);
            } catch (InsufficientFunds) {
                // Ціну мав повністю покрити баланс, а його вже витратили — видавати нема за що.
                if ($order->amount === 0) {
                    throw ValidationException::withMessages(['product' => 'На балансі вже не вистачає коштів. Почніть покупку ще раз.']);
                }
                // Баланс змінився між замовленням і оплатою — товар однаково видаємо, різницю бачить адміністратор.
            }
        }
        $payment = PlusPayment::query()->create([
            'provider' => $order->invoice_id !== null ? 'monobank' : 'wallet',
            'provider_id' => $order->invoice_id ?? 'order-'.$order->id,
            'user_id' => $payer->id,
            'product' => $order->product,
            'target_type' => $order->target_type,
            'target_id' => $order->target_id,
            'amount' => $order->price,
            'currency' => 'UAH',
            'status' => PlusPayment::PAID,
            'receipt_url' => null,
        ]);
        $order->update(['payment_id' => $payment->id]);
        $this->apply($payment, $order->product, $target, $payer, $order->kind === 'renewal' ? 'renewal' : 'purchase');

        if ($order->kind === 'renewal' && $order->renewal_id !== null) {
            PlusRenewal::query()->whereKey($order->renewal_id)->update(['renewed_at' => now(), 'failed_at' => null, 'attempts' => 0]);
        } elseif (($target instanceof User || $target instanceof Family) && $this->ownPlan($payer, $target, $order->product)) {
            $this->setRenewal($payer, $order->product, $target, $order->renew, $order->card_id);
        }

        return $payment;
    }

    /** Чи є кому видати оплачене (клан не видалено, номер досі за покупцем). */
    public function deliverable(PaymentOrder $order): bool
    {
        return $this->targetOf($order->target_type, $order->target_id) !== null;
    }

    /** Це власний тариф платника (своя підписка чи сім’я, яку він очолює) — лише для нього діє автопродовження. */
    private function ownPlan(User $payer, User|Family $target, string $product): bool
    {
        return in_array($product, app(Catalog::class)->renewable(), true) && ($target instanceof User
            ? $target->id === $payer->id
            : PlusController::ledFamilies($payer)->contains('id', $target->id));
    }

    private function clanFor(User $payer, int $id, bool $asGift): Clan
    {
        $clan = Clan::query()->find($id);
        if ($clan !== null && ($clan->owner_id === $payer->id || ($asGift && $this->clanMember($clan, $payer)))) {
            return $clan;
        }
        throw ValidationException::withMessages(['clan_id' => $asGift ? 'Подарувати «Клан+» можуть лише учасники цього клану чи гільдії.' : 'Підключити «Клан+» може лише власник клану чи гільдії.']);
    }

    private function clanMember(Clan $clan, User $user): bool
    {
        return ClanMember::query()->where('clan_id', $clan->id)->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->exists();
    }

    private function familyFor(User $payer, int $id, bool $asGift): Family
    {
        $led = PlusController::ledFamilies($payer)->firstWhere('id', $id);
        if ($led !== null) {
            return $led;
        }
        $family = $asGift ? Family::query()->whereKey($id)->whereIn('status', Family::WORKING)
            ->whereHas('members', fn ($q) => $q->where('user_id', $payer->id)->where('status', FamilyMember::STATUS_ACTIVE))->first() : null;

        return $family ?? throw ValidationException::withMessages(['family_id' => $asGift ? 'Подарувати GameCon+ можуть лише учасники цієї сім’ї.' : 'Підключити GameCon+ для сім’ї може лише її лідер.']);
    }

    /** Видати товар за оплату поза нашим еквайрингом (Google Play): платіж уже записано. */
    public function grantPaid(PlusPayment $payment, User $payer, User|Family|GtaServer|PhoneNumber|Clan|Community $target): void
    {
        $this->apply($payment, $payment->product, $target, $payer, 'purchase');
    }

    public function targetType(User|Family|GtaServer|PhoneNumber|Clan|Community $target): string
    {
        return match (true) {
            $target instanceof PhoneNumber => 'phone',
            $target instanceof GtaServer => 'server',
            $target instanceof Family => 'family',
            $target instanceof Clan => 'clan',
            $target instanceof Community => 'community',
            default => 'user',
        };
    }

    private function targetOf(string $type, int $id): User|Family|GtaServer|PhoneNumber|Clan|Community|null
    {
        return match ($type) {
            'phone' => PhoneNumber::query()->find($id),
            'server' => GtaServer::query()->find($id),
            'family' => Family::query()->find($id),
            'clan' => Clan::query()->find($id),
            'community' => Community::query()->find($id),
            default => User::query()->find($id),
        };
    }

    /** Після поповнення — одразу продовжити те, що чекало коштів. */
    public function renewDueFor(User $payer): void
    {
        PlusRenewal::query()->with('user')->where('user_id', $payer->id)->where('active', true)->get()
            ->each(fn (PlusRenewal $r) => $this->renew($r));
    }

    /**
     * Повернення покупки: доступ і просування знімаються. Оплата з балансу — гроші назад на баланс;
     * оплата карткою — повернення на картку робить Checkout::refund (тут — лише залишок балансу, зарахований у ціну).
     */
    public function refund(PlusPayment $payment, ?User $by): void
    {
        DB::transaction(function () use ($payment, $by) {
            $payment = PlusPayment::query()->lockForUpdate()->findOrFail($payment->id);
            abort_if($payment->status === PlusPayment::REFUNDED, 422, 'Цю оплату вже повернуто.');

            $payment->update(['status' => PlusPayment::REFUNDED]);
            $this->takeBack($payment);

            $payer = $payment->user;
            // Повернення поповнення: списати ще не використані GC цього поповнення.
            if ($payer !== null && (app(Catalog::class)->get($payment->product)['kind'] ?? null) === 'balance') {
                $left = min((int) $payer->fresh()?->balance, $payment->amount);
                if ($left > 0) {
                    $this->wallet->debit($payer, $left, 'refund', 'Повернення поповнення балансу', $payment->product, 'payment:'.$payment->id, $by);
                }
            }
            if ($payer !== null && $payment->provider === 'wallet' && str_starts_with($payment->provider_id, 'wt-')) {
                $this->wallet->credit($payer, $payment->amount, 'refund', 'Повернення: '.self::label($payment->product), $payment->product, 'payment:'.$payment->id, $by);
            }
            $order = PaymentOrder::query()->where('payment_id', $payment->id)->first();
            // Повертаємо лише те, що справді списали з балансу (fulfil пропускає списання, якщо коштів уже не було).
            $debited = $order === null ? 0 : -(int) WalletTransaction::query()->where('user_id', $order->user_id)
                ->where('reference', 'order:'.$order->id)->where('amount', '<', 0)->sum('amount');
            $credit = $order === null ? 0 : min($order->credit_used, $debited);
            if ($payer !== null && $order !== null && $credit > 0) {
                $this->wallet->credit($payer, $credit, 'refund', 'Повернення залишку балансу: '.self::label($payment->product), $payment->product, 'order:'.$order->id, $by);
            }
        });
    }

    /** Зняти все, що дала ця оплата (повернення коштів на сайті чи в Google Play). */
    public function takeBack(PlusPayment $payment): void
    {
        $meta = (array) app(Catalog::class)->get($payment->product);
        $kind = $meta['kind'] ?? null;
        $days = (int) ($meta['days'] ?? 0);

        // Подарунок, який ще чекає свого дня, не вручаємо.
        PlusGift::query()->where('payment_id', $payment->id)->where('status', '!=', 'delivered')->update(['status' => 'cancelled']);
        foreach (PlusGrant::query()->where('payment_id', $payment->id)->get() as $grant) {
            $this->plus->revoke($grant);
        }
        // Гроші повернули — наступного списання за цей тариф теж не буде.
        if (in_array($kind, ['plus', 'family'], true) && $payment->target_type !== null) {
            PlusRenewal::query()->where('user_id', $payment->user_id)->where('owner_type', $payment->target_type)
                ->where('owner_id', $payment->target_id)->update(['active' => false]);
        }
        // Спільна підписка (№215): учасникам — той самий новий кінець, що й власнику.
        if ($kind === 'household' && $payment->user !== null) {
            app(PlusHousehold::class)->sync($payment->user);
        }
        ServerPromotion::query()->where('payment_id', $payment->id)->update(['ends_at' => now()]);
        app(PhoneNumbers::class)->revoke($payment->id);

        $target = $this->targetOf((string) $payment->target_type, (int) $payment->target_id);
        match (true) {
            $kind === 'clan' && $target instanceof Clan => app(Packs::class)->shortenClan($target, $days),
            $kind === 'studio' && $target instanceof User => app(Packs::class)->shortenStudio($target, $days),
            $kind === 'dev' && $target instanceof User => app(DeveloperPro::class)->shorten($target, $days),
            $kind === 'community' && $target instanceof Community => app(CommunityPromotion::class)->shorten($target, $days),
            $kind === 'cosmetic' && $target instanceof User => app(CosmeticsShop::class)->takeBack($target, $payment->product),
            default => null,
        };
    }

    /**
     * @throws InsufficientFunds
     */
    private function charge(User $payer, string $product, User|Family|GtaServer|PhoneNumber|Clan|Community $target, string $type, string $description): PlusPayment
    {
        $price = app(Catalog::class)->priceFor($payer, $product);
        $txn = $this->wallet->debit($payer, $price, $type, $description, $product);
        $payment = PlusPayment::query()->create([
            'provider' => 'wallet',
            'provider_id' => 'wt-'.$txn->id,
            'user_id' => $payer->id,
            'product' => $product,
            'target_type' => match (true) {
                $target instanceof PhoneNumber => 'phone',
                $target instanceof GtaServer => 'server',
                $target instanceof Family => 'family',
                default => 'user',
            },
            'target_id' => $target->id,
            'amount' => $price,
            'currency' => 'UAH',
            'status' => PlusPayment::PAID,
            'receipt_url' => null,
        ]);
        $txn->update(['reference' => 'payment:'.$payment->id]);

        return $payment;
    }

    private function apply(PlusPayment $payment, string $product, User|Family|GtaServer|PhoneNumber|Clan|Community $target, User $payer, string $source): void
    {
        $meta = (array) app(Catalog::class)->get($product);
        $days = (int) ($meta['days'] ?? 0);

        // Поповнення балансу: зарахувати GC (послугу надано в момент зарахування).
        if (($meta['kind'] ?? null) === 'balance') {
            $this->wallet->credit($payer, $payment->amount, 'topup', 'Поповнення балансу GameCon', $product, 'payment:'.$payment->id);
            $payer->notify(new BillingNotice('wallet_topup', 'Баланс поповнено: +'.Wallet::units($payment->amount).'.'));

            return;
        }

        if ($target instanceof PhoneNumber) {
            app(PhoneNumbers::class)->activate($target, $payment->id);

            return;
        }

        if ($target instanceof GtaServer) {
            $this->promotions->start($target, (string) ($meta['promo'] ?? 'top'), $days, $payer, $payment->id);

            return;
        }
        if (($meta['kind'] ?? null) === 'household' && $target instanceof User) {
            app(PlusHousehold::class)->purchase($target, $days, $payment->id);

            return;
        }
        if (($meta['kind'] ?? null) === 'gift' && $target instanceof User) {
            // Листівка: вручити зараз або в обраний день (PlusGifts).
            app(PlusGifts::class)->paid($payment, $payer, $target, $product, $days);

            return;
        }
        if ($target instanceof Community) {
            app(CommunityPromotion::class)->extend($target, $days);

            return;
        }
        if (($meta['kind'] ?? null) === 'cosmetic' && $target instanceof User) {
            app(CosmeticsShop::class)->grant($target, $product);

            return;
        }
        if ($target instanceof Clan) {
            app(Packs::class)->extendClan($target, $days);
            if ($target->owner_id !== null && $target->owner_id !== $payer->id) {
                User::query()->find($target->owner_id)?->notify(new BillingNotice('plus_gifted_group', $payer->name.' дарує «'.($meta['name'] ?? 'Клан+').'» для «'.$target->name.'».', '/clans/'.$target->slug));
            }

            return;
        }
        if (($meta['kind'] ?? null) === 'studio' && $target instanceof User) {
            app(Packs::class)->extendStudio($target, $days);

            return;
        }
        if (($meta['kind'] ?? null) === 'dev' && $target instanceof User) {
            app(DeveloperPro::class)->extend($target, $days);

            return;
        }
        $this->plus->grant($target, $days, $source, $payer, null, $payment->id);
        if ($target instanceof Family && $target->owner_id !== null && $target->owner_id !== $payer->id && ! PlusController::ledFamilies($payer)->contains('id', $target->id)) {
            User::query()->find($target->owner_id)?->notify(new BillingNotice('plus_gifted_group', $payer->name.' дарує GameCon+ вашій сім’ї «'.$target->name.'».', '/f/'.$target->slug));
        }
    }

    private function recipient(User $payer, string $username): User
    {
        $to = User::query()->where('username', ltrim(trim($username), '@'))->first();
        if ($to === null) {
            throw ValidationException::withMessages(['username' => 'Людину з таким ніком не знайдено.']);
        }
        if ($to->id === $payer->id) {
            throw ValidationException::withMessages(['username' => 'Собі — оберіть звичайний GameCon+.']);
        }

        return $to;
    }

    private function ownServer(User $payer, int $id): GtaServer
    {
        $server = GtaServer::query()->published()->find($id);
        if ($server === null || $server->owner_id !== $payer->id) {
            throw ValidationException::withMessages(['server_id' => 'Просувати сервер може лише його власник.']);
        }

        return $server;
    }
}
