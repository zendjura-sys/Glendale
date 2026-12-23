import { thumb } from '@/lib/thumb';
import { Head, Link, router } from '@inertiajs/react';
import {
    CalendarClock,
    Copy,
    Dumbbell,
    Flame,
    Gamepad2,
    IdCard,
    Loader2,
    MapPin,
    PenTool,
    Search,
    Swords,
    Trophy,
    UserPlus,
    Users,
    Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

type Card = {
    id: number;
    name: string;
    username: string;
    avatar_url: string | null;
};
type GameOption = { slug: string; name: string; cover: string | null };
type PlayNowState = {
    searching: boolean;
    game: GameOption | null;
    size: number | null;
    expires_at: string | null;
    waiting: number;
    party: {
        id: number;
        href: string;
        title: string;
        voice_room: { id: number; name: string };
    } | null;
    sizes: number[];
};
type Best = {
    day: number;
    day_label: string;
    hour: number;
    count: number;
    people: Card[];
};
type Training = {
    id: number;
    title: string;
    game: string | null;
    day_label: string;
    time: string;
    streak: number;
    best_streak: number;
    today: boolean;
    checked: boolean;
    mine: boolean;
    last: string;
    members: (Card & { came: boolean })[];
};
type Challenge = {
    id: number;
    title: string;
    game: string | null;
    source: 'manual' | 'faceit';
    ends_at: string;
    closed: boolean;
    winner: Card | null;
    post_id: number | null;
    table: (Card & { score: number; me: boolean })[];
};
type FriendsGame = {
    game: { id: number; slug: string; name: string; cover: string | null };
    now: number;
    friends: (Card & { now: boolean })[];
};
type Nearby = {
    mine: {
        city: string;
        district: string | null;
        server: string | null;
        meetups: boolean;
    } | null;
    people: (Card & {
        city: string;
        district: string | null;
        server: string | null;
        same_server: boolean;
        meetups: boolean;
    })[];
};
type Account = {
    platform: string;
    name: string;
    hint: string;
    mobile: boolean;
    value: string;
    note: string | null;
};
type Platform = { key: string; name: string; hint: string; mobile: boolean };
type BoardCard = {
    id: number;
    title: string;
    map_label: string;
    count: number;
};
type Target = { kind: 'family' | 'clan'; id: number; name: string };
type Recruit = Card & {
    games: string[];
    roles: string[];
    ranks: Record<string, string>;
    hours_week: number | null;
    mic: boolean;
    times: string[];
    skill: string | null;
    reputation: string;
};
type Hub = {
    features: string[];
    play_now: PlayNowState | null;
    games: GameOption[];
    hours: { mine: [number, number][]; best: Best[]; days: string[] } | null;
    trainings: Training[] | null;
    challenges: Challenge[] | null;
    friends_playing: FriendsGame[] | null;
    nearby: Nearby | null;
    boards: BoardCard[] | null;
    maps: { key: string; game: string; name: string }[];
    accounts: Account[] | null;
    platforms: Platform[];
    recruit: {
        on: boolean;
        roles: string[];
        ranks: Record<string, string>;
        hours_week: number | null;
        has_profile: boolean;
        targets: Target[];
    } | null;
    reputation: { level: string; label: string; reviews: number } | null;
    friends: Card[];
    challenge_days: number[];
};

const field =
    'h-10 w-full rounded-control bg-white/[0.06] px-3 text-sm text-white ring-1 ring-white/10 placeholder:text-white/35 focus:ring-indigo-400/60 focus:outline-none [&>option]:bg-[#11141f]';

function errorText(e: unknown): string {
    return e instanceof Error && e.message
        ? e.message
        : tr('Не вдалося. Спробуйте ще раз.');
}

function Section({
    id,
    icon,
    title,
    hint,
    children,
    aside,
}: {
    id: string;
    icon: ReactNode;
    title: string;
    hint?: string;
    children: ReactNode;
    aside?: ReactNode;
}) {
    return (
        <section
            id={id}
            className="gc-solid scroll-mt-20 rounded-2xl p-4 sm:p-5"
        >
            <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white [&_svg]:size-5 [&_svg]:text-indigo-300">
                        {icon}
                        {tr(title)}
                    </h2>
                    {hint && (
                        <p className="mt-0.5 text-sm text-white/50">
                            {tr(hint)}
                        </p>
                    )}
                </div>
                {aside}
            </div>
            {children}
        </section>
    );
}

function Chip({
    on,
    onClick,
    children,
}: {
    on: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={on}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm transition-colors ${on ? 'bg-indigo-500/25 text-white ring-1 ring-indigo-400/70' : 'bg-white/[0.05] text-white/70 ring-1 ring-white/10 hover:bg-white/10'}`}
        >
            {children}
        </button>
    );
}

function Avatar({ user, dim = false }: { user: Card; dim?: boolean }) {
    return (
        <img
            src={user.avatar_url ?? '/images/avatar.png'}
            alt={user.name}
            title={user.name}
            className={`size-8 shrink-0 rounded-full object-cover ring-2 ring-(--gc-l1) ${dim ? 'opacity-35 grayscale' : ''}`}
        />
    );
}

function Primary({
    children,
    onClick,
    busy = false,
    disabled = false,
}: {
    children: ReactNode;
    onClick: () => void;
    busy?: boolean;
    disabled?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={busy || disabled}
            className="gc-pill-primary inline-flex items-center gap-2"
        >
            {busy && <Loader2 className="size-4 animate-spin" />}
            {children}
        </button>
    );
}

function FriendPicker({
    friends,
    value,
    onChange,
}: {
    friends: Card[];
    value: number[];
    onChange: (ids: number[]) => void;
}) {
    if (friends.length === 0) {
        return (
            <p className="text-sm text-white/45">
                {tr('Додайте друзів, щоб покликати їх.')}
            </p>
        );
    }
    return (
        <div className="flex gap-2 overflow-x-auto pb-1">
            {friends.map((f) => (
                <Chip
                    key={f.id}
                    on={value.includes(f.id)}
                    onClick={() =>
                        onChange(
                            value.includes(f.id)
                                ? value.filter((x) => x !== f.id)
                                : [...value, f.id],
                        )
                    }
                >
                    {f.name}
                </Chip>
            ))}
        </div>
    );
}

/** «Хочу грати зараз»: одна кнопка — підбір 1–4 людей у ту саму гру за хвилину. */
function PlayNow({
    initial,
    games,
}: {
    initial: PlayNowState;
    games: GameOption[];
}) {
    const [state, setState] = useState(initial);
    const [game, setGame] = useState(
        initial.game?.slug ?? games[0]?.slug ?? '',
    );
    const [size, setSize] = useState(initial.size ?? 1);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!state.searching) return;
        const timer = window.setInterval(() => {
            void api<PlayNowState>('GET', '/party/play-now')
                .then(setState)
                .catch(() => undefined);
        }, 4000);
        return () => window.clearInterval(timer);
    }, [state.searching]);

    const start = () => {
        setBusy(true);
        api<PlayNowState>('POST', '/party/play-now', { game, size })
            .then(setState)
            .catch((e) => toast.error(errorText(e)))
            .finally(() => setBusy(false));
    };
    const stop = () =>
        void api<PlayNowState>('DELETE', '/party/play-now').then(setState);

    if (state.party) {
        return (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-400/10 p-3 ring-1 ring-emerald-400/30">
                <div>
                    <p className="font-semibold text-white">
                        {tr('Паті зібрана!')}
                    </p>
                    <p className="text-sm text-white/60">{state.party.title}</p>
                </div>
                <div className="flex gap-2">
                    <Link
                        href={`${state.party.href}?voice=${state.party.voice_room.id}`}
                        className="gc-pill-primary"
                    >
                        {tr('Зайти в голосову')}
                    </Link>
                    <button
                        type="button"
                        onClick={stop}
                        className="text-sm text-white/55 hover:text-white"
                    >
                        {tr('Шукати ще')}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
                {games.map((g) => (
                    <Chip
                        key={g.slug}
                        on={game === g.slug}
                        onClick={() => setGame(g.slug)}
                    >
                        {g.name}
                    </Chip>
                ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-white/55">
                    {tr('Скільки людей шукати')}
                </span>
                {state.sizes.map((n) => (
                    <Chip key={n} on={size === n} onClick={() => setSize(n)}>
                        +{n}
                    </Chip>
                ))}
            </div>
            {state.searching ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-indigo-500/10 p-3 ring-1 ring-indigo-400/30">
                    <p className="flex items-center gap-2 text-sm text-white">
                        <Loader2 className="size-4 animate-spin text-indigo-300" />
                        {tr('Шукаємо тімейтів у {game}… у черзі: {n}', {
                            game: state.game?.name ?? '',
                            n: state.waiting,
                        })}
                    </p>
                    <button
                        type="button"
                        onClick={stop}
                        className="text-sm text-white/60 hover:text-white"
                    >
                        {tr('Скасувати')}
                    </button>
                </div>
            ) : (
                <Primary onClick={start} busy={busy} disabled={!game}>
                    <Zap className="size-4" />
                    {tr('Хочу грати зараз')}
                </Primary>
            )}
        </div>
    );
}

/** «Коли я вільний»: сітка 7 днів × години вечора, найкращий час із друзями. */
function Hours({ initial }: { initial: NonNullable<Hub['hours']> }) {
    const [mine, setMine] = useState(
        () => new Set(initial.mine.map(([d, h]) => `${d}-${h}`)),
    );
    const [best, setBest] = useState(initial.best);
    const [dirty, setDirty] = useState(false);
    const hours = Array.from({ length: 24 }, (_, i) => (i + 8) % 24).slice(
        0,
        18,
    );
    const toggle = (d: number, h: number) => {
        const next = new Set(mine);
        const k = `${d}-${h}`;
        if (next.has(k)) next.delete(k);
        else next.add(k);
        setMine(next);
        setDirty(true);
    };
    const save = () =>
        void api<NonNullable<Hub['hours']>>('PUT', '/party/hours', {
            slots: [...mine].map((k) => k.split('-').map(Number)),
        })
            .then((r) => {
                setBest(r.best);
                setDirty(false);
                toast.success(tr('Години збережено'));
            })
            .catch((e) => toast.error(errorText(e)));

    return (
        <div className="space-y-3">
            <div className="overflow-x-auto">
                <table className="border-separate border-spacing-0.5 text-[11px] text-white/45">
                    <thead>
                        <tr>
                            <th />
                            {hours.map((h) => (
                                <th key={h} className="w-6 font-normal">
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {initial.days.map((day, d) => (
                            <tr key={day}>
                                <th className="pr-1 text-left font-normal">
                                    {tr(day)}
                                </th>
                                {hours.map((h) => {
                                    const on = mine.has(`${d}-${h}`);
                                    return (
                                        <td key={h}>
                                            <button
                                                type="button"
                                                aria-label={`${day} ${h}:00`}
                                                aria-pressed={on}
                                                onClick={() => toggle(d, h)}
                                                className={`block size-6 rounded-md ${on ? 'bg-indigo-400' : 'bg-white/[0.06] hover:bg-white/15'}`}
                                            />
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {dirty && <Primary onClick={save}>{tr('Зберегти години')}</Primary>}
            {best.length > 0 ? (
                <div className="grid gap-2 sm:grid-cols-3">
                    {best.map((b) => (
                        <div
                            key={`${b.day}-${b.hour}`}
                            className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07]"
                        >
                            <p className="font-semibold text-white">
                                {tr(b.day_label)}, {b.hour}:00
                            </p>
                            <p className="text-xs text-white/50">
                                {tr('Вільні друзі: {n}', { n: b.count })}
                            </p>
                            <div className="mt-2 flex -space-x-2">
                                {b.people.map((p) => (
                                    <Avatar key={p.id} user={p} />
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <p className="text-sm text-white/45">
                    {tr(
                        'Позначте свої години — порадимо час, коли вільно найбільше друзів.',
                    )}
                </p>
            )}
        </div>
    );
}

function Trainings({
    initial,
    friends,
    games,
}: {
    initial: Training[];
    friends: Card[];
    games: GameOption[];
}) {
    const [list, setList] = useState(initial);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        title: '',
        game: '',
        weekday: 1,
        time: '20:00',
        friends: [] as number[],
    });
    const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
    const create = () =>
        void api<{ trainings: Training[] }>('POST', '/party/trainings', form)
            .then((r) => {
                setList(r.trainings);
                setOpen(false);
            })
            .catch((e) => toast.error(errorText(e)));
    const checkin = (t: Training) =>
        void api<{ trainings: Training[] }>(
            'POST',
            `/party/trainings/${t.id}/checkin`,
        )
            .then((r) => setList(r.trainings))
            .catch((e) => toast.error(errorText(e)));

    return (
        <div className="space-y-3">
            {list.map((t) => (
                <div
                    key={t.id}
                    className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07]"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="font-semibold text-white">
                                {t.title}
                                {t.game && (
                                    <span className="text-white/45">
                                        {' '}
                                        · {t.game}
                                    </span>
                                )}
                            </p>
                            <p className="text-sm text-white/50">
                                {tr('Щотижня: {day} о {time}', {
                                    day: tr(t.day_label),
                                    time: t.time,
                                })}
                            </p>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-orange-400/15 px-2.5 py-1 text-sm font-semibold text-orange-200">
                            <Flame className="size-4" />
                            {tr('Серія: {n} тиж.', { n: t.streak })}
                        </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                            {t.members.map((m) => (
                                <Avatar key={m.id} user={m} dim={!m.came} />
                            ))}
                            <span className="ml-1 text-xs text-white/45">
                                {t.today
                                    ? tr('сьогодні')
                                    : tr('минулого разу: {n} з {all}', {
                                          n: t.members.filter((m) => m.came)
                                              .length,
                                          all: t.members.length,
                                      })}
                            </span>
                        </div>
                        {t.today &&
                            (t.checked ? (
                                <span className="text-sm text-emerald-300">
                                    {tr('Ви відмітились')}
                                </span>
                            ) : (
                                <Primary onClick={() => checkin(t)}>
                                    {tr('Був!')}
                                </Primary>
                            ))}
                    </div>
                </div>
            ))}
            {open ? (
                <div className="space-y-2 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.07]">
                    <input
                        className={field}
                        placeholder={tr('Назва, напр. «Аім»')}
                        value={form.title}
                        maxLength={80}
                        onChange={(e) =>
                            setForm({ ...form, title: e.target.value })
                        }
                    />
                    <div className="grid grid-cols-3 gap-2">
                        <select
                            aria-label={tr('День тижня')}
                            className={field}
                            value={form.weekday}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    weekday: Number(e.target.value),
                                })
                            }
                        >
                            {days.map((d, i) => (
                                <option key={d} value={i}>
                                    {tr(d)}
                                </option>
                            ))}
                        </select>
                        <input
                            aria-label={tr('Час')}
                            type="time"
                            className={field}
                            value={form.time}
                            onChange={(e) =>
                                setForm({ ...form, time: e.target.value })
                            }
                        />
                        <select
                            aria-label={tr('Гра')}
                            className={field}
                            value={form.game}
                            onChange={(e) =>
                                setForm({ ...form, game: e.target.value })
                            }
                        >
                            <option value="">{tr('Без гри')}</option>
                            {games.map((g) => (
                                <option key={g.slug} value={g.slug}>
                                    {g.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    <FriendPicker
                        friends={friends}
                        value={form.friends}
                        onChange={(ids) => setForm({ ...form, friends: ids })}
                    />
                    <Primary onClick={create} disabled={!form.title.trim()}>
                        {tr('Створити тренування')}
                    </Primary>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="text-sm font-semibold text-indigo-300 hover:text-indigo-200"
                >
                    + {tr('Нове тренування')}
                </button>
            )}
        </div>
    );
}

function Challenges({
    initial,
    friends,
    games,
    days,
}: {
    initial: Challenge[];
    friends: Card[];
    games: GameOption[];
    days: number[];
}) {
    const [list, setList] = useState(initial);
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState({
        title: tr('Хто більше перемог за тиждень'),
        game: '',
        days: 7,
        source: 'manual' as 'manual' | 'faceit',
        friends: [] as number[],
    });
    const create = () =>
        void api<{ challenges: Challenge[] }>('POST', '/party/challenges', form)
            .then((r) => {
                setList(r.challenges);
                setOpen(false);
            })
            .catch((e) => toast.error(errorText(e)));
    const score = (c: Challenge, delta: number) =>
        void api<{ challenges: Challenge[] }>(
            'POST',
            `/party/challenges/${c.id}/score`,
            { delta },
        )
            .then((r) => setList(r.challenges))
            .catch((e) => toast.error(errorText(e)));

    return (
        <div className="space-y-3">
            {list.map((c) => (
                <div
                    key={c.id}
                    className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07]"
                >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="font-semibold text-white">
                            {c.title}
                            {c.game && (
                                <span className="text-white/45">
                                    {' '}
                                    · {c.game}
                                </span>
                            )}
                        </p>
                        <span className="text-xs text-white/45">
                            {c.closed
                                ? c.winner
                                    ? tr('Переміг {name}', {
                                          name: c.winner.name,
                                      })
                                    : tr('Нічия')
                                : tr('до {date}', {
                                      date: new Date(c.ends_at).toLocaleString(
                                          undefined,
                                          {
                                              day: 'numeric',
                                              month: 'short',
                                              hour: '2-digit',
                                              minute: '2-digit',
                                          },
                                      ),
                                  })}
                            {c.source === 'faceit' && ' · Faceit'}
                        </span>
                    </div>
                    <ol className="mt-2 space-y-1">
                        {c.table.map((row, i) => (
                            <li
                                key={row.id}
                                className={`flex items-center gap-2 rounded-lg px-2 py-1 text-sm ${row.me ? 'bg-indigo-500/10' : ''}`}
                            >
                                <span className="w-5 text-white/40 tabular-nums">
                                    {i + 1}
                                </span>
                                <span className="min-w-0 flex-1 truncate text-white">
                                    {row.name}
                                </span>
                                <span className="font-semibold text-white tabular-nums">
                                    {row.score}
                                </span>
                                {row.me &&
                                    !c.closed &&
                                    c.source === 'manual' && (
                                        <span className="flex gap-1">
                                            <button
                                                type="button"
                                                aria-label={tr(
                                                    'Мінус перемога',
                                                )}
                                                onClick={() => score(c, -1)}
                                                className="size-7 rounded-full bg-white/[0.06] text-white/70 hover:bg-white/10"
                                            >
                                                −
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={tr('Плюс перемога')}
                                                onClick={() => score(c, 1)}
                                                className="size-7 rounded-full bg-indigo-500/30 text-white hover:bg-indigo-500/45"
                                            >
                                                +
                                            </button>
                                        </span>
                                    )}
                            </li>
                        ))}
                    </ol>
                </div>
            ))}
            {open ? (
                <div className="space-y-2 rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.07]">
                    <input
                        aria-label={tr('Назва виклику')}
                        className={field}
                        value={form.title}
                        maxLength={100}
                        onChange={(e) =>
                            setForm({ ...form, title: e.target.value })
                        }
                    />
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <select
                            aria-label={tr('Гра')}
                            className={field}
                            value={form.game}
                            onChange={(e) =>
                                setForm({ ...form, game: e.target.value })
                            }
                        >
                            <option value="">{tr('Будь-яка гра')}</option>
                            {games.map((g) => (
                                <option key={g.slug} value={g.slug}>
                                    {g.name}
                                </option>
                            ))}
                        </select>
                        <select
                            aria-label={tr('Тривалість')}
                            className={field}
                            value={form.days}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    days: Number(e.target.value),
                                })
                            }
                        >
                            {days.map((d) => (
                                <option key={d} value={d}>
                                    {tr('{n} дн.', { n: d })}
                                </option>
                            ))}
                        </select>
                        <select
                            aria-label={tr('Як рахувати')}
                            className={field}
                            value={form.source}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    source: e.target.value as
                                        | 'manual'
                                        | 'faceit',
                                })
                            }
                        >
                            <option value="manual">{tr('Рахуємо самі')}</option>
                            <option value="faceit">
                                {tr('Faceit (CS2) автоматично')}
                            </option>
                        </select>
                    </div>
                    <FriendPicker
                        friends={friends}
                        value={form.friends}
                        onChange={(ids) => setForm({ ...form, friends: ids })}
                    />
                    <Primary
                        onClick={create}
                        disabled={form.friends.length === 0}
                    >
                        {tr('Кинути виклик')}
                    </Primary>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="text-sm font-semibold text-indigo-300 hover:text-indigo-200"
                >
                    + {tr('Новий виклик')}
                </button>
            )}
        </div>
    );
}

function FriendsPlaying({ list }: { list: FriendsGame[] }) {
    const call = (slug: string) =>
        void api<{ href: string }>('POST', `/party/friends-playing/${slug}`)
            .then((r) => router.visit(r.href))
            .catch((e) => toast.error(errorText(e)));
    if (list.length === 0) {
        return (
            <p className="text-sm text-white/45">
                {tr('Друзі зараз грають у те саме, що й ви.')}
            </p>
        );
    }
    return (
        <div className="grid gap-2 sm:grid-cols-2">
            {list.map((row) => (
                <div
                    key={row.game.id}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07]"
                >
                    {row.game.cover ? (
                        <img
                            src={thumb(row.game.cover, 640)}
                            alt=""
                            className="size-12 shrink-0 rounded-lg object-cover"
                        />
                    ) : (
                        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-white/[0.06]">
                            <Gamepad2 className="size-5 text-white/50" />
                        </span>
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-white">
                            {row.game.name}
                        </p>
                        <p className="text-xs text-white/50">
                            {row.now > 0
                                ? tr('Зараз грають: {n}', { n: row.now })
                                : tr('Грають друзі: {n}', {
                                      n: row.friends.length,
                                  })}
                        </p>
                        <div className="mt-1 flex -space-x-2">
                            {row.friends.map((f) => (
                                <Avatar key={f.id} user={f} />
                            ))}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => call(row.game.slug)}
                        className="shrink-0 rounded-full bg-indigo-500/25 px-3 py-1.5 text-sm font-semibold text-white ring-1 ring-indigo-400/50 hover:bg-indigo-500/35"
                    >
                        {tr('Покликати в паті')}
                    </button>
                </div>
            ))}
        </div>
    );
}

function Boards({ list, maps }: { list: BoardCard[]; maps: Hub['maps'] }) {
    const [map, setMap] = useState(maps[0]?.key ?? 'blank');
    const create = () =>
        void api<{ id: number }>('POST', '/party/boards', { map })
            .then((b) => router.visit(`/party/boards/${b.id}`))
            .catch((e) => toast.error(errorText(e)));
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
                <select
                    aria-label={tr('Карта')}
                    className={`${field} w-auto`}
                    value={map}
                    onChange={(e) => setMap(e.target.value)}
                >
                    {maps.map((m) => (
                        <option key={m.key} value={m.key}>
                            {m.game ? `${m.game} · ${tr(m.name)}` : tr(m.name)}
                        </option>
                    ))}
                </select>
                <Primary onClick={create}>
                    <PenTool className="size-4" />
                    {tr('Нова розстановка')}
                </Primary>
            </div>
            {list.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-3">
                    {list.map((b) => (
                        <Link
                            key={b.id}
                            href={`/party/boards/${b.id}`}
                            className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07] hover:bg-white/[0.07]"
                        >
                            <p className="truncate font-semibold text-white">
                                {b.title}
                            </p>
                            <p className="text-xs text-white/45">
                                {b.map_label} ·{' '}
                                {tr('позначок: {n}', { n: b.count })}
                            </p>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    );
}

function NearbyBlock({ initial }: { initial: Nearby }) {
    const [state, setState] = useState(initial);
    const [form, setForm] = useState({
        city: initial.mine?.city ?? '',
        district: initial.mine?.district ?? '',
        server: initial.mine?.server ?? '',
        meetups: initial.mine?.meetups ?? false,
    });
    const save = () =>
        void api<Nearby>('PUT', '/party/nearby', form)
            .then(setState)
            .catch((e) => toast.error(errorText(e)));
    const off = () =>
        void api<Nearby>('DELETE', '/party/nearby').then(setState);

    return (
        <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
                <input
                    className={field}
                    placeholder={tr('Місто')}
                    value={form.city}
                    maxLength={60}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
                <input
                    className={field}
                    placeholder={tr('Район (необов’язково)')}
                    value={form.district}
                    maxLength={60}
                    onChange={(e) =>
                        setForm({ ...form, district: e.target.value })
                    }
                />
                <input
                    className={field}
                    placeholder={tr('Сервер гри (необов’язково)')}
                    value={form.server}
                    maxLength={60}
                    onChange={(e) =>
                        setForm({ ...form, server: e.target.value })
                    }
                />
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <Chip
                    on={form.meetups}
                    onClick={() => setForm({ ...form, meetups: !form.meetups })}
                >
                    {tr('Не проти зустрітися наживо')}
                </Chip>
                <Primary onClick={save} disabled={!form.city.trim()}>
                    {state.mine ? tr('Оновити') : tr('Показати мене поруч')}
                </Primary>
                {state.mine && (
                    <button
                        type="button"
                        onClick={off}
                        className="text-sm text-white/55 hover:text-white"
                    >
                        {tr('Вимкнути')}
                    </button>
                )}
            </div>
            {state.mine &&
                (state.people.length === 0 ? (
                    <p className="text-sm text-white/45">
                        {tr('Поки нікого поруч — запросіть друзів з міста.')}
                    </p>
                ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                        {state.people.map((p) => (
                            <Link
                                key={p.id}
                                href={`/${p.username}`}
                                className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07] hover:bg-white/[0.07]"
                            >
                                <Avatar user={p} />
                                <div className="min-w-0">
                                    <p className="truncate font-semibold text-white">
                                        {p.name}
                                    </p>
                                    <p className="truncate text-xs text-white/50">
                                        {[p.city, p.district, p.server]
                                            .filter(Boolean)
                                            .join(' · ')}
                                        {p.meetups && ` · ${tr('зустрічі')}`}
                                    </p>
                                </div>
                            </Link>
                        ))}
                    </div>
                ))}
            <p className="text-xs text-white/35">
                {tr(
                    'Видно лише місто й район — без точного місця. Вимкнути можна будь-коли.',
                )}
            </p>
        </div>
    );
}

function Finder({ platforms }: { platforms: Platform[] }) {
    const [platform, setPlatform] = useState('discord');
    const [handles, setHandles] = useState('');
    const [result, setResult] = useState<{
        found: (Card & { handle: string; state: string })[];
        missing: string[];
        invite_url: string;
        status?: string;
    } | null>(null);
    const find = () =>
        void api<NonNullable<typeof result>>('POST', '/party/finder', {
            platform,
            handles,
        })
            .then(setResult)
            .catch((e) => toast.error(errorText(e)));
    const steam = () =>
        void api<{
            status: string;
            people: { user: Card; state: string }[];
            invite_url: string;
        }>('GET', '/party/finder/steam')
            .then((r) =>
                setResult({
                    status: r.status,
                    found: r.people.map((p) => ({
                        ...p.user,
                        handle: 'Steam',
                        state: p.state,
                    })),
                    missing: [],
                    invite_url: r.invite_url,
                }),
            )
            .catch((e) => toast.error(errorText(e)));
    const add = (username: string) =>
        void api('POST', `/friends/${username}`)
            .then(() => toast.success(tr('Заявку надіслано')))
            .catch((e) => toast.error(errorText(e)));

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={steam}
                    className="rounded-full bg-white/[0.06] px-3 py-2 text-sm text-white ring-1 ring-white/10 hover:bg-white/10"
                >
                    {tr('Друзі зі Steam')}
                </button>
                <select
                    aria-label={tr('Платформа')}
                    className={`${field} w-auto`}
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                >
                    {platforms
                        .filter((p) => !p.mobile)
                        .map((p) => (
                            <option key={p.key} value={p.key}>
                                {p.name}
                            </option>
                        ))}
                </select>
            </div>
            <textarea
                data-plain
                className={`${field} h-20 py-2`}
                placeholder={tr('Нікнейми друзів — кожен з нового рядка')}
                value={handles}
                onChange={(e) => setHandles(e.target.value)}
            />
            <Primary onClick={find} disabled={!handles.trim()}>
                <Search className="size-4" />
                {tr('Знайти на GameCon')}
            </Primary>
            {result && (
                <div className="space-y-2">
                    {result.status === 'no_steam' && (
                        <p className="text-sm text-white/55">
                            {tr('Прив’яжіть Steam у налаштуваннях профілю.')}
                        </p>
                    )}
                    {result.status === 'private' && (
                        <p className="text-sm text-white/55">
                            {tr('Список друзів Steam закритий.')}
                        </p>
                    )}
                    {result.found.map((p) => (
                        <div
                            key={p.id}
                            className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/[0.07]"
                        >
                            <Avatar user={p} />
                            <Link
                                href={`/${p.username}`}
                                className="min-w-0 flex-1 truncate text-white"
                            >
                                {p.name}{' '}
                                <span className="text-white/40">
                                    {p.handle}
                                </span>
                            </Link>
                            {p.state === 'none' && (
                                <button
                                    type="button"
                                    onClick={() => add(p.username)}
                                    className="text-sm font-semibold text-indigo-300"
                                >
                                    {tr('Додати')}
                                </button>
                            )}
                        </div>
                    ))}
                    {result.missing.length > 0 && (
                        <p className="text-sm text-white/55">
                            {tr('Ще не на GameCon: {names}', {
                                names: result.missing.join(', '),
                            })}
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={() =>
                            void navigator.clipboard
                                .writeText(result.invite_url)
                                .then(() =>
                                    toast.success(tr('Посилання скопійовано')),
                                )
                        }
                        className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-300"
                    >
                        <Copy className="size-4" />
                        {tr('Скопіювати посилання-запрошення')}
                    </button>
                </div>
            )}
        </div>
    );
}

function Accounts({
    initial,
    platforms,
}: {
    initial: Account[];
    platforms: Platform[];
}) {
    const [list, setList] = useState(initial);
    const [platform, setPlatform] = useState(platforms[0]?.key ?? '');
    const [value, setValue] = useState('');
    const hint = platforms.find((p) => p.key === platform)?.hint ?? '';
    const save = () =>
        void api<{ accounts: Account[] }>('PUT', '/settings/game-accounts', {
            platform,
            value,
        })
            .then((r) => {
                setList(r.accounts);
                setValue('');
            })
            .catch((e) => toast.error(errorText(e)));
    const remove = (key: string) =>
        void api<{ accounts: Account[] }>(
            'DELETE',
            `/settings/game-accounts/${key}`,
        ).then((r) => setList(r.accounts));

    return (
        <div className="space-y-3">
            {list.length > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                    {list.map((a) => (
                        <div
                            key={a.platform}
                            className="flex items-center gap-2 rounded-xl bg-white/[0.04] p-2.5 ring-1 ring-white/[0.07]"
                        >
                            <div className="min-w-0 flex-1">
                                <p className="text-xs text-white/45">
                                    {a.name}
                                </p>
                                <p className="truncate font-mono text-sm text-white">
                                    {a.value}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label={tr('Копіювати')}
                                onClick={() =>
                                    void navigator.clipboard
                                        .writeText(a.value)
                                        .then(() =>
                                            toast.success(tr('Скопійовано')),
                                        )
                                }
                                className="grid size-8 place-items-center rounded-full bg-white/[0.06] text-white/70 hover:bg-white/10"
                            >
                                <Copy className="size-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => remove(a.platform)}
                                className="text-xs text-white/40 hover:text-white"
                            >
                                {tr('Прибрати')}
                            </button>
                        </div>
                    ))}
                </div>
            )}
            <div className="flex flex-wrap gap-2">
                <select
                    aria-label={tr('Платформа')}
                    className={`${field} w-auto`}
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                >
                    {platforms.map((p) => (
                        <option key={p.key} value={p.key}>
                            {p.name}
                        </option>
                    ))}
                </select>
                <input
                    className={`${field} min-w-0 flex-1`}
                    placeholder={tr(hint)}
                    value={value}
                    maxLength={64}
                    onChange={(e) => setValue(e.target.value)}
                />
                <Primary onClick={save} disabled={!value.trim()}>
                    {tr('Додати')}
                </Primary>
            </div>
        </div>
    );
}

function Recruit({
    initial,
    games,
}: {
    initial: NonNullable<Hub['recruit']>;
    games: GameOption[];
}) {
    const [form, setForm] = useState({
        recruit: initial.on,
        roles: initial.roles.join(', '),
        rank: Object.values(initial.ranks)[0] ?? '',
        rankGame: Object.keys(initial.ranks)[0] ?? games[0]?.name ?? '',
        hours_week: initial.hours_week ?? '',
    });
    const [query, setQuery] = useState({ game: '', role: '', mic: false });
    const [people, setPeople] = useState<Recruit[] | null>(null);
    const save = () =>
        void api('PUT', '/party/recruit', {
            recruit: form.recruit,
            roles: form.roles
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            ranks: form.rank ? { [form.rankGame]: form.rank } : {},
            hours_week: form.hours_week === '' ? null : Number(form.hours_week),
        })
            .then(() => toast.success(tr('Анкету збережено')))
            .catch((e) => toast.error(errorText(e)));
    const search = () => {
        const qs = new URLSearchParams();
        if (query.game) qs.set('game', query.game);
        if (query.role) qs.set('role', query.role);
        if (query.mic) qs.set('mic', '1');
        void api<{ people: Recruit[] }>('GET', `/party/recruits?${qs}`)
            .then((r) => setPeople(r.people))
            .catch((e) => toast.error(errorText(e)));
    };
    const invite = (p: Recruit, t: Target) =>
        void api<{ message: string }>('POST', `/party/recruits/${p.id}`, {
            kind: t.kind,
            id: t.id,
        })
            .then((r) => toast.success(tr(r.message)))
            .catch((e) => toast.error(errorText(e)));

    return (
        <div className="space-y-4">
            {initial.has_profile ? (
                <div className="space-y-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                        <input
                            className={field}
                            placeholder={tr('Ролі через кому: ентрі, саппорт…')}
                            value={form.roles}
                            onChange={(e) =>
                                setForm({ ...form, roles: e.target.value })
                            }
                        />
                        <input
                            className={field}
                            type="number"
                            min={0}
                            max={120}
                            placeholder={tr('Годин гри на тиждень')}
                            value={form.hours_week}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    hours_week: e.target.value,
                                })
                            }
                        />
                        <select
                            aria-label={tr('Гра для рангу')}
                            className={field}
                            value={form.rankGame}
                            onChange={(e) =>
                                setForm({ ...form, rankGame: e.target.value })
                            }
                        >
                            {games.map((g) => (
                                <option key={g.slug} value={g.name}>
                                    {g.name}
                                </option>
                            ))}
                        </select>
                        <input
                            className={field}
                            placeholder={tr('Ранг, напр. Faceit 8')}
                            value={form.rank}
                            maxLength={40}
                            onChange={(e) =>
                                setForm({ ...form, rank: e.target.value })
                            }
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <Chip
                            on={form.recruit}
                            onClick={() =>
                                setForm({ ...form, recruit: !form.recruit })
                            }
                        >
                            {tr('Шукаю клан чи сім’ю')}
                        </Chip>
                        <Primary onClick={save}>
                            {tr('Зберегти анкету')}
                        </Primary>
                    </div>
                </div>
            ) : (
                <Link
                    href="/party/match"
                    className="text-sm font-semibold text-indigo-300"
                >
                    {tr('Спершу заповніть анкету тімейта →')}
                </Link>
            )}
            {initial.targets.length > 0 && (
                <div className="space-y-2 border-t border-white/[0.07] pt-3">
                    <p className="text-sm font-semibold text-white">
                        {tr('Набір у ваш клан чи сім’ю')}
                    </p>
                    <div className="flex flex-wrap gap-2">
                        <select
                            aria-label={tr('Гра')}
                            className={`${field} w-auto`}
                            value={query.game}
                            onChange={(e) =>
                                setQuery({ ...query, game: e.target.value })
                            }
                        >
                            <option value="">{tr('Будь-яка гра')}</option>
                            {games.map((g) => (
                                <option key={g.slug} value={g.slug}>
                                    {g.name}
                                </option>
                            ))}
                        </select>
                        <input
                            className={`${field} w-40`}
                            placeholder={tr('Роль')}
                            value={query.role}
                            onChange={(e) =>
                                setQuery({ ...query, role: e.target.value })
                            }
                        />
                        <Chip
                            on={query.mic}
                            onClick={() =>
                                setQuery({ ...query, mic: !query.mic })
                            }
                        >
                            {tr('З мікрофоном')}
                        </Chip>
                        <Primary onClick={search}>
                            <Search className="size-4" />
                            {tr('Шукати')}
                        </Primary>
                    </div>
                    {people?.length === 0 && (
                        <p className="text-sm text-white/45">
                            {tr('Нікого за цими умовами.')}
                        </p>
                    )}
                    {people?.map((p) => (
                        <div
                            key={p.id}
                            className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/[0.07]"
                        >
                            <Avatar user={p} />
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold text-white">
                                    {p.name}
                                    {p.reputation === 'good' && (
                                        <span className="ml-2 text-xs text-emerald-300">
                                            {tr('Надійний тімейт')}
                                        </span>
                                    )}
                                </p>
                                <p className="truncate text-xs text-white/50">
                                    {[
                                        p.roles.join(', '),
                                        ...Object.entries(p.ranks).map(
                                            ([g, r]) => `${g}: ${r}`,
                                        ),
                                        p.hours_week
                                            ? tr('{n} год/тиж', {
                                                  n: p.hours_week,
                                              })
                                            : null,
                                        p.mic ? tr('мікрофон') : null,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            </div>
                            {initial.targets.map((t) => (
                                <button
                                    key={`${t.kind}-${t.id}`}
                                    type="button"
                                    onClick={() => invite(p, t)}
                                    className="rounded-full bg-indigo-500/25 px-3 py-1.5 text-sm text-white ring-1 ring-indigo-400/50 hover:bg-indigo-500/35"
                                >
                                    {tr('Покликати в «{name}»', {
                                        name: t.name,
                                    })}
                                </button>
                            ))}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

const NAV: { id: string; label: string; feature: string }[] = [
    { id: 'play', label: tr('Грати зараз'), feature: 'play_now' },
    { id: 'friends', label: 'Друзі грають', feature: 'friends_playing' },
    { id: 'hours', label: tr('Коли вільний'), feature: 'free_time' },
    { id: 'trainings', label: 'Тренування', feature: 'party_trainings' },
    { id: 'challenges', label: tr('Виклики'), feature: 'friend_challenges' },
    { id: 'boards', label: 'Тактика', feature: 'tactic_board' },
    { id: 'nearby', label: 'Поруч', feature: 'players_nearby' },
    { id: 'finder', label: 'Знайти друзів', feature: 'friend_finder' },
    { id: 'ids', label: tr('ID в іграх'), feature: 'game_accounts' },
    { id: 'recruit', label: tr('Анкета'), feature: 'player_recruit' },
];

/** «Паті й гра з друзями»: усе, щоб швидко зібратися й грати разом. */
export default function PartyHubPage({ hub }: { hub: Hub }) {
    const has = useMemo(() => new Set(hub.features), [hub.features]);

    return (
        <>
            <Head title={tr('Грати з друзями')} />
            <div className="mx-auto max-w-4xl space-y-3.5">
                <header className="gc-solid rounded-2xl p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-white">
                                <Users className="size-6 text-indigo-300" />
                                {tr('Грати з друзями')}
                            </h1>
                            <p className="mt-1 text-sm text-white/55">
                                {tr(
                                    'Підбір за хвилину, спільний час, тренування, виклики й тактика.',
                                )}
                            </p>
                        </div>
                        {hub.reputation && (
                            <span className="rounded-full bg-white/[0.05] px-3 py-1.5 text-sm text-white/75 ring-1 ring-white/10">
                                {tr(hub.reputation.label)}
                            </span>
                        )}
                    </div>
                    <nav className="mt-4 flex gap-2 overflow-x-auto pb-1">
                        {NAV.filter((n) => has.has(n.feature)).map((n) => (
                            <a
                                key={n.id}
                                href={`#${n.id}`}
                                className="shrink-0 rounded-full bg-white/[0.05] px-3 py-1.5 text-sm text-white/75 ring-1 ring-white/10 hover:bg-white/10"
                            >
                                {tr(n.label)}
                            </a>
                        ))}
                        <Link
                            href="/game-nights"
                            className="shrink-0 rounded-full bg-white/[0.05] px-3 py-1.5 text-sm text-white/75 ring-1 ring-white/10 hover:bg-white/10"
                        >
                            {tr('Ігровий вечір')}
                        </Link>
                    </nav>
                </header>

                {hub.play_now && (
                    <Section
                        id="play"
                        icon={<Zap />}
                        title="Хочу грати зараз"
                        hint={tr(
                            'Підберемо 1–4 людей онлайн у ту саму гру — і одразу голосова кімната.',
                        )}
                    >
                        <PlayNow initial={hub.play_now} games={hub.games} />
                    </Section>
                )}
                {hub.friends_playing && (
                    <Section
                        id="friends"
                        icon={<Gamepad2 />}
                        title="Друзі грають, а ви ні"
                    >
                        <FriendsPlaying list={hub.friends_playing} />
                    </Section>
                )}
                {hub.hours && (
                    <Section
                        id="hours"
                        icon={<CalendarClock />}
                        title={tr('Коли я вільний')}
                        hint={tr(
                            'Позначте години для гри — підкажемо найкращий час для паті.',
                        )}
                    >
                        <Hours initial={hub.hours} />
                    </Section>
                )}
                {hub.trainings && (
                    <Section
                        id="trainings"
                        icon={<Dumbbell />}
                        title={tr('Тренування з друзями')}
                        hint={tr(
                            'Серія росте, лише коли прийшли всі. Пропуск бачать усі.',
                        )}
                    >
                        <Trainings
                            initial={hub.trainings}
                            friends={hub.friends}
                            games={hub.games}
                        />
                    </Section>
                )}
                {hub.challenges && (
                    <Section
                        id="challenges"
                        icon={<Trophy />}
                        title={tr('Виклики між друзями')}
                        hint={tr('Переможця покажемо у стрічці.')}
                    >
                        <Challenges
                            initial={hub.challenges}
                            friends={hub.friends}
                            games={hub.games}
                            days={hub.challenge_days}
                        />
                    </Section>
                )}
                {hub.boards && (
                    <Section
                        id="boards"
                        icon={<Swords />}
                        title="Тактична дошка"
                        hint={tr(
                            'Малюйте всією паті наживо: стрілки, точки, гранати.',
                        )}
                    >
                        <Boards list={hub.boards} maps={hub.maps} />
                    </Section>
                )}
                {hub.nearby && (
                    <Section
                        id="nearby"
                        icon={<MapPin />}
                        title={tr('Хто поруч')}
                        hint={tr(
                            'Гравці з вашого міста й сервера: паті з низьким пінгом і зустрічі.',
                        )}
                    >
                        <NearbyBlock initial={hub.nearby} />
                    </Section>
                )}
                {has.has('friend_finder') && (
                    <Section
                        id="finder"
                        icon={<UserPlus />}
                        title={tr('Знайти друзів зі Steam, Discord, Xbox')}
                    >
                        <Finder platforms={hub.platforms} />
                    </Section>
                )}
                {hub.accounts && (
                    <Section
                        id="ids"
                        icon={<IdCard />}
                        title={tr('ID в іграх')}
                        hint={tr(
                            'Показуються на профілі — друзі копіюють одним натисканням.',
                        )}
                    >
                        <Accounts
                            initial={hub.accounts}
                            platforms={hub.platforms}
                        />
                    </Section>
                )}
                {hub.recruit && (
                    <Section
                        id="recruit"
                        icon={<Users />}
                        title={tr('Анкета гравця')}
                        hint={tr(
                            'Ролі, ранги й години — клани й сім’ї кличуть за анкетою.',
                        )}
                    >
                        <Recruit initial={hub.recruit} games={hub.games} />
                    </Section>
                )}
            </div>
        </>
    );
}
