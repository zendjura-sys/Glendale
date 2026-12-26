import { Link, router, useForm, usePage } from '@inertiajs/react';
import { m, useReducedMotion } from 'motion/react';
import { Gift, Sparkles, Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { periodLabel, useKind } from '@/lib/billing';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { GiftToTabs, GroupGift } from '@/components/billing/group-gift';
import type { GiftGroups } from '@/components/billing/group-gift';
import { GiftCardArt, GIFT_THEMES } from '@/components/plus/gift-card';
import type { GiftTheme } from '@/components/plus/gift-card';
import type { Props } from '@/components/plus/plus-types';
import { secondary } from '@/components/plus/buttons';

export function GiftForm({
    buy,
    busy,
    friends,
    sent,
    groups,
}: {
    buy: (product: string, extra?: Record<string, string | number>) => void;
    busy: string | null;
    friends: NonNullable<Props['friends']>;
    sent: NonNullable<Props['sent_gifts']>;
    groups?: GiftGroups;
}) {
    // Посилання «Подарувати» з профілю чи клану відкриває форму вже заповненою.
    const [params] = useState(
        () => new URLSearchParams(window.location.search),
    );
    const [to, setTo] = useState<'friend' | 'family' | 'clan'>(() => {
        const wanted = params.get('to');

        return wanted === 'family' || wanted === 'clan' ? wanted : 'friend';
    });
    // Сторінка будується вже після переходу, тож до форми за #gift прокручуємо самі.
    useEffect(() => {
        if (window.location.hash === '#gift')
            document.getElementById('gift')?.scrollIntoView();
    }, []);
    const me = usePage().props.auth.user;
    const gifts = useKind('gift');
    const [username, setUsername] = useState(() => params.get('gift') ?? '');
    const [message, setMessage] = useState('');
    const [theme, setTheme] = useState<GiftTheme>('ice');
    const [later, setLater] = useState(false);
    const [date, setDate] = useState('');
    const query = username.trim().replace(/^@/, '').toLowerCase();
    const picked = friends.find((f) => f.username.toLowerCase() === query);
    const matches =
        query && !picked
            ? friends
                  .filter(
                      (f) =>
                          f.username.toLowerCase().includes(query) ||
                          f.name.toLowerCase().includes(query),
                  )
                  .slice(0, 5)
            : [];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const ready =
        username.trim().length > 1 && busy === null && (!later || !!date);
    const days = (gifts[0]?.[1] as { days?: number } | undefined)?.days ?? 30;

    return (
        <section className="gc-solid flex flex-col gap-4 rounded-2xl p-3.5">
            <h2
                id="gift"
                className="flex scroll-mt-28 items-center gap-2 font-display text-lg font-bold text-white"
            >
                <Gift className="size-5 text-indigo-300" />
                {tr('Подарувати підписку')}
            </h2>
            <GiftToTabs value={to} onChange={setTo} groups={groups} />
            {to !== 'friend' && groups && (
                <GroupGift key={to} kind={to} groups={groups} buy={buy} />
            )}
            <div
                className={cn(
                    'grid gap-4 lg:grid-cols-[1fr_280px]',
                    to !== 'friend' && 'hidden',
                )}
            >
                <div className="flex flex-col gap-3">
                    <div className="relative">
                        <input
                            value={username}
                            onChange={(event) =>
                                setUsername(event.target.value)
                            }
                            placeholder={tr('Нік друга, напр. @olena')}
                            aria-label={tr('Кому')}
                            className="input-glass h-10 w-full rounded-xl px-3 text-sm"
                        />
                        {matches.length > 0 && (
                            <ul className="gc-solid absolute inset-x-0 top-11 z-10 overflow-hidden rounded-xl p-1 shadow-xl">
                                {matches.map((f) => (
                                    <li key={f.username}>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setUsername(f.username)
                                            }
                                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-white hover:bg-white/[0.06]"
                                        >
                                            <span className="min-w-0 flex-1 truncate">
                                                {f.name}
                                            </span>
                                            <span className="text-xs text-white/45">
                                                @{f.username}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    <textarea
                        value={message}
                        maxLength={200}
                        rows={3}
                        onChange={(event) => setMessage(event.target.value)}
                        placeholder={tr(
                            'Побажання на листівці (необов’язково)',
                        )}
                        className="input-glass rounded-xl px-3 py-2 text-sm"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-white/50">
                            {tr('Оформлення')}
                        </span>
                        {GIFT_THEMES().map((t) => (
                            <button
                                key={t.value}
                                type="button"
                                onClick={() => setTheme(t.value)}
                                aria-pressed={theme === t.value}
                                className={cn(
                                    'h-8 rounded-lg px-3 text-xs font-semibold',
                                    theme === t.value
                                        ? 'gc-on'
                                        : 'bg-white/[0.06] text-white/70',
                                )}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-white/50">
                            {tr('Коли вручити')}
                        </span>
                        <button
                            type="button"
                            onClick={() => setLater(false)}
                            aria-pressed={!later}
                            className={cn(
                                'h-8 rounded-lg px-3 text-xs font-semibold',
                                !later
                                    ? 'gc-on'
                                    : 'bg-white/[0.06] text-white/70',
                            )}
                        >
                            {tr('Одразу')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setLater(true)}
                            aria-pressed={later}
                            className={cn(
                                'h-8 rounded-lg px-3 text-xs font-semibold',
                                later
                                    ? 'gc-on'
                                    : 'bg-white/[0.06] text-white/70',
                            )}
                        >
                            {tr('У день…')}
                        </button>
                        {later && (
                            <input
                                type="date"
                                min={tomorrow}
                                value={date}
                                onChange={(event) =>
                                    setDate(event.target.value)
                                }
                                aria-label={tr('Дата вручення')}
                                className="input-glass h-8 rounded-lg px-2 text-xs"
                            />
                        )}
                    </div>
                    <p className="text-xs text-white/45">
                        {tr(
                            'Разова оплата без підписки. Друг отримає сповіщення й листівку в день вручення.',
                        )}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        {gifts.map(([product, plan]) => (
                            <div
                                key={product}
                                className="flex min-w-0 flex-col gap-1.5"
                            >
                                <span className="text-sm text-(--gc-text-2) tabular-nums">
                                    {periodLabel(plan)} ·{' '}
                                    {plan.price.toLocaleString('uk-UA')} ₴
                                </span>
                                <button
                                    type="button"
                                    className={secondary}
                                    disabled={!ready}
                                    onClick={() =>
                                        buy(product, {
                                            username: username.trim(),
                                            gift_message: message.trim(),
                                            gift_theme: theme,
                                            ...(later && date
                                                ? { gift_at: date }
                                                : {}),
                                        })
                                    }
                                >
                                    {tr('Подарувати')}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
                <GiftCardArt
                    theme={theme}
                    from={me?.name ?? ''}
                    to={picked?.name ?? username.trim().replace(/^@/, '')}
                    days={days}
                    message={message.trim() || null}
                />
            </div>
            {sent.length > 0 && (
                <div>
                    <p className="mb-1.5 text-xs font-semibold text-white/55">
                        {tr('Надіслані подарунки')}
                    </p>
                    <ul className="space-y-1">
                        {sent.map((g) => (
                            <li key={g.id}>
                                <Link
                                    href={`/plus/gifts/${g.id}`}
                                    className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white/[0.05]"
                                >
                                    <Gift className="size-4 text-indigo-300" />
                                    <span className="min-w-0 flex-1 truncate text-white">
                                        {g.recipient?.name ?? '—'}
                                    </span>
                                    <span
                                        className={cn(
                                            'text-xs',
                                            g.status === 'delivered'
                                                ? 'text-emerald-400'
                                                : 'text-amber-300',
                                        )}
                                    >
                                        {g.status === 'delivered'
                                            ? tr('вручено')
                                            : g.status === 'cancelled'
                                              ? tr('кошти повернено')
                                              : tr('буде {date}', {
                                                    date: new Date(
                                                        g.deliver_at ?? '',
                                                    ).toLocaleDateString(
                                                        'uk-UA',
                                                    ),
                                                })}
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

/** Пробний період: один раз на акаунт, без картки й без автосписання. */
export function TrialOffer({ days }: { days: number }) {
    const reduce = useReducedMotion();
    const [busy, setBusy] = useState(false);

    return (
        <m.div
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 flex flex-wrap items-center gap-4 rounded-2xl bg-primary/10 p-4"
        >
            <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/20 text-primary">
                <Sparkles className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
                <p className="font-semibold text-white">
                    {tr('{n} днів GameCon+ безкоштовно', { n: days })}
                </p>
                <p className="text-sm text-white/60">
                    {tr(
                        'Без картки й без автоматичного списання. Наприкінці нагадаємо — продовжите, лише якщо сподобається.',
                    )}
                </p>
            </div>
            <button
                type="button"
                disabled={busy}
                onClick={() =>
                    router.post(
                        '/plus/trial',
                        {},
                        {
                            preserveScroll: true,
                            onStart: () => setBusy(true),
                            onFinish: () => setBusy(false),
                        },
                    )
                }
                className="h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
                {tr('Спробувати')}
            </button>
        </m.div>
    );
}

export function RedeemForm() {
    const form = useForm({ code: '' });

    return (
        <form
            className="gc-solid flex flex-col gap-3 rounded-2xl p-3.5"
            onSubmit={(event) => {
                event.preventDefault();
                form.post('/plus/redeem', {
                    preserveScroll: true,
                    onSuccess: () => form.reset(),
                });
            }}
        >
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Ticket className="size-5 text-indigo-300" />
                {tr('Промокод')}
            </h2>
            <p className="text-sm text-white/55">
                {tr('Є код від GameCon або партнерів? Введіть його тут.')}
            </p>
            <input
                value={form.data.code}
                onChange={(event) => form.setData('code', event.target.value)}
                placeholder="GAMECON-2026"
                className="input-glass h-10 rounded-xl px-3 text-sm uppercase"
            />
            {form.errors.code && (
                <p className="text-xs text-red-400">{form.errors.code}</p>
            )}
            <button
                type="submit"
                className={cn(secondary, 'self-start')}
                disabled={form.processing || form.data.code.trim() === ''}
            >
                {tr('Активувати')}
            </button>
        </form>
    );
}
