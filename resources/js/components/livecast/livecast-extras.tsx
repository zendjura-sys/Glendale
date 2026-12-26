import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Link, router, usePage } from '@inertiajs/react';
import {
    CalendarClock,
    Check,
    Copy,
    ImagePlus,
    Mic,
    Scissors,
    Sparkles,
    Rocket,
    Target,
    Trash2,
    Trophy,
    UserPlus,
    Vote,
    X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

export type StreamGoal = {
    kind: string;
    label: string;
    target: number;
    value: number;
    done: boolean;
};

export type StreamPoll = {
    id: number;
    question: string;
    options: { label: string; votes: number }[];
    total: number;
    mine: number | null;
    open: boolean;
    closes_at: string | null;
    winner: string | null;
};

type StreamGuest = {
    user: UserCard;
    camera: boolean;
    note: string | null;
};

export type StreamGuests = {
    queue: StreamGuest[];
    on_air: StreamGuest[];
    mine: string | null;
};

export type RaidCard = {
    id: number;
    title: string;
    host: UserCard | null;
    viewers: number;
};

export type ExtrasState = {
    goals?: StreamGoal[];
    goal_kinds?: Record<string, string>;
    poll?: StreamPoll | null;
    guests?: StreamGuests | null;
    raid?: RaidCard | null;
    features?: {
        raid: boolean;
        poll: boolean;
        guests: boolean;
        schedule: boolean;
        costream?: boolean;
        restream?: boolean;
    };
};

const fail = (e: unknown) =>
    toast.error(
        e instanceof ApiError ? e.message : tr('Не вдалося. Спробуйте ще раз.'),
    );

/** Цілі ефіру: смужки прогресу. */
export function GoalBars({ goals }: { goals: StreamGoal[] }) {
    if (goals.length === 0) return null;

    return (
        <div className="grid gap-2 sm:grid-cols-3">
            {goals.map((g) => {
                const pct = Math.min(
                    100,
                    Math.round((g.value / Math.max(1, g.target)) * 100),
                );

                return (
                    <div
                        key={g.kind}
                        className="rounded-2xl bg-white/[0.05] px-3 py-2"
                    >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                            <span className="truncate text-white/80">
                                {tr(g.label)}
                            </span>
                            <span
                                className={cn(
                                    'tabular-nums',
                                    g.done
                                        ? 'text-emerald-300'
                                        : 'text-white/60',
                                )}
                            >
                                {g.value} / {g.target}
                            </span>
                        </div>
                        <div
                            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={g.target}
                            aria-valuenow={g.value}
                            aria-label={tr(g.label)}
                        >
                            <div
                                className={cn(
                                    'h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none',
                                    g.done ? 'bg-emerald-400' : 'bg-primary',
                                )}
                                style={{ width: `${pct}%` }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

/** Ведучий: налаштувати до 3 цілей + посилання на віджет для студії. */
export function GoalsEditor({
    streamId,
    goals,
    kinds,
    onState,
}: {
    streamId: number;
    goals: StreamGoal[];
    kinds: Record<string, string>;
    onState: (s: unknown) => void;
}) {
    const [rows, setRows] = useState(
        goals.map((g) => ({ kind: g.kind, target: g.target })),
    );
    const [busy, setBusy] = useState(false);
    const widget = `${window.location.origin}/embed/livecast/${streamId}/goals`;
    const moments = (usePage().props.modules ?? []).includes('moments');

    const save = async () => {
        setBusy(true);
        try {
            onState(
                await api('PUT', `/livecast/${streamId}/goals`, {
                    goals: rows,
                }),
            );
            toast.success(tr('Цілі збережено'));
        } catch (e) {
            fail(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-2 rounded-2xl bg-white/[0.04] p-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
                <Target className="size-4 text-primary" />
                {tr('Цілі ефіру')}
            </p>
            {rows.map((r, i) => (
                <div key={i} className="flex gap-2">
                    <select
                        value={r.kind}
                        onChange={(e) =>
                            setRows(
                                rows.map((x, j) =>
                                    j === i
                                        ? { ...x, kind: e.target.value }
                                        : x,
                                ),
                            )
                        }
                        aria-label={tr('Ціль')}
                        className="h-9 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.04] px-2 text-sm text-white"
                    >
                        {Object.entries(kinds).map(([k, label]) => (
                            <option key={k} value={k}>
                                {tr(label)}
                            </option>
                        ))}
                    </select>
                    <Input
                        type="number"
                        min={1}
                        value={r.target}
                        onChange={(e) =>
                            setRows(
                                rows.map((x, j) =>
                                    j === i
                                        ? {
                                              ...x,
                                              target: Number(e.target.value),
                                          }
                                        : x,
                                ),
                            )
                        }
                        aria-label={tr('Скільки')}
                        className="h-9 w-24"
                    />
                    <button
                        type="button"
                        onClick={() => setRows(rows.filter((_, j) => j !== i))}
                        aria-label={tr('Прибрати')}
                        className="grid size-9 place-items-center rounded-xl text-white/50 hover:bg-white/[0.06]"
                    >
                        <X className="size-4" />
                    </button>
                </div>
            ))}
            <div className="flex flex-wrap gap-2">
                {rows.length < 3 && (
                    <button
                        type="button"
                        onClick={() =>
                            setRows([
                                ...rows,
                                {
                                    kind:
                                        Object.keys(kinds).find(
                                            (k) =>
                                                !rows.some((r) => r.kind === k),
                                        ) ?? 'likes',
                                    target: 50,
                                },
                            ])
                        }
                        className="h-9 rounded-xl bg-white/[0.06] px-3 text-sm text-white/80"
                    >
                        {tr('Додати ціль')}
                    </button>
                )}
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => void save()}
                    className="h-9 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                >
                    {tr('Зберегти')}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        void navigator.clipboard?.writeText(widget);
                        toast.success(tr('Посилання на віджет скопійовано'));
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/70 hover:bg-white/[0.06]"
                >
                    <Copy className="size-4" />
                    {tr('Віджет для студії')}
                </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-white/50">
                {tr('Ще віджети для студії:')}
                {(
                    [
                        ['chat', tr('Чат ефіру')],
                        ['subscribers', tr('Нові підписники')],
                        ...(moments
                            ? ([['moment', tr('Момент дня')]] as const)
                            : []),
                    ] as const
                ).map(([path, label]) => (
                    <button
                        key={path}
                        type="button"
                        onClick={() => {
                            void navigator.clipboard?.writeText(
                                `${window.location.origin}/embed/livecast/${streamId}/${path}`,
                            );
                            toast.success(
                                tr('Посилання на віджет скопійовано'),
                            );
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-white/70 hover:bg-white/[0.1]"
                    >
                        <Copy className="size-3" />
                        {label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** «Ставка ефіру»: голосування глядачів; ведучий відкриває й закриває. */
export function PollCard({
    streamId,
    poll,
    isHost,
    onState,
}: {
    streamId: number;
    poll: StreamPoll | null;
    isHost: boolean;
    onState: (s: unknown) => void;
}) {
    const [question, setQuestion] = useState('');
    const [options, setOptions] = useState('');
    const [busy, setBusy] = useState(false);

    const run = async (fn: () => Promise<unknown>) => {
        setBusy(true);
        try {
            onState(await fn());
        } catch (e) {
            fail(e);
        } finally {
            setBusy(false);
        }
    };

    if (!poll) {
        if (!isHost) return null;

        return (
            <form
                className="space-y-2 rounded-2xl bg-white/[0.04] p-3"
                onSubmit={(e: FormEvent) => {
                    e.preventDefault();
                    const list = options
                        .split(/[\n,]/)
                        .map((o) => o.trim())
                        .filter(Boolean)
                        .slice(0, 5);
                    if (list.length < 2) {
                        toast(tr('Потрібно 2–5 варіантів'));

                        return;
                    }
                    void run(() =>
                        api('POST', `/livecast/${streamId}/poll`, {
                            question,
                            options: list,
                            minutes: 3,
                        }),
                    ).then(() => {
                        setQuestion('');
                        setOptions('');
                    });
                }}
            >
                <p className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Vote className="size-4 text-primary" />
                    {tr('«Ставка ефіру»')}
                </p>
                <Input
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder={tr('У що граю далі?')}
                    maxLength={120}
                />
                <Input
                    value={options}
                    onChange={(e) => setOptions(e.target.value)}
                    placeholder={tr(
                        'Варіанти через кому: Dota 2, CS2, Minecraft',
                    )}
                />
                <button
                    type="submit"
                    disabled={busy}
                    className="h-9 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                >
                    {tr('Запустити на 3 хв')}
                </button>
            </form>
        );
    }

    const canVote = poll.open && poll.mine === null && !isHost;

    return (
        <div className="space-y-2 rounded-2xl bg-white/[0.05] p-3">
            <div className="flex items-center gap-2">
                <Vote className="size-4 text-primary" />
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                    {poll.question}
                </p>
                <span className="text-xs text-white/45">
                    {poll.open
                        ? tr('{n} голосів', { n: poll.total })
                        : tr('Завершено')}
                </span>
            </div>
            <div className="grid gap-1.5">
                {poll.options.map((o, i) => {
                    const pct = poll.total
                        ? Math.round((o.votes / poll.total) * 100)
                        : 0;
                    const win = !poll.open && poll.winner === o.label;

                    return (
                        <button
                            key={i}
                            type="button"
                            disabled={!canVote || busy}
                            onClick={() =>
                                void run(() =>
                                    api(
                                        'POST',
                                        `/livecast/${streamId}/poll/vote`,
                                        {
                                            option: i,
                                        },
                                    ),
                                )
                            }
                            className={cn(
                                'relative h-9 overflow-hidden rounded-xl bg-white/[0.05] px-3 text-left text-sm text-white transition enabled:hover:bg-white/[0.09]',
                                poll.mine === i && 'ring-1 ring-primary',
                            )}
                        >
                            <span
                                aria-hidden
                                className={cn(
                                    'absolute inset-y-0 left-0 transition-[width] duration-500 motion-reduce:transition-none',
                                    win ? 'bg-emerald-500/30' : 'bg-primary/25',
                                )}
                                style={{ width: `${pct}%` }}
                            />
                            <span className="relative flex items-center gap-2">
                                {win && (
                                    <Trophy className="size-3.5 text-emerald-300" />
                                )}
                                <span className="min-w-0 flex-1 truncate">
                                    {o.label}
                                </span>
                                <span className="text-white/60 tabular-nums">
                                    {pct}%
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>
            {isHost && poll.open && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                        void run(() =>
                            api('DELETE', `/livecast/${streamId}/poll`),
                        )
                    }
                    className="h-8 rounded-lg px-2 text-xs font-semibold text-white/70 hover:bg-white/[0.06]"
                >
                    {tr('Підбити підсумок зараз')}
                </button>
            )}
        </div>
    );
}

/** Гість в ефірі: глядач проситься, ведучий кличе. */
export function GuestsPanel({
    streamId,
    guests,
    isHost,
    signedIn,
    onState,
    onAirChanged,
}: {
    streamId: number;
    guests: StreamGuests;
    isHost: boolean;
    signedIn: boolean;
    onState: (s: unknown) => void;
    onAirChanged: (onAir: boolean) => void;
}) {
    const [busy, setBusy] = useState(false);
    const onAir = guests.mine === 'on_air';

    useEffect(() => {
        onAirChanged(onAir);
    }, [onAir, onAirChanged]);

    const run = async (
        method: 'POST' | 'DELETE',
        path: string,
        body?: Record<string, unknown>,
    ) => {
        setBusy(true);
        try {
            onState(await api(method, `/livecast/${streamId}${path}`, body));
        } catch (e) {
            fail(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-2 rounded-2xl bg-white/[0.04] p-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
                <Mic className="size-4 text-primary" />
                {tr('Гості в ефірі')}
            </p>
            {guests.on_air.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                    {guests.on_air.map((g) => (
                        <li
                            key={g.user.id}
                            className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 py-1 pr-2 pl-1 text-xs text-emerald-100"
                        >
                            <UserAvatar user={g.user} size="xs" />
                            {g.user.name}
                            {isHost && (
                                <button
                                    type="button"
                                    aria-label={tr('Прибрати з ефіру')}
                                    onClick={() =>
                                        void run(
                                            'DELETE',
                                            `/guests/${g.user.id}`,
                                        )
                                    }
                                    className="text-emerald-100/70 hover:text-white"
                                >
                                    <X className="size-3.5" />
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {isHost ? (
                guests.queue.length === 0 ? (
                    <p className="text-xs text-white/45">
                        {tr('Поки ніхто не проситься в ефір.')}
                    </p>
                ) : (
                    <ul className="space-y-1.5">
                        {guests.queue.map((g) => (
                            <li
                                key={g.user.id}
                                className="flex items-center gap-2"
                            >
                                <UserAvatar user={g.user} size="sm" />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm text-white">
                                        {g.user.name}
                                    </p>
                                    {g.note && (
                                        <p className="truncate text-xs text-white/45">
                                            {formatText(g.note)}
                                        </p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                        void run('POST', `/guests/${g.user.id}`)
                                    }
                                    className="h-8 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground"
                                >
                                    {tr('Покликати')}
                                </button>
                            </li>
                        ))}
                    </ul>
                )
            ) : !signedIn ? null : onAir ? (
                <div className="flex items-center gap-2 text-sm text-emerald-200">
                    <Check className="size-4" />
                    <span className="flex-1">
                        {tr('Ви в ефірі — увімкніть мікрофон')}
                    </span>
                    <button
                        type="button"
                        onClick={() => void run('DELETE', '/guests')}
                        className="h-8 rounded-lg px-2 text-xs text-white/70 hover:bg-white/[0.06]"
                    >
                        {tr('Вийти з ефіру')}
                    </button>
                </div>
            ) : guests.mine === 'waiting' ? (
                <div className="flex items-center gap-2 text-sm text-white/70">
                    <span className="flex-1">
                        {tr('Ви в черзі — ведучий покличе')}
                    </span>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run('DELETE', '/guests')}
                        className="h-8 rounded-lg px-2 text-xs text-white/70 hover:bg-white/[0.06]"
                    >
                        {tr('Скасувати')}
                    </button>
                </div>
            ) : (
                <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                        void run('POST', '/guests', { camera: false })
                    }
                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-white/[0.08] px-3 text-sm font-semibold text-white"
                >
                    <UserPlus className="size-4" />
                    {tr('Проситися в ефір')}
                </button>
            )}
        </div>
    );
}

type RaidTarget = {
    id: number;
    title: string;
    category: string | null;
    host: UserCard | null;
    friend: boolean;
};

/** Ведучий: завершити ефір рейдом — повести глядачів до іншого стримера. */
export function RaidButton({ streamId }: { streamId: number }) {
    const [open, setOpen] = useState(false);
    const [targets, setTargets] = useState<RaidTarget[] | null>(null);

    const load = async () => {
        setOpen(true);
        try {
            const r = await api<{ targets: RaidTarget[] }>(
                'GET',
                `/livecast/${streamId}/raid-targets`,
            );
            setTargets(r.targets);
        } catch (e) {
            fail(e);
        }
    };

    const raid = async (t: RaidTarget) => {
        try {
            await api('POST', `/livecast/${streamId}/raid`, { target: t.id });
            toast.success(
                tr('Рейд пішов до {name}', { name: t.host?.name ?? t.title }),
            );
            router.visit(`/livecast/${t.id}`);
        } catch (e) {
            fail(e);
        }
    };

    if (!open) {
        return (
            <button
                type="button"
                onClick={() => void load()}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white/[0.08] px-4 text-sm font-semibold text-white"
            >
                <Rocket className="size-4" />
                {tr('Рейд')}
            </button>
        );
    }

    return (
        <div className="w-full space-y-2 rounded-2xl bg-white/[0.04] p-3">
            <div className="flex items-center gap-2">
                <Rocket className="size-4 text-primary" />
                <p className="flex-1 text-sm font-semibold text-white">
                    {tr('Куди повести глядачів?')}
                </p>
                <button
                    type="button"
                    aria-label={tr('Закрити')}
                    onClick={() => setOpen(false)}
                    className="text-white/50 hover:text-white"
                >
                    <X className="size-4" />
                </button>
            </div>
            {targets === null ? (
                <p className="text-xs text-white/45">{tr('Завантаження…')}</p>
            ) : targets.length === 0 ? (
                <p className="text-xs text-white/45">
                    {tr('Зараз більше ніхто не в ефірі.')}
                </p>
            ) : (
                <ul className="space-y-1.5">
                    {targets.map((t) => (
                        <li key={t.id} className="flex items-center gap-2">
                            {t.host && <UserAvatar user={t.host} size="sm" />}
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm text-white">
                                    {t.title}
                                </p>
                                <p className="truncate text-xs text-white/45">
                                    {t.host?.name}
                                    {t.friend ? ` · ${tr('друг')}` : ''}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => void raid(t)}
                                className="h-8 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground"
                            >
                                {tr('Рейдити')}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <p className="text-xs text-white/40">
                {tr(
                    'Ваш ефір завершиться, глядачі побачать перехід, а стример — «вас рейдять».',
                )}
            </p>
        </div>
    );
}

/** Глядачам завершеного ефіру: куди пішов рейд. */
export function RaidBanner({ raid }: { raid: RaidCard }) {
    return (
        <Link
            href={`/livecast/${raid.id}`}
            className="flex items-center gap-3 rounded-2xl bg-primary/15 p-3 text-sm text-white hover:bg-primary/20"
        >
            <Rocket className="size-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
                {tr('Рейд! Ефір продовжується у {name}', {
                    name: raid.host?.name ?? raid.title,
                })}
            </span>
            <span className="font-semibold">{tr('Перейти')}</span>
        </Link>
    );
}

type Summary = {
    duration_minutes: number;
    peak_viewers: number;
    likes: number;
    chat: number;
    gifts: number;
    chatters: number;
    subscribers: number;
    top_chatters: { user: UserCard | null; messages: number }[];
    goals: StreamGoal[];
    recording: { id: number; status: string; url: string } | null;
    highlights: Highlight[] | null;
    cover: string | null;
};

type Highlight = {
    index: number;
    at: number;
    label: string;
    score: number;
    url: string | null;
    can_cut: boolean;
};

const stamp = (s: number) =>
    `${Math.floor(s / 3600) > 0 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** ШІ-таймкоди ефіру: сплески чату з назвами; «Нарізати» — у «Моменти» з запису. */
function StreamHighlights({
    streamId,
    initial,
}: {
    streamId: number;
    initial: Highlight[];
}) {
    const [items, setItems] = useState(initial);
    const [busy, setBusy] = useState<number | 'all' | null>(null);
    const [cut, setCut] = useState<number[]>([]);

    const again = () => {
        setBusy('all');
        api<{ highlights: Highlight[] }>(
            'POST',
            `/livecast/${streamId}/highlights`,
        )
            .then((r) => setItems(r.highlights))
            .catch(fail)
            .finally(() => setBusy(null));
    };
    const cutOne = (h: Highlight) => {
        setBusy(h.index);
        api<{ moment: number | null }>(
            'POST',
            `/livecast/${streamId}/highlights/${h.index}/cut`,
        )
            .then(() => {
                setCut((c) => [...c, h.index]);
                toast.success(
                    tr('Нарізаємо — за хвилину «Момент» з’явиться в розділі.'),
                );
            })
            .catch(fail)
            .finally(() => setBusy(null));
    };

    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                <p className="flex-1 text-sm font-semibold text-white">
                    {tr('ШІ-таймкоди')}
                </p>
                <button
                    type="button"
                    disabled={busy !== null}
                    onClick={again}
                    className="text-xs text-white/60 hover:text-white disabled:opacity-50"
                >
                    {busy === 'all' ? tr('Шукаємо…') : tr('Знайти ще раз')}
                </button>
            </div>
            {items.length === 0 ? (
                <p className="text-xs text-white/50">
                    {tr(
                        'Яскравих сплесків не знайшли: чат і подарунки йшли рівно. Мітки глядачів у записі допоможуть.',
                    )}
                </p>
            ) : (
                <ul className="space-y-1.5">
                    {items.map((h) => (
                        <li
                            key={h.index}
                            className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-3 py-2"
                        >
                            {h.url ? (
                                <Link
                                    href={h.url}
                                    className="font-mono text-xs text-primary tabular-nums"
                                >
                                    {stamp(h.at)}
                                </Link>
                            ) : (
                                <span className="font-mono text-xs text-white/60 tabular-nums">
                                    {stamp(h.at)}
                                </span>
                            )}
                            <span className="min-w-0 flex-1 truncate text-sm text-white">
                                {h.label}
                            </span>
                            {h.can_cut && (
                                <button
                                    type="button"
                                    disabled={
                                        busy !== null || cut.includes(h.index)
                                    }
                                    onClick={() => cutOne(h)}
                                    className="inline-flex h-7 items-center gap-1 rounded-lg bg-white/[0.08] px-2 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                    {cut.includes(h.index) ? (
                                        <Check className="size-3.5" />
                                    ) : (
                                        <Scissors className="size-3.5" />
                                    )}
                                    {cut.includes(h.index)
                                        ? tr('У «Моментах»')
                                        : tr('Нарізати')}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/** ШІ-обкладинка: ефір, допис чи «Момент» у стилі гри з підписом. */
function CoverButton({
    target,
    id,
    title,
    game,
    onDone,
    className,
}: {
    target: 'livecast' | 'moment' | 'post';
    id?: number;
    title?: string;
    game?: string | null;
    onDone: (url: string) => void;
    className?: string;
}) {
    const on = usePlugin('stream_covers');
    const [busy, setBusy] = useState(false);
    if (!on) return null;

    return (
        <button
            type="button"
            disabled={busy}
            onClick={() => {
                setBusy(true);
                api<{ url: string }>('POST', '/covers', {
                    target,
                    id,
                    title,
                    game: game ?? undefined,
                })
                    .then((r) => onDone(r.url))
                    .catch(fail)
                    .finally(() => setBusy(false));
            }}
            className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.08] px-3 text-sm font-semibold text-white disabled:opacity-50',
                className,
            )}
        >
            <ImagePlus className="size-4" />
            {busy ? tr('Малюємо…') : tr('ШІ-обкладинка')}
        </button>
    );
}

/** Ведучому після ефіру: підсумок і «Опублікувати в стрічці». */
export function StreamSummary({ streamId }: { streamId: number }) {
    const mediaKit = usePlugin('media_kit');
    const [summary, setSummary] = useState<Summary | null>(null);
    const [posted, setPosted] = useState<string | null>(null);

    useEffect(() => {
        api<{ summary: Summary }>('GET', `/livecast/${streamId}/summary`)
            .then((r) => setSummary(r.summary))
            .catch(() => setSummary(null));
    }, [streamId]);

    if (!summary) return null;

    const stats: [string, number][] = [
        [tr('хвилин'), summary.duration_minutes],
        [tr('глядачів на піку'), summary.peak_viewers],
        [tr('вподобань'), summary.likes],
        [tr('повідомлень'), summary.chat],
        [tr('подарунків'), summary.gifts],
        [tr('нових підписників'), summary.subscribers],
    ];

    return (
        <div className="space-y-3 rounded-2xl bg-white/[0.04] p-4">
            <p className="font-display text-lg font-bold text-white">
                {tr('Підсумок ефіру')}
            </p>
            <dl className="grid grid-cols-3 gap-2">
                {stats.map(([label, n]) => (
                    <div
                        key={label}
                        className="rounded-xl bg-white/[0.04] px-3 py-2"
                    >
                        <dd className="font-display text-xl font-bold text-white tabular-nums">
                            {n}
                        </dd>
                        <dt className="text-xs text-white/50">{label}</dt>
                    </div>
                ))}
            </dl>
            {summary.top_chatters.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
                    {tr('Найактивніші в чаті:')}
                    {summary.top_chatters.map(
                        (t) =>
                            t.user && (
                                <span
                                    key={t.user.id}
                                    className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] py-0.5 pr-2 pl-0.5"
                                >
                                    <UserAvatar user={t.user} size="xs" />
                                    {t.user.name} · {t.messages}
                                </span>
                            ),
                    )}
                </div>
            )}
            <GoalBars goals={summary.goals} />
            {summary.highlights && (
                <StreamHighlights
                    streamId={streamId}
                    initial={summary.highlights}
                />
            )}
            {summary.cover && (
                <img
                    src={thumb(summary.cover, 640)}
                    alt={tr('Обкладинка ефіру')}
                    className="aspect-video w-full rounded-xl object-cover"
                />
            )}
            <div className="flex flex-wrap gap-2">
                <CoverButton
                    target="livecast"
                    id={streamId}
                    onDone={(url) =>
                        setSummary((s) => (s ? { ...s, cover: url } : s))
                    }
                />
                {mediaKit && (
                    <Link
                        href="/media-kit"
                        className="h-9 rounded-xl bg-white/[0.08] px-3 text-sm leading-9 font-semibold text-white"
                    >
                        {tr('Медіакит')}
                    </Link>
                )}
                {summary.recording && (
                    <Link
                        href={summary.recording.url}
                        className="h-9 rounded-xl bg-white/[0.08] px-3 text-sm leading-9 font-semibold text-white"
                    >
                        {tr('Запис ефіру')}
                    </Link>
                )}
                {posted ? (
                    <Link
                        href={posted}
                        className="h-9 rounded-xl px-3 text-sm leading-9 text-emerald-300"
                    >
                        {tr('Опубліковано — відкрити')}
                    </Link>
                ) : (
                    <button
                        type="button"
                        onClick={() =>
                            api<{ post: { url: string } }>(
                                'POST',
                                `/livecast/${streamId}/summary/publish`,
                            )
                                .then((r) => setPosted(r.post.url))
                                .catch(fail)
                        }
                        className="h-9 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground"
                    >
                        {tr('Поділитися в стрічці')}
                    </button>
                )}
            </div>
        </div>
    );
}

export type ScheduleItem = {
    id: number;
    title: string;
    category: string | null;
    starts_at: string;
    announced: boolean;
    host: UserCard;
};

const when = (iso: string) =>
    new Date(iso).toLocaleString('uk-UA', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });

/** Розклад ефірів: найближчі в усіх + запланувати свій (автоанонс за годину). */
export function ScheduleSection({ upcoming }: { upcoming: ScheduleItem[] }) {
    const on = usePlugin('livecast_schedule');
    const [mine, setMine] = useState<ScheduleItem[] | null>(null);
    const [title, setTitle] = useState('');
    const [at, setAt] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!on) return;
        api<{ mine: ScheduleItem[] }>('GET', '/livecast/schedule')
            .then((r) => setMine(r.mine))
            .catch(() => setMine([]));
    }, [on]);

    if (!on) return null;

    const add = async (e: FormEvent) => {
        e.preventDefault();
        if (!title.trim() || !at) return;
        setBusy(true);
        try {
            const r = await api<{ mine: ScheduleItem[] }>(
                'POST',
                '/livecast/schedule',
                {
                    title,
                    starts_at: new Date(at).toISOString(),
                },
            );
            setMine(r.mine);
            setTitle('');
            setAt('');
            toast.success(tr('Заплановано — анонс вийде за годину до старту'));
            router.reload({ only: ['upcoming'] });
        } catch (err) {
            fail(err);
        } finally {
            setBusy(false);
        }
    };

    const remove = async (id: number) => {
        try {
            const r = await api<{ mine: ScheduleItem[] }>(
                'DELETE',
                `/livecast/schedule/${id}`,
            );
            setMine(r.mine);
            router.reload({ only: ['upcoming'] });
        } catch (err) {
            fail(err);
        }
    };

    return (
        <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white/70">
                <CalendarClock className="size-4" />
                {tr('Розклад ефірів')}
            </h2>
            {upcoming.length > 0 && (
                <ul className="grid gap-2 sm:grid-cols-2">
                    {upcoming.map((s) => (
                        <li
                            key={s.id}
                            className="gc-solid flex items-center gap-3 rounded-2xl p-3"
                        >
                            <UserAvatar user={s.host} size="sm" />
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-white">
                                    {s.title}
                                </p>
                                <p className="truncate text-xs text-white/45">
                                    {s.host.name} · {when(s.starts_at)}
                                    {s.category ? ` · ${s.category}` : ''}
                                </p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            <form
                onSubmit={add}
                className="gc-solid flex flex-wrap items-end gap-2 rounded-2xl p-3"
            >
                <label className="min-w-0 flex-1 space-y-1 text-xs text-white/55">
                    {tr('Запланувати свій ефір')}
                    <Input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={tr('Назва ефіру')}
                        maxLength={80}
                    />
                </label>
                <Input
                    type="datetime-local"
                    value={at}
                    onChange={(e) => setAt(e.target.value)}
                    aria-label={tr('Початок')}
                    className="w-full sm:w-auto"
                />
                <button
                    type="submit"
                    disabled={busy}
                    className="h-9 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                >
                    {tr('Запланувати')}
                </button>
                <p className="w-full text-xs text-white/40">
                    {tr(
                        'За годину до старту — анонс у стрічці, друзям — сповіщення.',
                    )}
                </p>
                {mine && mine.length > 0 && (
                    <ul className="w-full space-y-1">
                        {mine.map((s) => (
                            <li
                                key={s.id}
                                className="flex items-center gap-2 text-sm text-white/80"
                            >
                                <span className="min-w-0 flex-1 truncate">
                                    {when(s.starts_at)} · {s.title}
                                    {s.announced
                                        ? ` · ${tr('анонсовано')}`
                                        : ''}
                                </span>
                                <button
                                    type="button"
                                    aria-label={tr('Скасувати')}
                                    onClick={() => void remove(s.id)}
                                    className="grid size-8 place-items-center rounded-lg text-white/50 hover:bg-white/[0.06]"
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </form>
        </section>
    );
}
