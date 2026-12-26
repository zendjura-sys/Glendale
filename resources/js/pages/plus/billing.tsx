import { Head, Link, router } from '@inertiajs/react';
import {
    CheckCircle2,
    Clock,
    CreditCard,
    ExternalLink,
    RefreshCw,
    Trash2,
    XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { PaymentBadges } from '@/components/billing/payment-badges';
import { MySubscriptions } from '@/components/billing/my-subscriptions';
import type { SubscriptionRow } from '@/components/billing/my-subscriptions';
import { PlusTabs } from '@/components/billing/plus-tabs';
import { Toggle } from '@/components/gc/admin';
import { PlusBadge } from '@/components/gc/plus';
import { api } from '@/lib/api';
import {
    money,
    openPurchase,
    ORDER_STATUS,
    units,
    useKind,
    useProducts,
} from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { PRODUCT_LABELS } from '@/lib/plus';
import { cn } from '@/lib/utils';
import type { PaymentOrderCard, SavedCard } from '@/types/billing';

type Renewal = {
    owner_type: 'user' | 'family';
    owner_id: number;
    name: string | null;
    until: string | null;
    product: string | null;
    active: boolean;
    failed: boolean;
    card: SavedCard | null;
};

type Props = {
    subscriptions: SubscriptionRow[];
    orders: PaymentOrderCard[];
    cards: SavedCard[];
    renewals: Renewal[];
    /** Баланс GameCon — GC у сотих частках. */
    credit: number;
    available: boolean;
    open: number | null;
};

const btn =
    'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-40';
const secondary = cn(btn, 'gc-solid-2 text-white/85 hover:bg-white/10');

/** Оплата й підписки (лише сайт, вкладка GameCon+): автопродовження, збережені картки, історія оплат. */
export default function BillingPage({
    subscriptions,
    orders,
    cards,
    renewals,
    credit,
    available,
    open,
}: Props) {
    const opened = open ? orders.find((o) => o.id === open) : undefined;

    // Повернулися зі сторінки оплати: поки банк думає — питаємо статус кілька разів.
    useEffect(() => {
        if (!opened || opened.status !== 'pending') return;
        let tries = 0;
        const timer = window.setInterval(async () => {
            tries += 1;
            const result = await api<{ order: PaymentOrderCard }>(
                'GET',
                `/plus/billing/orders/${opened.id}`,
            ).catch(() => null);
            if (result && result.order.status !== 'pending') {
                window.clearInterval(timer);
                router.reload();
            }
            if (tries >= 10) window.clearInterval(timer);
        }, 3000);

        return () => window.clearInterval(timer);
    }, [opened]);

    return (
        <>
            <Head title={tr('Оплата й підписки — GameCon+')} />
            <h1 className="sr-only">{tr('Оплата й підписки — GameCon+')}</h1>
            <div className="mx-auto max-w-3xl space-y-3.5">
                <PlusTabs current="billing" />

                {opened && <OrderResult order={opened} />}

                <MySubscriptions rows={subscriptions} />

                <section className="gc-solid rounded-2xl p-3.5 sm:p-7">
                    <p className="flex items-center gap-2 text-sm text-white/55">
                        <CreditCard className="size-4 text-indigo-300" />
                        {tr('Оплата карткою')} · plata by mono
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-white/70">
                        {available
                            ? tr(
                                  'GameCon+, подарунки й просування серверів оплачуються карткою Visa чи Mastercard, через Apple Pay або Google Pay на захищеній сторінці банку.',
                              )
                            : tr(
                                  'Оплата карткою тимчасово недоступна — адміністрація підключає еквайринг.',
                              )}
                    </p>
                    <PaymentBadges className="mt-4" />
                    <BalanceTopUp balance={credit} enabled={available} />
                    <div className="mt-3.5 flex flex-wrap gap-2">
                        <Link href="/plus" className={secondary}>
                            <PlusBadge className="size-4" />
                            GameCon+
                        </Link>
                    </div>
                </section>

                <section className="gc-solid rounded-2xl p-3.5">
                    <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                        <RefreshCw className="size-4 text-indigo-300" />
                        {tr('Автопродовження')}
                    </h2>
                    <p className="mt-1 text-sm text-white/50">
                        {tr(
                            'Перед кінцем періоду оплата спишеться зі збереженої картки. Без картки — нагадаємо, щоб ви оплатили вручну.',
                        )}
                    </p>
                    <ul className="mt-3 divide-y divide-white/[0.06]">
                        {renewals.map((r) => (
                            <RenewalRow
                                key={`${r.owner_type}-${r.owner_id}`}
                                renewal={r}
                                cards={cards}
                            />
                        ))}
                    </ul>
                </section>

                <section className="gc-solid rounded-2xl p-3.5">
                    <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                        <CreditCard className="size-4 text-indigo-300" />
                        {tr('Збережені картки')}
                    </h2>
                    {cards.length === 0 ? (
                        <p className="mt-2 text-sm text-white/50">
                            {tr(
                                'Карток немає. Під час оплати з автопродовженням можна зберегти картку — її токен зберігає банк. Ми не бачимо повного номера картки.',
                            )}
                        </p>
                    ) : (
                        <ul className="mt-3 space-y-2">
                            {cards.map((card) => (
                                <CardRow key={card.id} card={card} />
                            ))}
                        </ul>
                    )}
                </section>

                <section className="gc-solid rounded-2xl p-3.5">
                    <h2 className="font-display text-lg font-bold text-white">
                        {tr('Історія оплат')}
                    </h2>
                    {orders.length === 0 ? (
                        <p className="mt-2 text-sm text-white/50">
                            {tr('Оплат ще не було.')}
                        </p>
                    ) : (
                        <ul className="mt-3 divide-y divide-white/[0.06]">
                            {orders.map((o) => (
                                <OrderRow key={o.id} order={o} />
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </>
    );
}

function useProductName(): (key: string) => string {
    const products = useProducts();

    return (key: string) => products[key]?.name ?? PRODUCT_LABELS()[key] ?? key;
}

/** Результат після повернення зі сторінки оплати monobank. */
function OrderResult({ order }: { order: PaymentOrderCard }) {
    const name = useProductName();
    const tone =
        order.status === 'paid'
            ? ' bg-emerald-400/10 text-emerald-100'
            : order.status === 'pending'
              ? ' gc-solid-2 text-white/80'
              : ' bg-red-500/10 text-red-400';

    return (
        <section className={cn('flex items-start gap-3 rounded-2xl p-4', tone)}>
            {order.status === 'paid' ? (
                <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
            ) : order.status === 'pending' ? (
                <Clock className="mt-0.5 size-5 shrink-0 animate-pulse" />
            ) : (
                <XCircle className="mt-0.5 size-5 shrink-0" />
            )}
            <div className="min-w-0 text-sm">
                <p className="font-semibold">
                    {order.status === 'paid'
                        ? tr('Оплачено: {name}', { name: name(order.product) })
                        : order.status === 'pending'
                          ? tr('Чекаємо підтвердження від банку…')
                          : tr('Оплата не пройшла')}
                </p>
                {order.failure && order.status !== 'paid' && (
                    <p className="mt-0.5 opacity-80">{order.failure}</p>
                )}
                {order.status === 'pending' && order.page_url && (
                    <a
                        href={order.page_url}
                        className="mt-2 inline-flex items-center gap-1 underline"
                    >
                        {tr('Повернутися до оплати')}
                        <ExternalLink className="size-3.5" />
                    </a>
                )}
            </div>
        </section>
    );
}

function OrderRow({ order }: { order: PaymentOrderCard }) {
    const name = useProductName();
    const statusTone: Record<string, string> = {
        paid: 'text-emerald-200',
        pending: 'text-white/60',
        refunded: 'text-sky-400',
    };

    return (
        <li className="flex items-center gap-3 py-3 text-sm">
            <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-white">
                    {name(order.product)}
                    {order.kind === 'renewal' && (
                        <span className="ml-2 text-xs text-white/45">
                            {tr('автопродовження')}
                        </span>
                    )}
                </p>
                <p className="text-xs text-white/45">
                    {formatDate(order.paid_at ?? order.created_at)} ·{' '}
                    {order.code}
                    {order.masked_pan && ` · ${order.masked_pan}`}
                    {order.discount > 0 &&
                        ` · ${tr('знижка {sum}', { sum: money(order.discount) })}`}
                </p>
            </div>
            <div className="text-right">
                <p className="font-semibold text-white tabular-nums">
                    {money(order.amount)}
                </p>
                <p
                    className={cn(
                        'text-xs',
                        statusTone[order.status] ?? 'text-red-400',
                    )}
                >
                    {ORDER_STATUS()[order.status] ?? order.status}
                </p>
            </div>
            {order.status === 'pending' && order.page_url && (
                <a
                    href={order.page_url}
                    className="rounded-lg p-2 text-white/50 hover:bg-white/10 hover:text-white"
                    aria-label={tr('Оплатити')}
                >
                    <ExternalLink className="size-4" />
                </a>
            )}
        </li>
    );
}

function CardRow({ card }: { card: SavedCard }) {
    const remove = () => {
        if (
            !window.confirm(
                tr(
                    'Видалити картку? Автопродовження з нею перейде на ручну оплату.',
                ),
            )
        ) {
            return;
        }
        void api('DELETE', `/plus/billing/cards/${card.id}`)
            .then(() => router.reload({ only: ['cards', 'renewals'] }))
            .catch((error: Error) => toast.error(error.message));
    };

    return (
        <li className="gc-solid-2 flex items-center gap-3 rounded-2xl px-4 py-3">
            <CreditCard className="size-5 text-white/50" />
            <span className="flex-1 font-mono text-sm text-white tabular-nums">
                {card.masked_pan}
            </span>
            {card.payment_system && (
                <span className="text-xs text-white/45 uppercase">
                    {card.payment_system}
                </span>
            )}
            <button
                type="button"
                onClick={remove}
                className="rounded-lg p-2 text-white/45 hover:bg-red-500/10 hover:text-red-400"
                aria-label={tr('Видалити картку')}
            >
                <Trash2 className="size-4" />
            </button>
        </li>
    );
}

function RenewalRow({
    renewal,
    cards,
}: {
    renewal: Renewal;
    cards: SavedCard[];
}) {
    const products = useProducts();
    const name = useProductName();
    const family = renewal.owner_type === 'family';
    const options = Object.entries(products)
        .filter(
            ([, p]) =>
                p.available &&
                p.recurring &&
                p.kind === (family ? 'family' : 'plus'),
        )
        .map(([key]) => key);
    const [product, setProduct] = useState(renewal.product ?? options[0]);
    const [cardId, setCardId] = useState<number | null>(
        renewal.card?.id ?? cards[0]?.id ?? null,
    );

    const save = (
        active: boolean,
        nextProduct = product,
        nextCard = cardId,
    ) => {
        if (!nextProduct) return;
        void api('POST', '/plus/billing/renewals', {
            product: nextProduct,
            active,
            family_id: family ? renewal.owner_id : null,
            card_id: nextCard,
        })
            .then(() => router.reload({ only: ['renewals'] }))
            .catch((error: Error) => toast.error(error.message));
    };

    return (
        <li className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-white">
                    {family ? renewal.name : tr('Мій GameCon+')}
                </p>
                <p
                    className={cn(
                        'text-xs',
                        renewal.failed ? 'text-amber-200' : 'text-white/45',
                    )}
                >
                    {renewal.failed
                        ? tr(
                              'Останнє продовження не вдалося — спробуємо ще раз',
                          )
                        : renewal.until &&
                            new Date(renewal.until).getTime() > Date.now()
                          ? tr('Діє до {date}', {
                                date: formatDate(renewal.until),
                            })
                          : tr('Не активний')}
                </p>
            </div>
            {options.length > 0 && (
                <select
                    value={product}
                    onChange={(e) => {
                        setProduct(e.target.value);
                        if (renewal.active) save(true, e.target.value);
                    }}
                    className="gc-solid-2 h-9 max-w-full min-w-0 rounded-xl px-2 text-xs text-white"
                    aria-label={tr('Тариф')}
                >
                    {options.map((key) => (
                        <option key={key} value={key}>
                            {name(key)} · {products[key].price} ₴
                        </option>
                    ))}
                </select>
            )}
            {cards.length > 0 && (
                <select
                    value={cardId ?? ''}
                    onChange={(e) => {
                        const next = e.target.value
                            ? Number(e.target.value)
                            : null;
                        setCardId(next);
                        if (renewal.active) save(true, product, next);
                    }}
                    className="gc-solid-2 h-9 max-w-full min-w-0 rounded-xl px-2 text-xs text-white"
                    aria-label={tr('Картка')}
                >
                    {cards.map((card) => (
                        <option key={card.id} value={card.id}>
                            {card.masked_pan}
                        </option>
                    ))}
                </select>
            )}
            <Toggle
                checked={renewal.active}
                onChange={(value) => save(value)}
                label={tr('Автопродовження')}
            />
        </li>
    );
}

/**
 * Баланс GameCon: передоплата електронних послуг порталу (1 ₴ = 1 GC 🪙). GC витрачаються лише
 * на GameCon+, платні подяки й підписки на авторів і не виводяться — див. розділи 8–9 Публічної оферти.
 */
function BalanceTopUp({
    balance,
    enabled,
}: {
    balance: number;
    enabled: boolean;
}) {
    const packs = useKind('balance');

    return (
        <div className="gc-solid-2 mt-3.5 rounded-2xl p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-white">
                    {tr('Баланс GameCon')}
                </p>
                <p className="font-display text-xl font-semibold text-white tabular-nums">
                    {units(balance)}
                </p>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-white/50">
                {tr(
                    'Одиниці балансу — передоплата послуг сайту: підписки на авторів, просування спільнот, GameCon+. Вони враховуються в оплату автоматично, не є грошима й не виводяться.',
                )}{' '}
                <Link href="/terms" className="text-sky-400 hover:underline">
                    {tr('Оферта')}
                </Link>
            </p>
            {packs.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                    {packs.map(([key, product]) => (
                        <div
                            key={key}
                            className="flex min-w-0 flex-col gap-1.5"
                        >
                            <span className="text-sm text-(--gc-text-2) tabular-nums">
                                {tr('+{n} од. · {price} ₴', {
                                    n: product.price,
                                    price: product.price,
                                })}
                            </span>
                            <button
                                type="button"
                                disabled={!enabled}
                                onClick={() => openPurchase({ product: key })}
                                className={cn(secondary, 'h-9 px-3.5')}
                            >
                                {tr('Поповнити')}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
