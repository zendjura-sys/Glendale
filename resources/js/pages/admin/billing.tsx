import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    ArrowDown,
    ArrowUp,
    Check,
    CircleHelp,
    CreditCard,
    Plus,
    RefreshCw,
    RotateCcw,
    Trash2,
    Wallet,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { PageHeader, Pill, StatCard, Toggle } from '@/components/gc/admin';
import InputError from '@/components/input-error';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { money, ORDER_STATUS } from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { PRODUCT_LABELS } from '@/lib/plus';
import { cn } from '@/lib/utils';
import type { PaymentBadge, PaymentOrderCard } from '@/types/billing';

type UserRef = { id: number; name: string; username: string };

type Product = {
    key: string;
    kind:
        | 'plus'
        | 'family'
        | 'gift'
        | 'promo'
        | 'phone'
        | 'studio'
        | 'clan'
        | 'dev'
        | 'balance'
        | 'household'
        | 'community'
        | 'cosmetic';
    promo: 'top' | 'highlight' | 'banner' | null;
    name: string;
    price: number;
    old_price: number | null;
    days: number;
    recurring: boolean;
    enabled: boolean;
    badge: string | null;
    position: number;
    custom: boolean;
};

type Rules = {
    renew_before_hours: number;
    retry_hours: number;
    retry_max: number;
    order_hours: number;
    card_renewals: boolean;
    offer_save_card: boolean;
    trial_days: number;
    badges: PaymentBadge[];
};

type GooglePaySettings = {
    enabled: boolean;
    environment: 'TEST' | 'PRODUCTION';
    merchant_id: string | null;
    merchant_name: string;
    gateway: string;
    gateway_merchant_id: string | null;
    ready: boolean;
};

type PlayHelp = {
    package: string;
    subscriptions: string[];
    subscriptions_on: boolean;
    items_on: boolean;
    phones_on: boolean;
    items: {
        key: string;
        kind: string;
        name: string;
        price: number;
        days: number;
    }[];
    phones: string[];
};

type Props = {
    play: PlayHelp;
    stats: {
        paid_month: number;
        orders_month: number;
        renewals: number;
        renewals_card: number;
        cards: number;
        legacy_balance: number;
    };
    monobank: boolean;
    orders: (PaymentOrderCard & { user: UserRef })[];
    payments: {
        id: number;
        product: string;
        amount: number;
        status: string;
        provider: string;
        user: UserRef | null;
        created_at: string;
    }[];
    balances: { id: number; name: string; username: string; balance: number }[];
    transactions: {
        id: number;
        amount: number;
        type: string;
        description: string;
        created_at: string;
        user: UserRef;
        by: string | null;
    }[];
    products: Product[];
    rules: Rules;
    google_pay: GooglePaySettings;
    webhook: string;
};

const button =
    'inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40';
const ghost =
    'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl gc-solid-2 px-3 text-xs font-semibold text-(--gc-text) transition hover:opacity-80 disabled:opacity-40';
const field =
    'h-11 w-full min-w-0 rounded-lg bg-(--gc-l2) px-3 text-sm text-(--gc-text)';
const productField = cn(field, 'bg-(--gc-l1)');

const KIND_LABELS = (): Record<Product['kind'], string> => ({
    plus: tr('GameCon+'),
    family: tr('Сім’я'),
    gift: tr('Подарунок'),
    promo: tr('Просування'),
    phone: tr('Номер'),
    household: tr('Домогосподарство'),
    studio: tr('Студія+'),
    clan: tr('Клан+'),
    dev: tr('Розробникам'),
    balance: tr('Поповнення балансу'),
    community: tr('Спільнота'),
    cosmetic: tr('Оформлення'),
});

const PROMO_LABELS = (): Record<string, string> => ({
    top: tr('Топ каталогу'),
    highlight: tr('Виділена картка'),
    banner: tr('Банер'),
});

const BADGE_LABELS: Record<PaymentBadge, string> = {
    visa: 'Visa',
    mastercard: 'Mastercard',
    maestro: 'Maestro',
    prostir: 'ПРОСТІР',
    apple_pay: 'Apple Pay',
    google_pay: 'Google Pay',
};

/** Адмінка білінгу: оплати карткою (monobank), тарифи й правила підписок, Google Pay, залишки старого балансу. */
export default function AdminBilling({
    stats,
    monobank,
    orders,
    payments,
    balances,
    transactions,
    products,
    rules,
    google_pay,
    webhook,
    play,
}: Props) {
    return (
        <>
            <Head title={tr('Білінг')} />
            <PageHeader
                title={tr('Білінг')}
                description={tr(
                    'Керуйте оплатами, поверненнями, тарифами й автопродовженням підписок.',
                )}
                actions={
                    <>
                        <PlayGuide play={play} />
                        <Link href="/admin/integrations" className={button}>
                            <CreditCard className="size-4" />
                            {monobank
                                ? tr('monobank підключено')
                                : tr('Підключити monobank')}
                        </Link>
                    </>
                }
            />

            {!monobank && (
                <p className="mb-3.5 rounded-2xl bg-amber-300/10 p-4 text-sm text-(--gc-text)">
                    {tr(
                        'Оплата карткою вимкнена: вставте токен еквайрингу monobank в Адмінка → Інтеграції → monobank.',
                    )}
                </p>
            )}

            <div className="mb-3.5 grid grid-cols-2 gap-3 xl:grid-cols-4">
                <StatCard
                    label={tr('Оплачено цього місяця')}
                    value={money(stats.paid_month)}
                    hint={tr('{n} оплат', { n: stats.orders_month })}
                    icon={Check}
                    tone="from-gc-mint to-gc-cyan"
                />
                <StatCard
                    label={tr('Автопродовжень')}
                    value={stats.renewals}
                    hint={tr('з карткою: {n}', { n: stats.renewals_card })}
                    icon={RefreshCw}
                    tone="from-gc-pink to-gc-purple"
                    delay={60}
                />
                <StatCard
                    label={tr('Збережених карток')}
                    value={stats.cards}
                    icon={CreditCard}
                    delay={120}
                />
                <StatCard
                    label={tr('Залишки старого балансу')}
                    value={money(stats.legacy_balance)}
                    icon={Wallet}
                    tone="from-amber-400 to-gc-coral"
                    delay={180}
                />
            </div>

            <OrdersList orders={orders} />

            <ProductsForm products={products} />

            <div className="my-5 grid gap-3.5 xl:grid-cols-2">
                <RulesForm rules={rules} />
                <GooglePayForm settings={google_pay} webhook={webhook} />
            </div>

            {(stats.legacy_balance > 0 ||
                payments.length > 0 ||
                transactions.length > 0) && (
                <LegacySection
                    balances={balances}
                    payments={payments}
                    transactions={transactions}
                />
            )}
        </>
    );
}

function OrdersList({ orders }: { orders: Props['orders'] }) {
    const labels = PRODUCT_LABELS();
    const tones: Record<string, 'green' | 'red' | 'blue' | 'default'> = {
        paid: 'green',
        refunded: 'blue',
        pending: 'default',
    };

    return (
        <section className="gc-solid mb-3.5 rounded-2xl p-3.5">
            <h2 className="font-display text-lg font-bold text-(--gc-text)">
                {tr('Оплати')}
            </h2>
            {orders.length === 0 ? (
                <p className="mt-3 text-sm text-(--gc-text-2)">
                    {tr('Поки немає.')}
                </p>
            ) : (
                <ul className="mt-3 divide-y divide-white/[0.06]">
                    {orders.map((o) => (
                        <li
                            key={o.id}
                            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm"
                        >
                            <code className="font-mono text-xs text-(--gc-text-2)">
                                {o.code}
                            </code>
                            <span className="min-w-0 grow basis-44 truncate text-(--gc-text)">
                                {labels[o.product] ?? o.product}
                                <Link
                                    href={`/${o.user.username}`}
                                    className="ml-1.5 text-(--gc-text-2) hover:underline"
                                >
                                    {o.user.name}
                                </Link>
                                {o.kind === 'renewal' && (
                                    <span className="ml-1.5 text-xs text-(--gc-text-2)">
                                        {tr('автопродовження')}
                                    </span>
                                )}
                            </span>
                            {o.masked_pan && (
                                <span className="font-mono text-xs text-(--gc-text-2)">
                                    {o.masked_pan}
                                </span>
                            )}
                            <span className="text-(--gc-text) tabular-nums">
                                {money(o.amount)}
                                {o.discount > 0 && (
                                    <span className="ml-1 text-xs text-(--gc-text-2)">
                                        (−{money(o.discount)})
                                    </span>
                                )}
                            </span>
                            <Pill tone={tones[o.status] ?? 'red'}>
                                {ORDER_STATUS()[o.status] ?? o.status}
                            </Pill>
                            {o.status === 'paid' && (
                                <button
                                    type="button"
                                    title={tr('Повернути кошти на картку')}
                                    className="-m-1 grid size-9 place-items-center rounded-lg text-(--gc-text-2) transition hover:text-(--gc-text)"
                                    onClick={() => {
                                        if (
                                            window.confirm(
                                                tr(
                                                    'Повернути {sum} на картку платника? Доступ і просування буде знято.',
                                                    { sum: money(o.amount) },
                                                ),
                                            )
                                        ) {
                                            router.post(
                                                `/admin/billing/orders/${o.id}/refund`,
                                                {},
                                                { preserveScroll: true },
                                            );
                                        }
                                    }}
                                >
                                    <RotateCcw className="size-4" />
                                </button>
                            )}
                            <span className="text-xs text-(--gc-text-2)">
                                {formatDate(o.paid_at ?? o.created_at)}
                            </span>
                            {o.failure && o.status !== 'paid' && (
                                <span className="w-full text-xs text-red-400/70">
                                    {o.failure}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

type ProductRow = Product & { isNew?: boolean };

/** Редактор тарифів: ціна, строк, назва, «стара» ціна, позначка, порядок, автопродовження, продаж; нові тарифи. */
function ProductsForm({ products }: { products: Product[] }) {
    const [rows, setRows] = useState<ProductRow[]>(products);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);

    const [query, setQuery] = useState('');
    const focusNew = useRef(false);
    const needle = query.trim().toLocaleLowerCase();
    const kinds = KIND_LABELS();
    const names = new Map(
        products.map((product) => [product.key, product.name]),
    );
    const visible = rows
        .map((row, i) => ({ row, i }))
        .filter(
            ({ row }) =>
                !needle ||
                row.isNew ||
                [row.key, names.get(row.key) ?? row.name, kinds[row.kind]].some(
                    (value) => value.toLocaleLowerCase().includes(needle),
                ),
        );
    const dirty = JSON.stringify(rows) !== JSON.stringify(products);

    const update = (index: number, patch: Partial<ProductRow>) =>
        setRows((list) =>
            list.map((row, i) => (i === index ? { ...row, ...patch } : row)),
        );
    const move = (index: number, delta: number) =>
        setRows((list) => {
            const next = [...list];
            const target = index + delta;
            if (target < 0 || target >= next.length) return list;
            [next[index], next[target]] = [next[target], next[index]];

            return next;
        });
    const add = () => {
        focusNew.current = true;
        setQuery('');
        setRows((list) => [
            ...list,
            {
                key: '',
                kind: 'plus',
                promo: null,
                name: '',
                price: 100,
                old_price: null,
                days: 30,
                recurring: true,
                enabled: true,
                badge: null,
                position: list.length,
                custom: true,
                isNew: true,
            },
        ]);
    };

    const save = (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        router.put(
            '/admin/billing/products',
            {
                products: rows.map((row) => ({
                    key: row.key.trim(),
                    kind: row.kind,
                    promo: row.kind === 'promo' ? (row.promo ?? 'top') : null,
                    name: row.name,
                    price: row.price,
                    old_price: row.old_price || null,
                    days: row.days,
                    recurring: row.recurring,
                    enabled: row.enabled,
                    badge: row.badge || null,
                })),
            },
            {
                preserveScroll: true,
                onError: (e) => {
                    setQuery('');
                    setErrors(e);
                },
                onSuccess: (page) => {
                    setRows(page.props.products as Product[]);
                    setErrors({});
                },
                onFinish: () => setSaving(false),
            },
        );
    };

    return (
        <form
            onSubmit={save}
            className="gc-solid @container min-w-0 rounded-2xl p-4 sm:p-5"
        >
            <div className="flex flex-wrap items-center gap-3">
                <h2 className="grow basis-40 font-display text-lg font-bold text-(--gc-text)">
                    {tr('Тарифи')}
                </h2>
                <button
                    type="button"
                    className={ghost}
                    disabled={saving}
                    onClick={add}
                >
                    <Plus className="size-4" />
                    {tr('Новий тариф')}
                </button>
                <button
                    type="submit"
                    className={button}
                    disabled={saving || !dirty}
                >
                    {tr('Зберегти тарифи')}
                </button>
            </div>
            <p className="mt-1 text-sm text-(--gc-text-2)">
                {tr(
                    'Ціни в гривнях. «Стара» ціна показується закресленою. Базові тарифи можна лише зняти з продажу; власні — видалити. Зміна ціни діє на нові оплати й наступні продовження.',
                )}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
                <input
                    type="search"
                    value={query}
                    aria-label={tr('Знайти тариф')}
                    placeholder={tr('Назва, ключ або тип тарифу')}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-11 min-w-0 flex-1 basis-56 rounded-xl bg-(--gc-l2) px-3 text-sm text-(--gc-text)"
                />
                <span
                    role="status"
                    className="text-sm text-(--gc-text-2) tabular-nums"
                >
                    {visible.length} / {rows.length}
                </span>
                {dirty && (
                    <button
                        type="button"
                        className={ghost}
                        disabled={saving}
                        onClick={() => {
                            setRows(products);
                            setErrors({});
                            setQuery('');
                        }}
                    >
                        {tr('Скасувати зміни')}
                    </button>
                )}
            </div>
            <InputError message={errors.products} />
            {visible.length === 0 && (
                <p className="py-6 text-center text-sm text-(--gc-text-2)">
                    {tr('Тарифів не знайдено')}
                </p>
            )}
            <fieldset disabled={saving} className="mt-4 min-w-0 space-y-3">
                {visible.map(({ row, i }) => (
                    <div
                        key={row.isNew ? `new-${i}` : row.key}
                        className={cn(
                            'grid grid-cols-2 gap-3 rounded-2xl bg-(--gc-l2) p-3 @lg:grid-cols-4 @4xl:grid-cols-[1fr_1.5fr_1fr_6rem_6rem_5rem_6rem] [&>label]:min-w-0',
                            !row.enabled && 'border-s-4 border-(--gc-text-2)',
                        )}
                    >
                        <label className="text-xs text-(--gc-text-2)">
                            {tr('Ключ')}
                            {row.isNew ? (
                                <input
                                    ref={(input) => {
                                        if (
                                            input &&
                                            focusNew.current &&
                                            i === rows.length - 1
                                        ) {
                                            focusNew.current = false;
                                            input.focus();
                                        }
                                    }}
                                    className={productField}
                                    value={row.key}
                                    onChange={(e) =>
                                        update(i, {
                                            key: e.target.value.toLowerCase(),
                                        })
                                    }
                                    placeholder="plus_quarter"
                                />
                            ) : (
                                <code className="block h-9 truncate py-2 font-mono text-(--gc-text-2)">
                                    {row.key}
                                </code>
                            )}
                        </label>
                        <label className="col-span-full row-start-1 text-xs text-(--gc-text-2) @lg:col-span-2 @lg:row-auto @4xl:col-span-1">
                            {tr('Назва')}
                            <input
                                className={productField}
                                value={row.name}
                                onChange={(e) =>
                                    update(i, { name: e.target.value })
                                }
                            />
                        </label>
                        <label className="text-xs text-(--gc-text-2)">
                            {tr('Тип')}
                            {row.isNew ? (
                                <select
                                    className={productField}
                                    value={row.kind}
                                    onChange={(e) =>
                                        update(i, {
                                            kind: e.target
                                                .value as Product['kind'],
                                            recurring:
                                                e.target.value === 'plus' ||
                                                e.target.value === 'family',
                                        })
                                    }
                                >
                                    {Object.entries(KIND_LABELS())
                                        // Для інших типів потрібні фіксовані ключі каталогу.
                                        .filter(([kind]) =>
                                            [
                                                'plus',
                                                'family',
                                                'gift',
                                                'promo',
                                            ].includes(kind),
                                        )
                                        .map(([key, label]) => (
                                            <option key={key} value={key}>
                                                {label}
                                            </option>
                                        ))}
                                </select>
                            ) : (
                                <span className="block min-h-9 py-2 wrap-anywhere text-(--gc-text-2)">
                                    {kinds[row.kind]}
                                    {row.promo &&
                                        ` · ${PROMO_LABELS()[row.promo]}`}
                                </span>
                            )}
                        </label>
                        <label className="text-xs text-(--gc-text-2)">
                            {tr('Ціна, ₴')}
                            <input
                                type="number"
                                min={1}
                                className={productField}
                                value={row.price}
                                onChange={(e) =>
                                    update(i, { price: Number(e.target.value) })
                                }
                            />
                        </label>
                        <label className="text-xs text-(--gc-text-2)">
                            {tr('Стара, ₴')}
                            <input
                                type="number"
                                min={0}
                                className={productField}
                                value={row.old_price ?? ''}
                                onChange={(e) =>
                                    update(i, {
                                        old_price: e.target.value
                                            ? Number(e.target.value)
                                            : null,
                                    })
                                }
                            />
                        </label>
                        <label className="text-xs text-(--gc-text-2)">
                            {tr('Днів')}
                            <input
                                type="number"
                                min={1}
                                className={productField}
                                value={row.days}
                                onChange={(e) =>
                                    update(i, { days: Number(e.target.value) })
                                }
                            />
                        </label>
                        <label className="text-xs text-(--gc-text-2)">
                            {tr('Позначка')}
                            <input
                                className={productField}
                                value={row.badge ?? ''}
                                onChange={(e) =>
                                    update(i, { badge: e.target.value })
                                }
                                placeholder={tr('−28%')}
                            />
                        </label>
                        <div className="col-span-full flex flex-wrap items-center gap-3">
                            {row.isNew && row.kind === 'promo' && (
                                <select
                                    className={cn(productField, 'w-auto')}
                                    value={row.promo ?? 'top'}
                                    onChange={(e) =>
                                        update(i, {
                                            promo: e.target
                                                .value as Product['promo'],
                                        })
                                    }
                                    aria-label={tr('Вид просування')}
                                >
                                    {Object.entries(PROMO_LABELS()).map(
                                        ([key, label]) => (
                                            <option key={key} value={key}>
                                                {label}
                                            </option>
                                        ),
                                    )}
                                </select>
                            )}
                            {(row.kind === 'plus' || row.kind === 'family') && (
                                <span className="flex items-center gap-1.5 text-xs text-(--gc-text-2)">
                                    <Toggle
                                        checked={row.recurring}
                                        onChange={(v) =>
                                            update(i, { recurring: v })
                                        }
                                        label={tr('Автопродовження')}
                                    />
                                    {tr('Підписка')}
                                </span>
                            )}
                            <span className="flex items-center gap-1.5 text-xs text-(--gc-text-2)">
                                <Toggle
                                    checked={row.enabled}
                                    onChange={(v) => update(i, { enabled: v })}
                                    label={tr('У продажу')}
                                />
                                {tr('У продажу')}
                            </span>
                            <span className="ml-auto flex items-center">
                                <button
                                    type="button"
                                    className="rounded-lg p-3 text-(--gc-text-2) hover:text-(--gc-text) disabled:opacity-30"
                                    disabled={Boolean(needle) || i === 0}
                                    onClick={() => move(i, -1)}
                                    aria-label={tr('Вище')}
                                >
                                    <ArrowUp className="size-4" />
                                </button>
                                <button
                                    type="button"
                                    className="rounded-lg p-3 text-(--gc-text-2) hover:text-(--gc-text) disabled:opacity-30"
                                    disabled={
                                        Boolean(needle) || i === rows.length - 1
                                    }
                                    onClick={() => move(i, 1)}
                                    aria-label={tr('Нижче')}
                                >
                                    <ArrowDown className="size-4" />
                                </button>
                                {row.custom && (
                                    <button
                                        type="button"
                                        className="rounded-lg p-3 text-(--gc-text-2) hover:text-red-400 disabled:opacity-30"
                                        onClick={() =>
                                            setRows((list) =>
                                                list.filter((_, j) => j !== i),
                                            )
                                        }
                                        aria-label={tr('Видалити тариф')}
                                    >
                                        <Trash2 className="size-4" />
                                    </button>
                                )}
                            </span>
                        </div>
                        {Object.entries(errors)
                            .filter(([key]) => key.startsWith(`products.${i}.`))
                            .map(([key, message]) => (
                                <p
                                    key={key}
                                    className="text-xs text-red-400 sm:col-span-full"
                                >
                                    {message}
                                </p>
                            ))}
                    </div>
                ))}
            </fieldset>
        </form>
    );
}

function NumberField({
    label,
    hint,
    value,
    onChange,
    max,
    min = 1,
}: {
    label: string;
    hint?: string;
    value: number;
    onChange: (value: number) => void;
    max: number;
    min?: number;
}) {
    return (
        <label className="block text-sm text-(--gc-text)">
            {label}
            <input
                type="number"
                min={min}
                max={max}
                className={cn(field, 'mt-1')}
                value={value}
                onChange={(e) => onChange(Number(e.target.value))}
            />
            {hint && <span className="text-xs text-(--gc-text-2)">{hint}</span>}
        </label>
    );
}

function RulesForm({ rules }: { rules: Rules }) {
    const form = useForm<Rules>(rules);
    const toggleBadge = (key: PaymentBadge) =>
        form.setData(
            'badges',
            form.data.badges.includes(key)
                ? form.data.badges.filter((b) => b !== key)
                : [...form.data.badges, key],
        );

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                form.put('/admin/billing/rules', { preserveScroll: true });
            }}
            className="gc-solid space-y-3 rounded-2xl p-3.5"
        >
            <h2 className="font-display text-lg font-bold text-(--gc-text)">
                {tr('Правила підписок')}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
                <NumberField
                    label={tr('Продовжувати за, год')}
                    hint={tr('до кінця періоду')}
                    value={form.data.renew_before_hours}
                    onChange={(v) => form.setData('renew_before_hours', v)}
                    max={168}
                />
                <NumberField
                    label={tr('Повтор через, год')}
                    hint={tr('після невдалої оплати')}
                    value={form.data.retry_hours}
                    onChange={(v) => form.setData('retry_hours', v)}
                    max={168}
                />
                <NumberField
                    label={tr('Спроб продовження')}
                    value={form.data.retry_max}
                    onChange={(v) => form.setData('retry_max', v)}
                    max={10}
                />
                <NumberField
                    label={tr('Час на оплату, год')}
                    hint={tr('потім замовлення скасовується')}
                    value={form.data.order_hours}
                    onChange={(v) => form.setData('order_hours', v)}
                    max={72}
                />
                <NumberField
                    label={tr('Пробний період, днів')}
                    hint={tr('один раз на акаунт; 0 — вимкнено')}
                    value={form.data.trial_days}
                    onChange={(v) => form.setData('trial_days', v)}
                    min={0}
                    max={30}
                />
            </div>
            <label className="flex items-center gap-3 text-sm text-(--gc-text)">
                <Toggle
                    checked={form.data.card_renewals}
                    onChange={(v) => form.setData('card_renewals', v)}
                />
                {tr('Автопродовження збереженою карткою')}
            </label>
            <label className="flex items-center gap-3 text-sm text-(--gc-text)">
                <Toggle
                    checked={form.data.offer_save_card}
                    onChange={(v) => form.setData('offer_save_card', v)}
                />
                {tr('Пропонувати зберегти картку під час оплати')}
            </label>
            <div>
                <p className="text-sm text-(--gc-text)">
                    {tr('Значки оплати внизу сайту')}
                </p>
                <p className="text-xs text-(--gc-text-2)">
                    {tr(
                        'Виберіть способи оплати, які підтримує ваш договір еквайрингу.',
                    )}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    {(Object.keys(BADGE_LABELS) as PaymentBadge[]).map(
                        (key) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={form.data.badges.includes(key)}
                                onClick={() => toggleBadge(key)}
                                className={cn(
                                    'min-h-10 rounded-xl px-3 py-2 text-sm transition',
                                    form.data.badges.includes(key)
                                        ? 'bg-primary text-primary-foreground'
                                        : 'text-(--gc-text-2) hover:text-(--gc-text)',
                                )}
                            >
                                {BADGE_LABELS[key]}
                            </button>
                        ),
                    )}
                </div>
            </div>
            <InputError
                message={Object.values(form.errors)[0] as string | undefined}
            />
            <button type="submit" className={button} disabled={form.processing}>
                {tr('Зберегти правила')}
            </button>
        </form>
    );
}

function GooglePayForm({
    settings,
    webhook,
}: {
    settings: GooglePaySettings;
    webhook: string;
}) {
    const form = useForm({
        enabled: settings.enabled,
        environment: settings.environment,
        merchant_id: settings.merchant_id ?? '',
        merchant_name: settings.merchant_name,
        gateway: settings.gateway,
        gateway_merchant_id: settings.gateway_merchant_id ?? '',
    });

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                form.put('/admin/billing/google-pay', { preserveScroll: true });
            }}
            className="gc-solid space-y-3 rounded-2xl p-3.5"
        >
            <div className="flex items-center gap-3">
                <h2 className="grow basis-40 font-display text-lg font-bold text-(--gc-text)">
                    Google Pay
                </h2>
                <Pill tone={settings.ready ? 'green' : 'default'}>
                    {settings.ready ? tr('Працює') : tr('Не налаштовано')}
                </Pill>
            </div>
            <p className="text-sm text-(--gc-text-2)">
                {tr(
                    'На сторінці оплати monobank Google Pay і Apple Pay працюють і без цього. Тут — власна кнопка Google Pay у вікні оплати: потрібні Merchant ID з Google Pay & Wallet Console і gatewayMerchantId від monobank.',
                )}
            </p>
            <label className="flex items-center gap-3 text-sm text-(--gc-text)">
                <Toggle
                    checked={form.data.enabled}
                    onChange={(v) => form.setData('enabled', v)}
                />
                {tr('Показувати кнопку Google Pay')}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm text-(--gc-text)">
                    {tr('Середовище')}
                    <select
                        className={cn(field, 'mt-1')}
                        value={form.data.environment}
                        onChange={(e) =>
                            form.setData(
                                'environment',
                                e.target.value as 'TEST' | 'PRODUCTION',
                            )
                        }
                    >
                        <option value="TEST">TEST</option>
                        <option value="PRODUCTION">PRODUCTION</option>
                    </select>
                </label>
                <label className="text-sm text-(--gc-text)">
                    {tr('Назва продавця')}
                    <Input
                        className="mt-1"
                        value={form.data.merchant_name}
                        onChange={(e) =>
                            form.setData('merchant_name', e.target.value)
                        }
                    />
                </label>
                <label className="text-sm text-(--gc-text)">
                    Merchant ID (Google)
                    <Input
                        className="mt-1"
                        value={form.data.merchant_id}
                        onChange={(e) =>
                            form.setData('merchant_id', e.target.value)
                        }
                        placeholder="BCR2DN…"
                    />
                </label>
                <label className="text-sm text-(--gc-text)">
                    gatewayMerchantId (monobank)
                    <Input
                        className="mt-1"
                        value={form.data.gateway_merchant_id}
                        onChange={(e) =>
                            form.setData('gateway_merchant_id', e.target.value)
                        }
                    />
                </label>
            </div>
            <InputError
                message={Object.values(form.errors)[0] as string | undefined}
            />
            <button type="submit" className={button} disabled={form.processing}>
                {tr('Зберегти')}
            </button>
            <p className="pt-3 text-xs text-(--gc-text-2)">
                {tr('Адреса вебхука monobank (підставляється автоматично):')}{' '}
                <code className="font-mono break-all text-(--gc-text-2)">
                    {webhook}
                </code>
            </p>
        </form>
    );
}

function LegacySection({
    balances,
    payments,
    transactions,
}: {
    balances: Props['balances'];
    payments: Props['payments'];
    transactions: Props['transactions'];
}) {
    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <h2 className="font-display text-lg font-bold text-(--gc-text)">
                {tr('Старий баланс')}
            </h2>
            <p className="mt-1 text-sm text-(--gc-text-2)">
                {tr(
                    'Поповнення рахунку вимкнено. Залишки автоматично зараховуються в ціну наступної оплати людини; їх можна скоригувати вручну.',
                )}
            </p>
            <div className="mt-4 grid gap-3.5 xl:grid-cols-2">
                <div>
                    <AdjustForm />
                    {balances.length > 0 && (
                        <ul className="mt-4 divide-y divide-white/[0.06]">
                            {balances.map((u) => (
                                <li
                                    key={u.id}
                                    className="flex items-center gap-3 py-2 text-sm"
                                >
                                    <Link
                                        href={`/${u.username}`}
                                        className="min-w-0 flex-1 truncate text-(--gc-text) hover:underline"
                                    >
                                        {u.name}
                                    </Link>
                                    <span className="text-(--gc-text) tabular-nums">
                                        {money(u.balance)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <div>
                    <h3 className="text-sm font-semibold text-(--gc-text)">
                        {tr('Покупки з балансу')}
                    </h3>
                    <ul className="mt-2 divide-y divide-white/[0.06]">
                        {payments.map((p) => (
                            <li
                                key={p.id}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
                            >
                                <span className="min-w-0 grow basis-48 text-(--gc-text)">
                                    {PRODUCT_LABELS()[p.product] ?? p.product}
                                    {p.user && (
                                        <span className="ml-1.5 text-(--gc-text-2)">
                                            {p.user.name}
                                        </span>
                                    )}
                                </span>
                                <span className="text-(--gc-text) tabular-nums">
                                    {money(p.amount)}
                                </span>
                                {p.status === 'refunded' ? (
                                    <Pill tone="red">{tr('Повернено')}</Pill>
                                ) : (
                                    <button
                                        type="button"
                                        title={tr('Повернути на баланс')}
                                        className="-m-1 grid size-9 place-items-center rounded-lg text-(--gc-text-2) transition hover:text-(--gc-text)"
                                        onClick={() => {
                                            if (
                                                window.confirm(
                                                    tr(
                                                        'Повернути покупку на баланс? Доступ і просування буде знято.',
                                                    ),
                                                )
                                            ) {
                                                router.post(
                                                    `/admin/billing/payments/${p.id}/refund`,
                                                    {},
                                                    { preserveScroll: true },
                                                );
                                            }
                                        }}
                                    >
                                        <RotateCcw className="size-4" />
                                    </button>
                                )}
                                <span className="text-xs text-(--gc-text-2)">
                                    {formatDate(p.created_at)}
                                </span>
                            </li>
                        ))}
                        {payments.length === 0 && (
                            <li className="py-2 text-sm text-(--gc-text-2)">
                                {tr('Поки немає.')}
                            </li>
                        )}
                    </ul>
                    {transactions.length > 0 && (
                        <>
                            <h3 className="mt-3.5 text-sm font-semibold text-(--gc-text)">
                                {tr('Корекції й повернення')}
                            </h3>
                            <ul className="mt-2 divide-y divide-white/[0.06]">
                                {transactions.map((t) => (
                                    <li
                                        key={t.id}
                                        className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-xs"
                                    >
                                        <span className="min-w-0 grow basis-48 text-(--gc-text)">
                                            {t.user.name} ·{' '}
                                            {formatText(t.description)}
                                        </span>
                                        <span
                                            className={cn(
                                                'tabular-nums',
                                                t.amount > 0
                                                    ? 'text-(--gc-text)'
                                                    : 'text-red-400',
                                            )}
                                        >
                                            {t.amount > 0 ? '+' : ''}
                                            {money(t.amount)}
                                        </span>
                                        <span className="text-(--gc-text-2)">
                                            {t.by ?? ''}{' '}
                                            {formatDate(t.created_at)}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}

function AdjustForm() {
    const form = useForm({ username: '', amount: '', reason: '' });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.post('/admin/billing/adjust', {
            preserveScroll: true,
            onSuccess: () => form.reset(),
        });
    };

    return (
        <form onSubmit={submit} className="space-y-2">
            <h3 className="text-sm font-semibold text-(--gc-text)">
                {tr('Корекція залишку')}
            </h3>
            <Input
                value={form.data.username}
                onChange={(e) => form.setData('username', e.target.value)}
                placeholder={tr('Нік, напр. @olena')}
            />
            <InputError message={form.errors.username} />
            <div className="grid grid-cols-[120px_1fr] gap-2">
                <Input
                    type="number"
                    step="0.01"
                    value={form.data.amount}
                    onChange={(e) => form.setData('amount', e.target.value)}
                    placeholder="±₴"
                    aria-label={tr('Сума, ₴')}
                />
                <Input
                    value={form.data.reason}
                    onChange={(e) => form.setData('reason', e.target.value)}
                    placeholder={tr('Причина')}
                />
            </div>
            <InputError message={form.errors.amount ?? form.errors.reason} />
            <button type="submit" className={ghost} disabled={form.processing}>
                {tr('Застосувати')}
            </button>
        </form>
    );
}

/** Кнопка-довідка для адміна: як додати платний товар у Google Play, щоб його купували в застосунку. */
function PlayGuide({ play }: { play: PlayHelp }) {
    const code =
        'rounded bg-(--gc-l2) px-1.5 py-0.5 font-mono text-[12px] text-(--gc-text)';
    const steps: { title: string; body: React.ReactNode }[] = [
        {
            title: tr('Підготуйте товар на сайті'),
            body: tr(
                'Адмінка → Білінг → Товари: товар має бути ввімкнений. Його ключ (напр. studio_month) — це і є ID товару в Google Play. Ціну на сайті Google не бере: у версії з Google Play діє ціна з Play Console.',
            ),
        },
        {
            title: tr('Створіть товар у Play Console'),
            body: (
                <>
                    {tr(
                        'Play Console → застосунок {package} → Монетизація → Продукти → Разові продукти → «Створити продукт». ID продукту — точно як ключ нижче (змінити його потім не можна). Назва й опис — українською, ціна — у гривнях; Google сам перерахує для інших країн.',
                        { package: play.package },
                    )}
                </>
            ),
        },
        {
            title: tr('Активуйте товар'),
            body: tr(
                'Збережіть і натисніть «Активувати». Новий товар з’являється в застосунку протягом кількох годин.',
            ),
        },
        {
            title: tr('GameCon+ — підпискою'),
            body: (
                <>
                    {tr(
                        'Монетизація → Підписки: ID підписки {ids}, базові плани monthly і yearly. Разовими товарами GameCon+ не створюйте.',
                        { ids: play.subscriptions.join(', ') },
                    )}
                </>
            ),
        },
        {
            title: tr('Увімкніть продаж'),
            body: tr(
                'Адмінка → Інтеграції → Google Play: «Продавати GameCon+», «Продавати разові товари», «Продавати номери». Там же — ключ сервісного акаунта й перевірка зв’язку.',
            ),
        },
        {
            title: tr('Перевірте покупку'),
            body: tr(
                'Play Console → Налаштування → Тестування ліцензій: додайте свою пошту. Встановіть застосунок з Google Play (внутрішнє тестування) і купіть товар — гроші не спишуться. Покупка з’явиться в журналі білінгу, товар підключиться сам.',
            ),
        },
    ];

    return (
        <Dialog>
            <DialogTrigger asChild>
                <button type="button" className={button}>
                    <CircleHelp className="size-4" />
                    {tr('Як додати товар у Google Play')}
                </button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
                <DialogTitle>{tr('Товар у Google Play')}</DialogTitle>
                <DialogDescription>
                    {tr(
                        'У версії з Google Play покупки проходять через Google Play Billing. Сервер перевіряє кожну покупку в Google і видає товар.',
                    )}
                </DialogDescription>
                <ol className="mt-2 grid gap-3">
                    {steps.map((step, i) => (
                        <li key={step.title} className="flex gap-3">
                            <span className="bg-gc-accent/20 text-gc-accent grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold">
                                {i + 1}
                            </span>
                            <div className="text-sm">
                                <p className="font-semibold text-(--gc-text)">
                                    {step.title}
                                </p>
                                <p className="mt-0.5 text-(--gc-text-2)">
                                    {step.body}
                                </p>
                            </div>
                        </li>
                    ))}
                </ol>
                <div className="mt-3 grid gap-2 text-sm">
                    <p className="font-semibold text-(--gc-text)">
                        {tr('Разові товари для Play Console')}{' '}
                        <Pill tone={play.items_on ? 'green' : 'default'}>
                            {play.items_on
                                ? tr('продаж увімкнено')
                                : tr('вимкнено')}
                        </Pill>
                    </p>
                    <ul className="grid gap-1.5">
                        {play.items.map((item) => (
                            <li
                                key={item.key}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--gc-l2) px-3 py-2"
                            >
                                <span className="text-(--gc-text)">
                                    {item.name}
                                </span>
                                <span className="flex items-center gap-2">
                                    <code className={code}>{item.key}</code>
                                    <span className="text-(--gc-text-2)">
                                        {tr('{n} ₴ на сайті', {
                                            n: item.price,
                                        })}
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-1 font-semibold text-(--gc-text)">
                        {tr('Номери телефону')}{' '}
                        <Pill tone={play.phones_on ? 'green' : 'default'}>
                            {play.phones_on
                                ? tr('продаж увімкнено')
                                : tr('вимкнено')}
                        </Pill>
                    </p>
                    <p className="flex flex-wrap gap-1.5">
                        {play.phones.map((id) => (
                            <code key={id} className={code}>
                                {id}
                            </code>
                        ))}
                    </p>
                    <p className="mt-1 font-semibold text-(--gc-text)">
                        {tr('Підписка GameCon+')}{' '}
                        <Pill
                            tone={play.subscriptions_on ? 'green' : 'default'}
                        >
                            {play.subscriptions_on
                                ? tr('продаж увімкнено')
                                : tr('вимкнено')}
                        </Pill>
                    </p>
                    <p className="flex flex-wrap gap-1.5">
                        {play.subscriptions.map((id) => (
                            <code key={id} className={code}>
                                {id}
                            </code>
                        ))}
                    </p>
                </div>
            </DialogContent>
        </Dialog>
    );
}
