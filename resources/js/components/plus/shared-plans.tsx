import { router, usePage } from '@inertiajs/react';
import { Users, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { FamilyLogo } from '@/components/families/family-logo';
import { UserAvatar } from '@/components/gc/user-avatar';
import { perPeriod, periodLabel, useKind } from '@/lib/billing';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import type { UserCard } from '@/types';
import type { Props } from '@/components/plus/plus-types';
import { primary, secondary } from '@/components/plus/buttons';
import { AccentPicker } from '@/components/plus/style-editor';

type HouseholdRow = {
    id: number;
    status: 'invited' | 'active';
    user: UserCard;
};

export type HouseholdState = {
    max: number;
    until: string | null;
    members: HouseholdRow[];
    member_of: { id: number; owner: UserCard; until: string | null } | null;
    invites: HouseholdRow[];
};

/**
 * GameCon+ на 5 акаунтів (№215): власник платить і запрошує до 4 друзів — кожен отримує
 * GameCon+ до кінця періоду власника. Учасник бачить, чия це підписка, і може вийти.
 */
export function HouseholdPlans({
    initial,
    buy,
}: {
    initial: HouseholdState;
    buy: (product: string, extra?: Record<string, string | number>) => void;
}) {
    const plans = useKind('household');
    const [state, setState] = useState(initial);
    const [username, setUsername] = useState('');
    const [busy, setBusy] = useState(false);
    const call = (
        method: 'POST' | 'DELETE',
        url: string,
        body?: Record<string, unknown>,
    ) => {
        setBusy(true);
        api<HouseholdState>(method, url, body)
            .then((next) => {
                setState(next);
                setUsername('');
            })
            .catch((e: { message?: string }) =>
                toast.error(e.message ?? tr('Не вдалося. Спробуйте ще раз.')),
            )
            .finally(() => setBusy(false));
    };
    if (
        plans.length === 0 &&
        !state.until &&
        !state.member_of &&
        state.invites.length === 0
    )
        return null;
    const free = state.max - state.members.length;

    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <h2
                id="household"
                className="flex scroll-mt-28 items-center gap-2 font-display text-lg font-bold text-white"
            >
                <UsersRound className="size-5 text-indigo-300" />
                {tr('GameCon+ на 5 акаунтів')}
            </h2>
            <p className="mt-1 text-sm text-white/55">
                {tr(
                    'Платите ви — GameCon+ отримують ще до 4 друзів, кожен на своєму акаунті. Додати чи прибрати людину можна будь-коли.',
                )}
            </p>

            {state.invites.map((invite) => (
                <div
                    key={invite.id}
                    className="gc-solid-2 mt-3 flex flex-wrap items-center gap-3 rounded-xl p-3"
                >
                    <UserAvatar user={invite.user} size="sm" />
                    <p className="min-w-0 flex-1 text-sm text-white/80">
                        {tr('{name} запрошує вас у свою підписку', {
                            name: invite.user.name,
                        })}
                    </p>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                            call('POST', `/plus/household/${invite.id}/accept`)
                        }
                        className="gc-pill-primary"
                    >
                        {tr('Прийняти')}
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                            call('DELETE', `/plus/household/${invite.id}`)
                        }
                        className="gc-ghost-btn"
                    >
                        {tr('Відхилити')}
                    </button>
                </div>
            ))}

            {state.member_of && (
                <div className="gc-solid-2 mt-3 flex flex-wrap items-center gap-3 rounded-xl p-3">
                    <UserAvatar user={state.member_of.owner} size="sm" />
                    <p className="min-w-0 flex-1 text-sm text-white/80">
                        {state.member_of.until
                            ? tr('Ви в підписці {name} до {date}', {
                                  name: state.member_of.owner.name,
                                  date: formatDate(state.member_of.until),
                              })
                            : tr('Ви в підписці {name}', {
                                  name: state.member_of.owner.name,
                              })}
                    </p>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                            call(
                                'DELETE',
                                `/plus/household/${state.member_of!.id}`,
                            )
                        }
                        className="gc-ghost-btn"
                    >
                        {tr('Вийти')}
                    </button>
                </div>
            )}

            {state.until ? (
                <div className="mt-3 space-y-2">
                    <p className="text-sm text-emerald-300">
                        {tr('Діє до {date} · вільних місць: {n}', {
                            date: formatDate(state.until),
                            n: free,
                        })}
                    </p>
                    {state.members.map((row) => (
                        <div
                            key={row.id}
                            className="flex items-center gap-3 text-sm text-white/80"
                        >
                            <UserAvatar user={row.user} size="sm" />
                            <span className="min-w-0 flex-1 truncate">
                                {row.user.name}
                                {row.status === 'invited' && (
                                    <span className="ml-2 text-xs text-white/40">
                                        {tr('запрошено')}
                                    </span>
                                )}
                            </span>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                    call('DELETE', `/plus/household/${row.id}`)
                                }
                                className="text-xs text-white/45 hover:text-red-300"
                            >
                                {tr('Прибрати')}
                            </button>
                        </div>
                    ))}
                    {free > 0 && (
                        <form
                            className="flex gap-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                call('POST', '/plus/household', { username });
                            }}
                        >
                            <input
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                placeholder={tr('Нік друга')}
                                aria-label={tr('Нік друга')}
                                className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 text-sm text-white placeholder:text-white/30"
                            />
                            <button
                                type="submit"
                                disabled={busy || username.trim() === ''}
                                className="gc-pill-primary"
                            >
                                {tr('Запросити')}
                            </button>
                        </form>
                    )}
                </div>
            ) : null}

            {plans.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                    {plans.map(([key, plan]) => (
                        <div
                            key={key}
                            className="flex min-w-0 flex-col gap-1.5"
                        >
                            <span className="text-sm text-(--gc-text-2) tabular-nums">
                                {plan.price.toLocaleString('uk-UA')} ₴{' '}
                                {perPeriod(plan.days)}
                            </span>
                            <button
                                type="button"
                                onClick={() => buy(key)}
                                className="gc-ghost-btn"
                            >
                                {state.until
                                    ? tr('Продовжити')
                                    : tr('Підписатися')}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

export function FamilyPlans({
    families,
    options,
    buy,
    busy,
    plus,
}: {
    families: Props['families'];
    options: Props['options'];
    buy: (product: string, extra?: Record<string, string | number>) => void;
    busy: string | null;
    plus: boolean;
}) {
    const plans = useKind('family');
    const discount = usePage().props.billing?.family_plus_discount ?? 0;
    // Ціна для цього лідера: з власним GameCon+ — зі знижкою (так само рахує сервер).
    const priceFor = (price: number) =>
        plus && discount > 0
            ? Math.round((price * (100 - discount)) / 100)
            : price;
    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <h2
                id="family"
                className="flex scroll-mt-28 items-center gap-2 font-display text-lg font-bold text-white"
            >
                <Users className="size-5 text-indigo-300" />
                {tr('GameCon+ для сім’ї')}
            </h2>
            <p className="mt-1 text-sm text-white/55">
                {tr(
                    'Оплачує лідер, бонуси — для всієї сім’ї: виділена картка в каталозі з позначкою GameCon+, власні кольори сторінки сім’ї, до 20 голосових кімнат замість 10.',
                )}
            </p>
            <p className="mt-2 font-display text-xl font-bold text-white">
                {plans.map(([key, plan], i) => (
                    <span key={key}>
                        {i > 0 && <span className="mx-2 text-white/25">·</span>}
                        {plus && discount > 0 && (
                            <s className="mr-1.5 text-base font-medium text-white/35">
                                {plan.price.toLocaleString('uk-UA')} ₴
                            </s>
                        )}
                        {priceFor(plan.price).toLocaleString('uk-UA')} ₴
                        <span className="text-sm font-medium text-white/45">
                            {' '}
                            {perPeriod(plan.days)}
                        </span>
                    </span>
                ))}
            </p>
            {discount > 0 && (
                <div
                    className={cn(
                        'mt-3 rounded-xl px-3.5 py-3 text-sm leading-relaxed',
                        plus
                            ? 'bg-emerald-500/10 text-emerald-200'
                            : 'bg-sky-500/10 text-sky-200',
                    )}
                >
                    <p className="font-semibold">
                        {plus
                            ? tr('Ваша знижка −{n}% уже врахована', {
                                  n: discount,
                              })
                            : tr('−{n}% для підписників GameCon+', {
                                  n: discount,
                              })}
                    </p>
                    <p className="mt-0.5 text-[13px]">
                        {tr(
                            'Що це: лідер сім’ї, у якого є власний GameCon+, платить за GameCon+ для сім’ї на {n}% менше — і при першій оплаті, і при автопродовженні, поки його підписка активна. Для чого: щоб лідеру не доводилося платити повну ціну двічі — за себе й за сім’ю.',
                            { n: discount },
                        )}
                    </p>
                </div>
            )}
            {families.length === 0 ? (
                <p className="mt-3 text-sm text-white/40">
                    {tr('Підключити може лише лідер верифікованої сім’ї.')}
                </p>
            ) : (
                <ul className="mt-4 space-y-3">
                    {families.map((family) => (
                        <FamilyRow
                            key={family.id}
                            family={family}
                            options={options}
                            buy={buy}
                            busy={busy}
                        />
                    ))}
                </ul>
            )}
        </section>
    );
}

function FamilyRow({
    family,
    options,
    buy,
    busy,
}: {
    family: Props['families'][number];
    options: Props['options'];
    buy: (product: string, extra?: Record<string, string | number>) => void;
    busy: string | null;
}) {
    const plans = useKind('family');
    const [accent, setAccent] = useState(family.style.accent ?? '');

    return (
        <li className="gc-solid-2 space-y-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-3">
                <FamilyLogo family={family} size="md" />
                <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-white">
                        <span className="text-amber-300">[{family.tag}]</span>{' '}
                        {family.name}
                    </span>
                    <span className="text-xs text-white/45">
                        {family.state.active && family.state.until
                            ? tr('GameCon+ до {date}', {
                                  date: formatDate(family.state.until),
                              })
                            : tr('Без GameCon+')}
                        {family.state.renewal && ` · ${tr('автопродовження')}`}
                    </span>
                </span>
                {plans.map(([product, plan]) => (
                    <div
                        key={product}
                        className="flex min-w-0 flex-col gap-1.5"
                    >
                        <span className="text-sm text-(--gc-text-2) tabular-nums">
                            {periodLabel(plan)}
                        </span>
                        <button
                            type="button"
                            className={cn(primary, 'h-9')}
                            disabled={busy !== null}
                            onClick={() =>
                                buy(product, { family_id: family.id })
                            }
                        >
                            {family.state.active
                                ? tr('Продовжити')
                                : tr('Підписатися')}
                        </button>
                    </div>
                ))}
            </div>
            {family.state.active && (
                <div className="space-y-3">
                    <AccentPicker
                        value={accent}
                        accents={options.accents}
                        onChange={setAccent}
                        label={tr('Кольори сторінки сім’ї')}
                    />
                    <button
                        type="button"
                        className={cn(secondary, 'h-9')}
                        onClick={() =>
                            router.put(
                                `/plus/families/${family.id}/style`,
                                { accent },
                                { preserveScroll: true },
                            )
                        }
                    >
                        {tr('Зберегти')}
                    </button>
                </div>
            )}
        </li>
    );
}
