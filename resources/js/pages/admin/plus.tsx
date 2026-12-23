import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    CreditCard,
    Crown,
    Sparkles,
    Ticket,
    Trash2,
    UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { PageHeader, Pill, StatCard, Toggle } from '@/components/gc/admin';
import InputError from '@/components/input-error';

import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { money } from '@/lib/billing';
import { PRODUCT_LABELS } from '@/lib/plus';
import { cn } from '@/lib/utils';

type Props = {
    stats: {
        users: number;
        families: number;
        renewals: number;
        payments_month: number;
    };
    grants: {
        id: number;
        source: string;
        note: string | null;
        starts_at: string;
        ends_at: string;
        by: string | null;
        owner: { kind: string; name: string; href: string } | null;
    }[];
    payments: {
        id: number;
        product: string;
        amount: number;
        currency: string;
        status: string;
        user: { name: string; username: string } | null;
        created_at: string;
    }[];
    codes: {
        id: number;
        code: string;
        days: number;
        type: PromoType;
        summary: string;
        new_only: boolean;
        products: string[] | null;
        note: string | null;
        uses: number;
        max_uses: number;
        expires_at: string | null;
        usable: boolean;
    }[];
    trialKeys: string[];
    products: { key: string; name: string; kind: string }[];
};

type PromoType = 'days' | 'discount' | 'first_payment' | 'trial';

const PROMO_TYPES = (): Record<PromoType, { label: string; hint: string }> => ({
    days: {
        label: tr('Дні GameCon+'),
        hint: tr('Одразу дає GameCon+ на вказану кількість днів.'),
    },
    discount: {
        label: tr('Знижка на підписку'),
        hint: tr(
            'Відсоток або сума з кожної оплати — на вказану кількість оплат (порожньо — на всі, поки діє автопродовження).',
        ),
    },
    first_payment: {
        label: tr('Знижка на перший платіж'),
        hint: tr('Діє лише на одну, найближчу оплату.'),
    },
    trial: {
        label: tr('Безкоштовний період'),
        hint: tr(
            'Місяці або дні безкоштовно, після них — автопродовження обраного тарифу збереженою карткою.',
        ),
    },
});

const SOURCES = (): Record<string, string> => ({
    purchase: tr('Покупка'),
    renewal: tr('Автопродовження'),
    subscription: tr('Google Play'),
    gift: tr('Подарунок'),
    code: tr('Промокод'),
    admin: tr('Видано вручну'),
});

const button =
    'inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-40';

export default function AdminPlus({
    stats,
    grants,
    payments,
    codes,
    products,
    trialKeys,
}: Props) {
    const [search, setSearch] = useState('');
    const needle = search.trim().toLocaleLowerCase();
    const filteredCodes = codes.filter(
        (c) =>
            !needle ||
            [c.code, c.note, c.summary].some((value) =>
                value?.toLocaleLowerCase().includes(needle),
            ),
    );
    const grant = useForm({ username: '', days: '30', note: '' });

    const submitGrant = (event: FormEvent) => {
        event.preventDefault();
        grant.post('/admin/plus/grants', {
            preserveScroll: true,
            onSuccess: () => grant.reset('username', 'note'),
        });
    };

    return (
        <>
            <Head title="GameCon+" />
            <PageHeader
                title="GameCon+"
                description={tr(
                    'Хто з GameCon+, ручна видача й промокоди. Оплати, тарифи й підписки — у розділі «Білінг».',
                )}
                actions={
                    <Link href="/admin/billing" className={button}>
                        {tr('Білінг')}
                    </Link>
                }
            />

            <div className="mb-3.5 grid grid-cols-2 gap-3 xl:grid-cols-4">
                <StatCard
                    label={tr('Людей з GameCon+')}
                    value={stats.users}
                    icon={Sparkles}
                />
                <StatCard
                    label={tr('Сімей з GameCon+')}
                    value={stats.families}
                    icon={Crown}
                    tone="from-amber-400 to-gc-coral"
                    delay={60}
                />
                <StatCard
                    label={tr('Автопродовжень')}
                    value={stats.renewals}
                    icon={UsersRound}
                    tone="from-gc-mint to-gc-cyan"
                    delay={120}
                />
                <StatCard
                    label={tr('Оплат цього місяця')}
                    value={stats.payments_month}
                    icon={CreditCard}
                    tone="from-gc-pink to-gc-purple"
                    delay={180}
                />
            </div>

            <div className="mb-3.5 grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <form
                    onSubmit={submitGrant}
                    className="gc-solid @container min-w-0 space-y-4 rounded-2xl p-4 sm:p-5"
                >
                    <h2 className="font-display text-lg font-bold text-(--gc-text)">
                        {tr('Видати GameCon+')}
                    </h2>
                    <p className="text-sm text-(--gc-text-2)">
                        {tr(
                            'Наприклад, за допомогу проєкту. Дні додаються після вже наявних.',
                        )}
                    </p>
                    <input
                        className={control}
                        aria-label={tr('Нік')}
                        value={grant.data.username}
                        onChange={(e) =>
                            grant.setData('username', e.target.value)
                        }
                        placeholder={tr('Нік, напр. @olena')}
                    />
                    <InputError message={grant.errors.username} />
                    <div className="grid gap-3 sm:grid-cols-[110px_1fr]">
                        <label className={field}>
                            {tr('Днів')}
                            <input
                                className={control}
                                type="number"
                                min={1}
                                max={3650}
                                value={grant.data.days}
                                onChange={(e) =>
                                    grant.setData('days', e.target.value)
                                }
                                aria-label={tr('Днів')}
                            />
                        </label>
                        <label className={field}>
                            {tr('Примітка')}
                            <input
                                className={control}
                                aria-label={tr('Примітка')}
                                value={grant.data.note}
                                onChange={(e) =>
                                    grant.setData('note', e.target.value)
                                }
                                placeholder={tr('Примітка (необов’язково)')}
                            />
                        </label>
                    </div>
                    <InputError
                        message={grant.errors.days ?? grant.errors.note}
                    />
                    <button
                        type="submit"
                        className={button}
                        disabled={grant.processing}
                    >
                        {tr('Видати')}
                    </button>
                </form>

                <PromoForm products={products} trialKeys={trialKeys} />
            </div>

            <section className="gc-solid mb-3.5 rounded-2xl p-3.5">
                <h2 className="font-display text-lg font-bold text-(--gc-text)">
                    {tr('Чинні періоди')}
                </h2>
                {grants.length === 0 ? (
                    <p className="mt-3 text-sm text-(--gc-text-2)">
                        {tr('Поки нікого.')}
                    </p>
                ) : (
                    <ul className="mt-3 divide-y divide-(--gc-l2)">
                        {grants.map((g) => (
                            <li
                                key={g.id}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm"
                            >
                                {g.owner ? (
                                    <Link
                                        href={g.owner.href}
                                        className="font-medium text-(--gc-text) hover:underline"
                                    >
                                        {g.owner.name}
                                    </Link>
                                ) : (
                                    <span className="text-(--gc-text-2)">
                                        {tr('Видалено')}
                                    </span>
                                )}
                                {g.owner?.kind === 'family' && (
                                    <Pill tone="gold">{tr('Сім’я')}</Pill>
                                )}
                                <Pill
                                    tone={
                                        g.source === 'subscription'
                                            ? 'green'
                                            : 'violet'
                                    }
                                >
                                    {SOURCES()[g.source] ?? g.source}
                                </Pill>
                                {g.note && (
                                    <span className="text-xs text-(--gc-text-2)">
                                        {formatText(g.note)}
                                    </span>
                                )}
                                <span className="ml-auto text-xs text-(--gc-text-2)">
                                    {tr('до {date}', {
                                        date: formatDate(g.ends_at),
                                    })}
                                </span>
                                {g.source !== 'subscription' && (
                                    <button
                                        type="button"
                                        title={tr('Зняти')}
                                        className="-m-1 grid size-9 place-items-center rounded-lg text-(--gc-text-2) transition hover:text-red-400"
                                        onClick={() => {
                                            if (
                                                window.confirm(
                                                    tr(
                                                        'Зняти цей період GameCon+?',
                                                    ),
                                                )
                                            ) {
                                                router.delete(
                                                    `/admin/plus/grants/${g.id}`,
                                                    { preserveScroll: true },
                                                );
                                            }
                                        }}
                                    >
                                        <Trash2 className="size-4" />
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <div className="grid gap-3.5 xl:grid-cols-2">
                <section className="gc-solid rounded-2xl p-3.5">
                    <h2 className="font-display text-lg font-bold text-(--gc-text)">
                        {tr('Промокоди')}
                    </h2>
                    <input
                        className={cn(control, 'mt-3')}
                        type="search"
                        aria-label={tr('Знайти промокод')}
                        placeholder={tr('Код, нотатка або опис')}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                    <ul className="mt-3 divide-y divide-(--gc-l2)">
                        {filteredCodes.map((c) => (
                            <li
                                key={c.id}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm"
                            >
                                <code className="font-mono wrap-anywhere text-(--gc-text)">
                                    {c.code}
                                </code>
                                <span className="text-xs text-(--gc-text-2)">
                                    {c.summary}
                                </span>
                                <span className="text-xs text-(--gc-text-2) tabular-nums">
                                    {c.uses}/{c.max_uses}
                                </span>
                                {c.new_only && (
                                    <Pill tone="violet">{tr('лише нові')}</Pill>
                                )}
                                {!c.usable && <Pill>{tr('Неактивний')}</Pill>}
                                {(c.note || c.products) && (
                                    <span className="w-full text-xs text-(--gc-text-2)">
                                        {[
                                            c.products
                                                ?.map(
                                                    (key) =>
                                                        products.find(
                                                            (p) =>
                                                                p.key === key,
                                                        )?.name ?? key,
                                                )
                                                .join(', '),
                                            c.note,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </span>
                                )}
                                {c.expires_at && (
                                    <span className="text-xs text-(--gc-text-2)">
                                        {tr('до {date}', {
                                            date: formatDate(c.expires_at),
                                        })}
                                    </span>
                                )}
                                <button
                                    type="button"
                                    title={tr('Видалити')}
                                    className="-my-1 -mr-1 ml-auto grid size-9 place-items-center rounded-lg text-(--gc-text-2) transition hover:text-red-400"
                                    onClick={() =>
                                        router.delete(
                                            `/admin/plus/codes/${c.id}`,
                                            { preserveScroll: true },
                                        )
                                    }
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </li>
                        ))}
                        {filteredCodes.length === 0 && (
                            <li className="py-2.5 text-sm text-(--gc-text-2)">
                                {tr('Поки немає.')}
                            </li>
                        )}
                    </ul>
                </section>

                <section className="gc-solid rounded-2xl p-3.5">
                    <h2 className="font-display text-lg font-bold text-(--gc-text)">
                        {tr('Останні оплати')}
                    </h2>
                    <ul className="mt-3 divide-y divide-(--gc-l2)">
                        {payments.map((p) => (
                            <li
                                key={p.id}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm"
                            >
                                <span className="min-w-0 flex-1 text-(--gc-text)">
                                    {PRODUCT_LABELS()[p.product] ?? p.product}
                                    {p.user && (
                                        <Link
                                            href={`/${p.user.username}`}
                                            className="ml-1.5 text-(--gc-text-2) hover:underline"
                                        >
                                            {p.user.name}
                                        </Link>
                                    )}
                                </span>
                                <span className="text-(--gc-text) tabular-nums">
                                    {money(p.amount)}
                                </span>
                                {p.status === 'refunded' && (
                                    <Pill tone="red">{tr('Повернено')}</Pill>
                                )}
                                <span className="text-xs text-(--gc-text-2)">
                                    {formatDate(p.created_at)}
                                </span>
                            </li>
                        ))}
                        {payments.length === 0 && (
                            <li className="py-2.5 text-sm text-(--gc-text-2)">
                                {tr('Поки немає.')}
                            </li>
                        )}
                    </ul>
                </section>
            </div>
        </>
    );
}

const control =
    'block w-full min-w-0 h-11 rounded-xl bg-(--gc-l2) text-(--gc-text) px-3 text-sm placeholder:text-(--gc-text-2) focus-visible:outline-2 focus-visible:outline-primary';
const field = 'block min-w-0 space-y-1 text-xs font-medium text-(--gc-text-2)';

/** Новий промокод: тип (дні / знижка на підписку / на перший платіж / безкоштовний період) і обмеження. */
/** Групи платних функцій для вибору в промокоді. */
const PRODUCT_GROUPS = (): { kind: string; title: string }[] => [
    { kind: 'plus', title: tr('GameCon+') },
    { kind: 'family', title: tr('GameCon+ для сім’ї') },
    { kind: 'gift', title: tr('Подарунок GameCon+') },
    { kind: 'promo', title: tr('Просування сервера') },
    { kind: 'phone', title: tr('Номери +777') },
];

function PromoForm({
    products,
    trialKeys,
}: Pick<Props, 'products' | 'trialKeys'>) {
    const [duration, setDuration] = useState<'days' | 'months'>('months');
    const initial = {
        code: '',
        type: 'days' as PromoType,
        days: '30',
        months: '1',
        unit: 'percent' as 'percent' | 'amount',
        percent: '20',
        amount_off: '',
        payments: '',
        products: [] as string[],
        new_only: false,
        max_uses: '100',
        expires_at: '',
        note: '',
    };
    const form = useForm(initial);
    const type = form.data.type;
    const isDiscount = type === 'discount' || type === 'first_payment';
    const choices = products.filter((p) =>
        type === 'trial'
            ? trialKeys.includes(p.key)
            : type === 'days'
              ? false
              : PRODUCT_GROUPS().some((group) => group.kind === p.kind),
    );
    const groups = PRODUCT_GROUPS()
        .map((g) => ({
            ...g,
            items: choices.filter((p) => p.kind === g.kind),
        }))
        .filter((g) => g.items.length > 0);
    const toggleGroup = (keys: string[], on: boolean) =>
        form.setData(
            'products',
            on
                ? Array.from(new Set([...form.data.products, ...keys]))
                : form.data.products.filter((k) => !keys.includes(k)),
        );

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            code: data.code,
            type: data.type,
            days:
                data.type === 'days' ||
                (data.type === 'trial' && duration === 'days')
                    ? data.days
                    : null,
            months:
                data.type === 'trial' && duration === 'months'
                    ? data.months
                    : null,
            percent:
                isDiscount && data.unit === 'percent' ? data.percent : null,
            amount_off:
                isDiscount && data.unit === 'amount' ? data.amount_off : null,
            payments: data.type === 'discount' ? data.payments || null : null,
            products: data.type === 'days' ? [] : data.products,
            new_only: data.new_only,
            max_uses: data.max_uses,
            expires_at: data.expires_at || null,
            note: data.note || null,
        }));
        form.post('/admin/plus/codes', {
            preserveScroll: true,
            onSuccess: () => {
                form.setDefaults(initial);
                form.reset('code', 'note');
            },
        });
    };

    return (
        <form
            onSubmit={submit}
            className="gc-solid @container min-w-0 space-y-4 rounded-2xl p-4 sm:p-5"
        >
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-(--gc-text)">
                <Ticket className="size-5 text-primary" />
                {tr('Новий промокод')}
            </h2>
            <div className="grid grid-cols-2 gap-2">
                {(Object.keys(PROMO_TYPES()) as PromoType[]).map((key) => (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={type === key}
                        onClick={() => {
                            if (type === key) return;
                            form.clearErrors();
                            form.setData((prev) => ({
                                ...prev,
                                type: key,
                                products:
                                    isDiscount &&
                                    (key === 'first_payment' ||
                                        key === 'discount')
                                        ? prev.products
                                        : [],
                            }));
                        }}
                        className={cn(
                            'min-h-11 rounded-xl px-2.5 py-2 text-sm font-medium transition',
                            type === key
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-(--gc-l2) text-(--gc-text) hover:opacity-80',
                        )}
                    >
                        {PROMO_TYPES()[key].label}
                    </button>
                ))}
            </div>
            <p className="text-xs text-(--gc-text-2)">
                {PROMO_TYPES()[type].hint}
            </p>
            <input
                className={control}
                aria-label={tr('Код промокоду')}
                value={form.data.code}
                onChange={(e) => form.setData('code', e.target.value)}
                placeholder={tr('Код (порожньо — згенерувати)')}
            />
            <InputError message={form.errors.code} />

            <div className="grid grid-cols-2 gap-3 @lg:grid-cols-3">
                {type === 'days' && (
                    <label className={field}>
                        {tr('Днів GameCon+')}
                        <input
                            className={control}
                            type="number"
                            min={1}
                            value={form.data.days}
                            onChange={(e) =>
                                form.setData('days', e.target.value)
                            }
                        />
                    </label>
                )}
                {type === 'trial' && (
                    <>
                        <label className={field}>
                            {tr('Період')}
                            <select
                                className={control}
                                value={duration}
                                onChange={(e) => {
                                    setDuration(
                                        e.target.value === 'days'
                                            ? 'days'
                                            : 'months',
                                    );
                                    form.clearErrors('days', 'months');
                                }}
                            >
                                <option value="months">{tr('Місяці')}</option>
                                <option value="days">{tr('Дні')}</option>
                            </select>
                        </label>
                        <label className={field}>
                            {tr('Тривалість')}
                            <input
                                className={control}
                                type="number"
                                min={1}
                                max={duration === 'months' ? 36 : 3650}
                                required
                                value={form.data[duration]}
                                onChange={(e) =>
                                    form.setData(duration, e.target.value)
                                }
                            />
                        </label>
                    </>
                )}
                {isDiscount && (
                    <>
                        <label className={field}>
                            {tr('Знижка')}
                            <select
                                className={control}
                                value={form.data.unit}
                                onChange={(e) =>
                                    form.setData(
                                        'unit',
                                        e.target.value as 'percent' | 'amount',
                                    )
                                }
                            >
                                <option value="percent">%</option>
                                <option value="amount">₴</option>
                            </select>
                        </label>
                        {form.data.unit === 'percent' ? (
                            <label className={field}>
                                {tr('Відсоток')}
                                <input
                                    className={control}
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={form.data.percent}
                                    onChange={(e) =>
                                        form.setData('percent', e.target.value)
                                    }
                                />
                            </label>
                        ) : (
                            <label className={field}>
                                {tr('Сума, ₴')}
                                <input
                                    className={control}
                                    type="number"
                                    min={1}
                                    value={form.data.amount_off}
                                    onChange={(e) =>
                                        form.setData(
                                            'amount_off',
                                            e.target.value,
                                        )
                                    }
                                />
                            </label>
                        )}
                    </>
                )}
                {type === 'discount' && (
                    <label className={field}>
                        {tr('На скільки оплат')}
                        <input
                            className={control}
                            type="number"
                            min={1}
                            value={form.data.payments}
                            placeholder={tr('усі')}
                            onChange={(e) =>
                                form.setData('payments', e.target.value)
                            }
                        />
                    </label>
                )}
                <label className={field}>
                    {tr('Використань')}
                    <input
                        className={control}
                        type="number"
                        min={1}
                        value={form.data.max_uses}
                        onChange={(e) =>
                            form.setData('max_uses', e.target.value)
                        }
                    />
                </label>
                <label className={cn(field, 'col-span-full @lg:col-span-1')}>
                    {tr('Діє до')}
                    <input
                        className={control}
                        type="date"
                        value={form.data.expires_at}
                        onChange={(e) =>
                            form.setData('expires_at', e.target.value)
                        }
                    />
                </label>
            </div>
            <InputError
                message={
                    form.errors.days ??
                    form.errors.months ??
                    form.errors.percent ??
                    form.errors.amount_off ??
                    form.errors.payments ??
                    form.errors.max_uses ??
                    form.errors.expires_at
                }
            />

            {type === 'trial' && !trialKeys.length && (
                <p role="status" className="text-sm text-(--gc-text-2)">
                    {tr('Немає активних тарифів GameCon+ з автопродовженням.')}
                </p>
            )}
            <InputError
                message={
                    Object.entries(form.errors).find(
                        ([key]) =>
                            key === 'products' || key.startsWith('products.'),
                    )?.[1]
                }
            />
            {choices.length > 0 && (
                <div>
                    <p className="text-xs text-(--gc-text-2)">
                        {type === 'trial'
                            ? tr('Тарифи після безкоштовного періоду')
                            : tr(
                                  'Лише для тарифів (порожньо — для всіх підписок)',
                              )}
                    </p>
                    {isDiscount && (
                        <p className="mt-0.5 text-[11px] text-(--gc-text-2)">
                            {tr(
                                'Подарунок, просування сервера й номери +777 — не підписки: знижка діє на них, лише якщо їх обрано тут явно.',
                            )}
                        </p>
                    )}
                    <div className="mt-2 space-y-2.5">
                        {groups.map((g) => {
                            const keys = g.items.map((p) => p.key);
                            const all = keys.every((k) =>
                                form.data.products.includes(k),
                            );

                            return (
                                <div key={g.kind}>
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-semibold text-(--gc-text)">
                                            {g.title}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                toggleGroup(keys, !all)
                                            }
                                            className="min-h-9 text-xs font-semibold text-(--gc-text) hover:underline"
                                        >
                                            {all
                                                ? tr('Зняти всі')
                                                : tr('Обрати всі')}
                                        </button>
                                    </div>
                                    <div className="mt-1 flex flex-wrap gap-1.5">
                                        {g.items.map((p) => {
                                            const on =
                                                form.data.products.includes(
                                                    p.key,
                                                );

                                            return (
                                                <button
                                                    key={p.key}
                                                    aria-pressed={on}
                                                    type="button"
                                                    onClick={() =>
                                                        toggleGroup(
                                                            [p.key],
                                                            !on,
                                                        )
                                                    }
                                                    className={cn(
                                                        'min-h-10 rounded-xl px-3 py-1.5 text-xs font-medium transition',
                                                        on
                                                            ? 'bg-primary text-primary-foreground'
                                                            : 'bg-(--gc-l2) text-(--gc-text) hover:opacity-80',
                                                    )}
                                                >
                                                    {p.name}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            <label className="flex items-center gap-3 text-sm text-(--gc-text)">
                <Toggle
                    checked={form.data.new_only}
                    onChange={(v) => form.setData('new_only', v)}
                />
                {tr('Лише для тих, хто ще не платив')}
            </label>
            <input
                className={control}
                aria-label={tr('Нотатка')}
                value={form.data.note}
                onChange={(e) => form.setData('note', e.target.value)}
                placeholder={tr('Нотатка (для кого, кампанія)')}
            />
            <InputError message={form.errors.note} />
            <div className="flex flex-wrap gap-2">
                <button
                    type="submit"
                    className={button}
                    disabled={
                        form.processing ||
                        (type === 'trial' && !trialKeys.length)
                    }
                >
                    {tr('Створити')}
                </button>
                {(form.isDirty || duration === 'days') && (
                    <button
                        className="h-11 rounded-xl bg-(--gc-l2) px-4 text-sm font-semibold text-(--gc-text)"
                        type="button"
                        disabled={form.processing}
                        onClick={() => {
                            form.reset();
                            form.clearErrors();
                            setDuration('months');
                        }}
                    >
                        {tr('Скинути')}
                    </button>
                )}
            </div>
        </form>
    );
}
