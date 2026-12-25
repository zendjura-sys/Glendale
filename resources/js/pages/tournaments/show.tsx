import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    ArrowLeft,
    Check,
    Flag,
    Gift,
    Play,
    Share2,
    Trophy,
    Upload,
    UsersRound,
    X,
} from 'lucide-react';
import { useState } from 'react';
import {
    StatusPill,
    formatLabel,
    type EntryCard,
    type TournamentCard,
} from '@/components/tournaments/tournament-ui';
import { clockTime, formatDate, initials } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import {
    BroadcastEditor,
    BroadcastPanel,
    MvpVote,
    TournamentMoments,
    useLiveRefresh,
    type Broadcast,
    type Mvp,
    type TournamentMoment,
} from '@/components/tournaments/spectator';
import { MatchDialog } from '@/components/tournaments/match-dialog';
import { toast } from 'sonner';
import type { UserCard } from '@/types';

export type Match = {
    id: number;
    stage?: 'upper' | 'lower' | 'final' | 'swiss' | 'group';
    group?: number | null;
    done?: boolean;
    /** Режим глядача: матч наживо й поточний рахунок. */
    live?: boolean;
    live_score?: string | null;
    faceit?: boolean;
    round: number;
    slot: number;
    a: EntryCard | null;
    b: EntryCard | null;
    winner_id: number | null;
    score: string | null;
    /** Хто не з'явився: a, b або both. */
    absent?: 'a' | 'b' | 'both' | null;
    dispute?: { reason: string | null; by_entry: number | null } | null;
    /** Прогнози (№260): скільки за кожного й мій вибір; null — вимкнено. */
    prediction?: { a: number; b: number; mine: number | null } | null;
};

type Submission = {
    id: number;
    value: number;
    note: string | null;
    status: 'pending' | 'approved' | 'rejected';
    proof_url: string | null;
    entry: EntryCard | null;
    created_at: string;
};

type StageRow = {
    entry_id: number;
    entry: EntryCard | null;
    wins: number;
    losses: number;
    buchholz: number;
};

type Props = {
    tournament: TournamentCard & {
        swiss_rounds?: number | null;
        description: string | null;
        lower_is_better: boolean;
        organizer: UserCard | null;
        prize_given?: boolean;
        check_in?: boolean;
        disputable?: boolean;
    };
    entries: EntryCard[];
    rounds: Match[][];
    lower?: Match[][];
    final?: Match | null;
    groups?: { no: number; table: StageRow[]; matches: Match[] }[];
    standings?: StageRow[];
    spectator?: boolean;
    faceit?: boolean;
    broadcast?: Broadcast;
    moments?: TournamentMoment[];
    mvp?: Mvp;
    leaderboard: { place: number; entry: EntryCard; value: number }[];
    predictors?: {
        user: UserCard;
        points: number;
        hits: number;
        made: number;
    }[];
    winner: EntryCard | null;
    me: {
        entry_id: number | null;
        checked_in?: boolean;
        can_manage: boolean;
        families: { id: number; name: string }[];
        submissions: Submission[];
    };
    pending: Submission[];
};

const when = (iso: string) => `${formatDate(iso, false)}, ${clockTime(iso)}`;

const number = (value: number) =>
    value.toLocaleString(LOCALE, { maximumFractionDigits: 2 });

export function EntryAvatar({
    entry,
    className,
}: {
    entry: EntryCard;
    className?: string;
}) {
    return entry.avatar ? (
        <img
            src={thumb(entry.avatar, 160)}
            alt=""
            loading="lazy"
            className={cn(
                'size-7 shrink-0 object-cover',
                entry.family ? 'rounded-[6px]' : 'rounded-full',
                className,
            )}
        />
    ) : (
        <span
            className={cn(
                'grid size-7 shrink-0 place-items-center bg-white/10 text-[11px] font-semibold text-white/75',
                entry.family ? 'rounded-[6px]' : 'rounded-full',
                className,
            )}
        >
            {initials(entry.name)}
        </span>
    );
}

function roundName(index: number, total: number) {
    const left = total - index;
    if (left === 1) return tr('Фінал');
    if (left === 2) return tr('Півфінал');
    if (left === 3) return tr('Чвертьфінал');

    return tr('Раунд {n}', { n: index + 1 });
}

/** Сітка на вибування: раунди колонками, гортається вбік на телефоні. */
function Bracket({
    rounds,
    label = roundName,
    canManage,
    onPick,
    tournamentId,
    running,
    myEntry,
    disputable = false,
}: {
    rounds: Match[][];
    label?: (index: number, total: number) => string;
    canManage: boolean;
    onPick: (match: Match) => void;
    tournamentId: number;
    running: boolean;
    myEntry: number | null;
    /** Учасник може оскаржити результат свого матчу. */
    disputable?: boolean;
}) {
    return (
        <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            <div className="flex min-w-max gap-4">
                {rounds.map((matches, index) => (
                    <div key={index} className="flex w-56 flex-col">
                        <h3 className="mb-2 text-xs font-medium text-white/50">
                            {label(index, rounds.length)}
                        </h3>
                        <div className="flex flex-1 flex-col justify-around gap-3">
                            {matches.map((match) => {
                                const ready =
                                    match.a !== null && match.b !== null;
                                const clickable =
                                    ready &&
                                    (canManage ||
                                        (disputable &&
                                            match.done === true &&
                                            myEntry !== null &&
                                            (match.a?.id === myEntry ||
                                                match.b?.id === myEntry)));
                                const side = (entry: EntryCard | null) => (
                                    <div
                                        className={cn(
                                            'flex min-h-9 items-center gap-2 px-2.5 py-1.5 text-sm',
                                            entry === null && 'text-white/30',
                                            match.winner_id !== null &&
                                                entry?.id !== match.winner_id &&
                                                'text-white/40',
                                            entry?.id === match.winner_id &&
                                                'font-semibold text-white',
                                        )}
                                    >
                                        {entry ? (
                                            <>
                                                <EntryAvatar
                                                    entry={entry}
                                                    className="size-5"
                                                />
                                                <span className="min-w-0 flex-1 break-words">
                                                    {entry.name}
                                                </span>
                                                {entry.id ===
                                                    match.winner_id && (
                                                    <>
                                                        {match.score && (
                                                            <span className="text-[11px] font-normal text-white/55 tabular-nums">
                                                                {match.score}
                                                            </span>
                                                        )}
                                                        <Check className="size-3.5 text-primary" />
                                                    </>
                                                )}
                                            </>
                                        ) : (
                                            <span className="truncate">
                                                {match.done ||
                                                (match.winner_id !== null &&
                                                    !ready)
                                                    ? tr('Вільний прохід')
                                                    : tr('Очікується')}
                                            </span>
                                        )}
                                    </div>
                                );

                                return (
                                    <div key={match.id} className="space-y-1">
                                        {match.live && (
                                            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-red-300">
                                                <span className="size-1.5 animate-pulse rounded-full bg-red-400 motion-reduce:animate-none" />
                                                {tr('Наживо')}
                                                {match.live_score && (
                                                    <span className="text-white tabular-nums">
                                                        {match.live_score}
                                                    </span>
                                                )}
                                            </span>
                                        )}
                                        <button
                                            type="button"
                                            disabled={!clickable}
                                            onClick={() => onPick(match)}
                                            className={cn(
                                                'gc-solid-2 w-full divide-y divide-white/[0.06] overflow-hidden rounded-control text-left transition',
                                                clickable &&
                                                    'hover:bg-[var(--gc-l3)] hover:ring-primary/40',
                                                ready &&
                                                    match.winner_id === null &&
                                                    'ring-primary/30',
                                            )}
                                        >
                                            {side(match.a)}
                                            {side(match.b)}
                                        </button>
                                        {(match.dispute || match.absent) && (
                                            <span
                                                className={cn(
                                                    'block text-[11px]',
                                                    match.dispute
                                                        ? 'font-semibold text-amber-300'
                                                        : 'text-white/55',
                                                )}
                                            >
                                                {match.dispute
                                                    ? tr('Результат оскаржено')
                                                    : match.absent === 'both'
                                                      ? tr('Ніхто не з’явився')
                                                      : tr(
                                                            'Суперник не з’явився',
                                                        )}
                                            </span>
                                        )}
                                        {/* Місце під прогноз — у всіх матчах однакове, щоб сітка лишалась рівною. */}
                                        {match.prediction && !ready && (
                                            <div
                                                className="gc-prediction"
                                                aria-hidden
                                            />
                                        )}
                                        {match.prediction && ready && (
                                            <Prediction
                                                tournamentId={tournamentId}
                                                match={match}
                                                open={
                                                    running &&
                                                    match.winner_id === null &&
                                                    myEntry !== match.a?.id &&
                                                    myEntry !== match.b?.id
                                                }
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

const byRound = (matches: Match[]) =>
    Object.values(
        matches.reduce<Record<number, Match[]>>((acc, m) => {
            (acc[m.round] ??= []).push(m);
            return acc;
        }, {}),
    );

/** Таблиця етапу: швейцарка або група (перемоги, поразки, Бухгольц). */
function StageTable({
    rows,
    advance = 0,
    buchholz = false,
}: {
    rows: StageRow[];
    advance?: number;
    buchholz?: boolean;
}) {
    return (
        <table className="w-full text-sm">
            <thead>
                <tr className="text-left text-[11px] text-white/45">
                    <th className="w-6 pb-1.5 font-medium">#</th>
                    <th className="pb-1.5 font-medium">{tr('Учасник')}</th>
                    <th className="w-8 pb-1.5 text-right font-medium">
                        {tr('В')}
                    </th>
                    <th className="w-8 pb-1.5 text-right font-medium">
                        {tr('П')}
                    </th>
                    {buchholz && (
                        <th
                            className="w-10 pb-1.5 text-right font-medium"
                            title={tr(
                                'Коефіцієнт Бухгольца: сума перемог ваших суперників',
                            )}
                        >
                            {tr('Бух.')}
                        </th>
                    )}
                </tr>
            </thead>
            <tbody>
                {rows.map((row, i) => (
                    <tr
                        key={row.entry_id}
                        className={cn(
                            'border-t border-white/[0.06]',
                            i < advance && 'text-white',
                            i >= advance && advance > 0 && 'text-white/60',
                        )}
                    >
                        <td className="py-1.5 text-white/45 tabular-nums">
                            {i + 1}
                        </td>
                        <td className="py-1.5">
                            {row.entry ? (
                                <Link
                                    href={row.entry.url}
                                    className="flex items-center gap-2 hover:underline"
                                >
                                    <EntryAvatar
                                        entry={row.entry}
                                        className="size-5"
                                    />
                                    <span className="truncate">
                                        {row.entry.name}
                                    </span>
                                    {i < advance && (
                                        <span className="rounded-chip bg-primary/15 px-1.5 text-[10px] font-semibold text-primary">
                                            {tr('плей-оф')}
                                        </span>
                                    )}
                                </Link>
                            ) : (
                                '—'
                            )}
                        </td>
                        <td className="py-1.5 text-right font-semibold tabular-nums">
                            {row.wins}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">
                            {row.losses}
                        </td>
                        {buchholz && (
                            <td className="py-1.5 text-right text-white/55 tabular-nums">
                                {row.buchholz}
                            </td>
                        )}
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/**
 * Прогноз на матч (№260): до результату — обрати, хто переможе (змінити можна до кінця
 * матчу); після — частки прогнозів і чи влучили ви. Лише очки, без грошей.
 */
function Prediction({
    tournamentId,
    match,
    open,
}: {
    tournamentId: number;
    match: Match;
    open: boolean;
}) {
    const [state, setState] = useState(
        match.prediction ?? { a: 0, b: 0, mine: null },
    );
    const total = state.a + state.b;
    const pick = (entryId: number) =>
        api<{ prediction: { a: number; b: number; mine: number | null } }>(
            'POST',
            `/tournaments/${tournamentId}/matches/${match.id}/predict`,
            { entry_id: entryId },
        )
            .then((r) => setState(r.prediction))
            .catch((e: { message?: string }) =>
                toast.error(e.message ?? tr('Прогноз не прийнято.')),
            );
    if (!open && total === 0)
        return <div className="gc-prediction" aria-hidden />;
    const hit =
        match.winner_id !== null && state.mine !== null
            ? state.mine === match.winner_id
            : null;

    return (
        <div className="gc-prediction">
            <div className="flex gap-1">
                {[match.a!, match.b!].map((entry, i) => {
                    const count = i === 0 ? state.a : state.b;
                    const pct = total ? Math.round((count / total) * 100) : 0;
                    return (
                        <button
                            key={entry.id}
                            type="button"
                            disabled={!open}
                            aria-pressed={state.mine === entry.id}
                            onClick={() => pick(entry.id)}
                            title={entry.name}
                            className={cn(
                                'gc-prediction__pick',
                                state.mine === entry.id && 'is-mine',
                            )}
                        >
                            <span
                                className="gc-prediction__fill"
                                style={{ width: `${pct}%` }}
                                aria-hidden
                            />
                            <span className="relative min-w-0 truncate">
                                {entry.name}
                            </span>
                            <span className="relative ml-auto tabular-nums">
                                {pct}%
                            </span>
                        </button>
                    );
                })}
            </div>
            <p className="mt-1 text-[11px] text-white/45">
                {hit === true
                    ? tr('Ваш прогноз влучив: +10 очок')
                    : hit === false
                      ? tr('Прогноз не влучив')
                      : open
                        ? state.mine === null
                            ? tr('Хто переможе? Прогнозів: {n}', { n: total })
                            : tr('Прогноз прийнято · прогнозів: {n}', {
                                  n: total,
                              })
                        : tr('Прогнозів: {n}', { n: total })}
            </p>
        </div>
    );
}

/** Таблиця прогнозистів турніру: 10 очок за влучний прогноз. */
function Predictors({ list }: { list: NonNullable<Props['predictors']> }) {
    return (
        <div className="mt-4">
            <h3 className="mb-2 text-xs font-medium text-white/50">
                {tr('Найкращі прогнозисти')}
            </h3>
            <ol className="space-y-1">
                {list.map((row, i) => (
                    <li
                        key={row.user.id}
                        className="flex items-center gap-2 text-sm text-white/80"
                    >
                        <span className="w-5 text-center text-xs text-white/45 tabular-nums">
                            {i + 1}
                        </span>
                        <Link
                            href={`/${row.user.username}`}
                            className="min-w-0 flex-1 truncate hover:text-white"
                        >
                            {row.user.name}
                        </Link>
                        <span className="text-xs text-white/45 tabular-nums">
                            {tr('{hits} з {made}', {
                                hits: row.hits,
                                made: row.made,
                            })}
                        </span>
                        <span className="w-12 text-right font-semibold text-white tabular-nums">
                            {row.points}
                        </span>
                    </li>
                ))}
            </ol>
        </div>
    );
}

function SubmitForm({ tournament }: { tournament: Props['tournament'] }) {
    const form = useForm<{
        value: string;
        note: string;
        proof: File | null;
    }>({ value: '', note: '', proof: null });

    return (
        <form
            className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(`/tournaments/${tournament.id}/submissions`, {
                    forceFormData: true,
                    preserveScroll: true,
                    onSuccess: () => form.reset(),
                });
            }}
        >
            <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                required
                value={form.data.value}
                onChange={(e) => form.setData('value', e.target.value)}
                placeholder={tournament.metric ?? tr('Результат')}
                className="input-glass h-10 w-full rounded-control px-3 text-sm text-white placeholder:text-white/30 focus:outline-none"
            />
            <label className="input-glass flex h-10 cursor-pointer items-center gap-2 rounded-control px-3 text-sm text-white/60 hover:text-white">
                <Upload className="size-4 shrink-0" />
                <span className="truncate">
                    {form.data.proof?.name ?? tr('Скриншот-доказ')}
                </span>
                <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) =>
                        form.setData('proof', e.target.files?.[0] ?? null)
                    }
                />
            </label>
            <button
                type="submit"
                disabled={form.processing}
                className="btn-glow h-10 rounded-control px-4 text-sm font-semibold disabled:opacity-50"
            >
                {tr('Надіслати')}
            </button>
            <input
                value={form.data.note}
                maxLength={200}
                onChange={(e) => form.setData('note', e.target.value)}
                placeholder={tr('Коментар (необов’язково)')}
                className="input-glass h-10 w-full rounded-control px-3 text-sm text-white placeholder:text-white/30 focus:outline-none sm:col-span-3"
            />
            {Object.values(form.errors)[0] && (
                <p className="text-xs text-red-400 sm:col-span-3">
                    {Object.values(form.errors)[0]}
                </p>
            )}
        </form>
    );
}

const submissionStatus: Record<Submission['status'], string> = {
    pending: tr('На перевірці'),
    approved: tr('Зараховано'),
    rejected: tr('Відхилено'),
};

export default function TournamentShow({
    tournament,
    entries,
    rounds,
    lower = [],
    final = null,
    groups = [],
    standings = [],
    spectator = false,
    faceit = false,
    broadcast = null,
    moments = [],
    mvp = null,
    leaderboard,
    predictors = [],
    winner,
    me,
    pending,
    guest = false,
}: Props & { guest?: boolean }) {
    const [picked, setPicked] = useState<Match | null>(null);
    const [family, setFamily] = useState<number | null>(
        me.families[0]?.id ?? null,
    );
    const bracket = tournament.kind === 'bracket';
    const open = tournament.status === 'open';
    const running = tournament.status === 'running';
    const full = bracket && entries.length >= tournament.size;
    const canJoin =
        !guest &&
        me.entry_id === null &&
        (open || (!bracket && running)) &&
        !full &&
        (tournament.entry === 'solo' || me.families.length > 0);
    useLiveRefresh(spectator && running);
    const liveMatches = [
        ...rounds.flat(),
        ...lower.flat(),
        ...(final ? [final] : []),
        ...groups.flatMap((g) => g.matches),
    ].filter((m) => m.live);
    const post = (
        url: string,
        data: Record<string, string | number | boolean | null> = {},
    ) => router.post(url, data, { preserveScroll: true });

    return (
        <>
            <Head title={tournament.title} />
            <div className="mx-auto max-w-5xl space-y-3.5">
                <Link
                    href={`/servers/${tournament.server.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white"
                >
                    <ArrowLeft className="size-4" />
                    {tournament.server.name}
                </Link>

                <header className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm text-white/55">
                        <StatusPill status={tournament.status} />
                        <span>
                            {bracket
                                ? `${formatLabel(tournament.format)} · ${
                                      tournament.entry === 'family'
                                          ? tr('сім’ї')
                                          : tr('гравці')
                                  }`
                                : tr('Челендж · {metric}', {
                                      metric: tournament.metric ?? '',
                                  })}
                        </span>
                        <span>
                            {tournament.ends_at
                                ? `${when(tournament.starts_at)} — ${when(tournament.ends_at)}`
                                : when(tournament.starts_at)}
                        </span>
                    </div>
                    <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
                        {tournament.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/60">
                        <span className="inline-flex items-center gap-1.5">
                            <UsersRound className="size-4" />
                            {bracket
                                ? tr('{n} з {max} учасників', {
                                      n: entries.length,
                                      max: tournament.size,
                                  })
                                : tr('Учасників: {n}', { n: entries.length })}
                        </span>
                        {tournament.prize && (
                            <span className="inline-flex items-center gap-1.5">
                                <Gift className="size-4" />
                                {tournament.prize}
                            </span>
                        )}
                        {tournament.organizer && (
                            <Link
                                href={`/${tournament.organizer.username}`}
                                className="hover:text-white"
                            >
                                {tr('Організатор: {name}', {
                                    name: tournament.organizer.name,
                                })}
                            </Link>
                        )}
                    </div>
                    {tournament.description && (
                        <p className="max-w-2xl text-sm whitespace-pre-line text-white/70">
                            {formatText(tournament.description)}
                        </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        {guest && (open || running) && (
                            <Link
                                href={`/login?redirect=${encodeURIComponent(`/tournaments/${tournament.id}`)}`}
                                className="btn-glow inline-flex h-10 items-center gap-2 rounded-control px-4 text-sm font-semibold"
                            >
                                <Flag className="size-4" />
                                {tr('Увійти, щоб узяти участь')}
                            </Link>
                        )}
                        <ShareTournament id={tournament.id} />
                        {canJoin && tournament.entry === 'family' && (
                            <select
                                value={family ?? ''}
                                onChange={(e) =>
                                    setFamily(Number(e.target.value))
                                }
                                className="input-glass h-10 rounded-control px-3 text-sm text-white"
                                aria-label={tr('Сім’я')}
                            >
                                {me.families.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        )}
                        {canJoin && (
                            <button
                                type="button"
                                onClick={() =>
                                    post(`/tournaments/${tournament.id}/join`, {
                                        family_id: family,
                                    })
                                }
                                className="btn-glow inline-flex h-10 items-center gap-2 rounded-control px-4 text-sm font-semibold"
                            >
                                <Flag className="size-4" />
                                {tournament.entry === 'family'
                                    ? tr('Записати сім’ю')
                                    : tr('Взяти участь')}
                            </button>
                        )}
                        {me.entry_id !== null &&
                            tournament.check_in &&
                            (me.checked_in ? (
                                <span className="inline-flex h-10 items-center gap-2 text-sm font-semibold text-primary">
                                    <Check className="size-4" />
                                    {tr('Участь підтверджено')}
                                </span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() =>
                                        post(
                                            `/tournaments/${tournament.id}/check-in`,
                                        )
                                    }
                                    className="btn-glow inline-flex h-10 items-center gap-2 rounded-control px-4 text-sm font-semibold"
                                >
                                    <Check className="size-4" />
                                    {tr('Я буду')}
                                </button>
                            ))}
                        {me.entry_id !== null && open && (
                            <button
                                type="button"
                                onClick={() =>
                                    router.delete(
                                        `/tournaments/${tournament.id}/join`,
                                        { preserveScroll: true },
                                    )
                                }
                                className="gc-solid-2 h-10 rounded-control px-4 text-sm text-white/75 hover:text-white"
                            >
                                {tr('Вийти з турніру')}
                            </button>
                        )}
                        {me.can_manage &&
                            open &&
                            tournament.check_in &&
                            entries.some((e) => e.checked_in) &&
                            entries.some((e) => !e.checked_in) && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        post(
                                            `/tournaments/${tournament.id}/start`,
                                            { confirmed_only: true },
                                        )
                                    }
                                    className="btn-glow inline-flex h-10 items-center gap-2 rounded-control px-4 text-sm font-semibold"
                                >
                                    <Play className="size-4" />
                                    {tr(
                                        'Запустити з тими, хто підтвердив: {n}',
                                        {
                                            n: entries.filter(
                                                (e) => e.checked_in,
                                            ).length,
                                        },
                                    )}
                                </button>
                            )}
                        {me.can_manage && open && (
                            <button
                                type="button"
                                onClick={() =>
                                    post(`/tournaments/${tournament.id}/start`)
                                }
                                className="inline-flex h-10 items-center gap-2 rounded-control bg-white/[0.08] px-4 text-sm font-semibold text-white hover:bg-white/[0.12]"
                            >
                                <Play className="size-4" />
                                {bracket
                                    ? tr('Запустити й скласти сітку')
                                    : tr('Відкрити челендж зараз')}
                            </button>
                        )}
                        {me.can_manage && running && !bracket && (
                            <button
                                type="button"
                                onClick={() =>
                                    post(`/tournaments/${tournament.id}/finish`)
                                }
                                className="h-10 rounded-control bg-white/[0.08] px-4 text-sm font-semibold text-white hover:bg-white/[0.12]"
                            >
                                {tr('Завершити челендж')}
                            </button>
                        )}
                        {me.can_manage && spectator && bracket && (
                            <BroadcastEditor
                                tournamentId={tournament.id}
                                broadcast={broadcast}
                            />
                        )}
                        {me.can_manage && (open || running) && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (
                                        window.confirm(
                                            tr(
                                                'Скасувати турнір? Учасники отримають сповіщення.',
                                            ),
                                        )
                                    ) {
                                        router.delete(
                                            `/tournaments/${tournament.id}`,
                                            { preserveScroll: true },
                                        );
                                    }
                                }}
                                className="h-10 rounded-control px-3 text-sm text-white/50 hover:text-red-400"
                            >
                                {tr('Скасувати')}
                            </button>
                        )}
                    </div>
                </header>

                {spectator && (
                    <BroadcastPanel broadcast={broadcast} live={liveMatches} />
                )}

                {winner && (
                    <section className="flex items-center gap-4 rounded-xl bg-primary/10 px-4 py-4 ring-primary/25">
                        <Trophy className="size-7 shrink-0 text-primary" />
                        <EntryAvatar entry={winner} className="size-10" />
                        <div className="min-w-0">
                            <p className="text-xs text-white/60">
                                {tr('Переможець')}
                            </p>
                            <Link
                                href={winner.url}
                                className="block truncate font-display text-xl font-bold text-white"
                            >
                                {winner.name}
                            </Link>
                            {tournament.prize && (
                                <p className="text-sm text-white/70">
                                    {tr('Приз: {prize}', {
                                        prize: tournament.prize,
                                    })}
                                    {' · '}
                                    {tournament.prize_given
                                        ? tr('передано')
                                        : tr('ще не передано')}
                                </p>
                            )}
                        </div>
                        {me.can_manage &&
                            tournament.prize &&
                            !tournament.prize_given && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        post(
                                            `/tournaments/${tournament.id}/prize`,
                                        )
                                    }
                                    className="ml-auto h-10 shrink-0 rounded-control bg-white/[0.08] px-4 text-sm font-semibold text-white hover:bg-white/[0.12]"
                                >
                                    {tr('Приз передано')}
                                </button>
                            )}
                    </section>
                )}

                {bracket && !winner && tournament.status === 'finished' && (
                    <p className="gc-solid rounded-xl px-4 py-3 text-sm text-white/70">
                        {tr(
                            'Турнір завершено без переможця: у фінал ніхто не з’явився.',
                        )}
                    </p>
                )}

                {bracket && groups.length > 0 && (
                    <section className="gc-solid rounded-xl p-4 sm:p-5">
                        <h2 className="mb-3 font-display text-lg font-semibold text-white">
                            {tr('Груповий етап')}
                        </h2>
                        <div className="grid gap-4 lg:grid-cols-2">
                            {groups.map((group) => (
                                <div
                                    key={group.no}
                                    className="gc-solid-2 space-y-3 rounded-xl p-3"
                                >
                                    <h3 className="text-sm font-semibold text-white">
                                        {tr('Група {letter}', {
                                            letter: String.fromCharCode(
                                                64 + group.no,
                                            ),
                                        })}
                                    </h3>
                                    <StageTable
                                        rows={group.table}
                                        advance={2}
                                    />
                                    <Bracket
                                        rounds={byRound(group.matches)}
                                        label={(i) =>
                                            tr('Тур {n}', { n: i + 1 })
                                        }
                                        canManage={me.can_manage}
                                        onPick={setPicked}
                                        tournamentId={tournament.id}
                                        running={running}
                                        myEntry={me.entry_id}
                                        disputable={tournament.disputable}
                                    />
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {bracket && rounds.length > 0 && (
                    <section className="gc-solid rounded-xl p-4 sm:p-5">
                        <h2 className="mb-3 font-display text-lg font-semibold text-white">
                            {tournament.format === 'swiss'
                                ? tr('Раунди')
                                : tournament.format === 'groups'
                                  ? tr('Плей-оф')
                                  : tournament.format === 'double'
                                    ? tr('Верхня сітка')
                                    : tr('Сітка')}
                        </h2>
                        {me.can_manage && running && (
                            <p className="mb-3 text-xs text-white/50">
                                {tournament.format === 'swiss'
                                    ? tr(
                                          'Натисніть на матч, щоб внести переможця. Наступний раунд з’явиться, коли зіграють усі пари.',
                                      )
                                    : tr(
                                          'Натисніть на матч, щоб внести переможця. Там само — неявка й перегравання.',
                                      )}
                            </p>
                        )}
                        {tournament.format === 'swiss' &&
                            standings.length > 0 && (
                                <div className="mb-4 max-w-md">
                                    <StageTable rows={standings} buchholz />
                                    <p className="mt-1.5 text-[11px] text-white/45">
                                        {tr('Раунд {n} з {total}', {
                                            n: rounds.length,
                                            total:
                                                tournament.swiss_rounds ??
                                                rounds.length,
                                        })}
                                    </p>
                                </div>
                            )}
                        <Bracket
                            rounds={rounds}
                            label={
                                tournament.format === 'swiss'
                                    ? (i) => tr('Раунд {n}', { n: i + 1 })
                                    : roundName
                            }
                            canManage={me.can_manage}
                            onPick={setPicked}
                            tournamentId={tournament.id}
                            running={running}
                            myEntry={me.entry_id}
                        />
                        {lower.length > 0 && (
                            <>
                                <h2 className="mt-5 mb-3 font-display text-lg font-semibold text-white">
                                    {tr('Нижня сітка')}
                                </h2>
                                <Bracket
                                    rounds={lower}
                                    label={(i, total) =>
                                        i === total - 1
                                            ? tr('Фінал нижньої сітки')
                                            : tr('Нижній раунд {n}', {
                                                  n: i + 1,
                                              })
                                    }
                                    canManage={me.can_manage}
                                    onPick={setPicked}
                                    tournamentId={tournament.id}
                                    running={running}
                                    myEntry={me.entry_id}
                                    disputable={tournament.disputable}
                                />
                            </>
                        )}
                        {final && (
                            <>
                                <h2 className="mt-5 mb-3 font-display text-lg font-semibold text-white">
                                    {tr('Гранд-фінал')}
                                </h2>
                                <Bracket
                                    rounds={[[final]]}
                                    label={() =>
                                        tr(
                                            'Переможець верхньої проти переможця нижньої',
                                        )
                                    }
                                    canManage={me.can_manage}
                                    onPick={setPicked}
                                    tournamentId={tournament.id}
                                    running={running}
                                    myEntry={me.entry_id}
                                    disputable={tournament.disputable}
                                />
                            </>
                        )}
                        {predictors.length > 0 && (
                            <Predictors list={predictors} />
                        )}
                    </section>
                )}

                {spectator && mvp && (
                    <MvpVote
                        tournamentId={tournament.id}
                        mvp={mvp}
                        entries={entries}
                        myEntry={me.entry_id}
                        canVote={!guest}
                    />
                )}

                {spectator && bracket && !open && (
                    <TournamentMoments
                        tournamentId={tournament.id}
                        moments={moments}
                        canAdd={!guest}
                    />
                )}

                {!bracket && (
                    <div className="grid gap-3.5 lg:grid-cols-[1.4fr_1fr]">
                        <section className="gc-solid rounded-xl p-4 sm:p-5">
                            <h2 className="font-display text-lg font-semibold text-white">
                                {tr('Таблиця')}
                            </h2>
                            <p className="mt-0.5 text-xs text-white/45">
                                {tournament.lower_is_better
                                    ? tr('Найкращий — найменший результат')
                                    : tr('Найкращий — найбільший результат')}
                            </p>
                            {leaderboard.length === 0 ? (
                                <p className="mt-6 mb-4 text-center text-sm text-white/45">
                                    {tr(
                                        'Тут з’являться результати після перевірки організатором.',
                                    )}
                                </p>
                            ) : (
                                <ol className="mt-3 divide-y divide-white/[0.06]">
                                    {leaderboard.map((row) => (
                                        <li
                                            key={row.entry.id}
                                            className={cn(
                                                'flex items-center gap-3 py-2.5',
                                                row.entry.id === me.entry_id &&
                                                    'text-primary',
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    'w-6 text-center font-display text-sm font-bold tabular-nums',
                                                    row.place <= 3
                                                        ? 'text-white'
                                                        : 'text-white/40',
                                                )}
                                            >
                                                {row.place}
                                            </span>
                                            <EntryAvatar entry={row.entry} />
                                            <Link
                                                href={row.entry.url}
                                                className="min-w-0 flex-1 text-sm font-medium break-words text-white"
                                            >
                                                {row.entry.name}
                                            </Link>
                                            <span className="font-display text-sm font-semibold text-white tabular-nums">
                                                {number(row.value)}
                                            </span>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </section>
                        <div className="space-y-3.5">
                            {running && (
                                <section className="gc-solid rounded-xl p-4 sm:p-5">
                                    <h2 className="mb-3 font-display text-lg font-semibold text-white">
                                        {tr('Надіслати результат')}
                                    </h2>
                                    <SubmitForm tournament={tournament} />
                                </section>
                            )}
                            {me.submissions.length > 0 && (
                                <section className="gc-solid rounded-xl p-4 sm:p-5">
                                    <h2 className="mb-2 font-display text-lg font-semibold text-white">
                                        {tr('Мої результати')}
                                    </h2>
                                    <ul className="divide-y divide-white/[0.06]">
                                        {me.submissions.map((item) => (
                                            <li
                                                key={item.id}
                                                className="flex items-center gap-3 py-2 text-sm"
                                            >
                                                <span className="font-semibold text-white tabular-nums">
                                                    {number(item.value)}
                                                </span>
                                                <span className="flex-1 text-xs text-white/40">
                                                    {when(item.created_at)}
                                                </span>
                                                <span
                                                    className={cn(
                                                        'text-xs',
                                                        item.status ===
                                                            'approved' &&
                                                            'text-primary',
                                                        item.status ===
                                                            'rejected' &&
                                                            'text-red-400',
                                                        item.status ===
                                                            'pending' &&
                                                            'text-white/55',
                                                    )}
                                                >
                                                    {
                                                        submissionStatus[
                                                            item.status
                                                        ]
                                                    }
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                        </div>
                    </div>
                )}

                {me.can_manage && pending.length > 0 && (
                    <section className="gc-solid rounded-xl p-4 sm:p-5">
                        <h2 className="mb-3 font-display text-lg font-semibold text-white">
                            {tr('На перевірці: {n}', { n: pending.length })}
                        </h2>
                        <ul className="divide-y divide-white/[0.06]">
                            {pending.map((item) => (
                                <li
                                    key={item.id}
                                    className="flex flex-wrap items-center gap-3 py-3"
                                >
                                    {item.proof_url ? (
                                        <a
                                            href={item.proof_url}
                                            target="_blank"
                                            rel="noreferrer"
                                        >
                                            <img
                                                src={item.proof_url}
                                                alt={tr('Скриншот-доказ')}
                                                className="h-14 w-24 rounded-[8px] object-cover"
                                            />
                                        </a>
                                    ) : (
                                        <span className="gc-solid-2 grid h-14 w-24 place-items-center rounded-[8px] text-[11px] text-white/35">
                                            {tr('Без скриншота')}
                                        </span>
                                    )}
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-white">
                                            {item.entry?.name}
                                        </p>
                                        <p className="font-display text-sm font-semibold text-white tabular-nums">
                                            {number(item.value)}
                                        </p>
                                        {item.note && (
                                            <p className="truncate text-xs text-white/50">
                                                {formatText(item.note)}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex gap-1.5">
                                        <button
                                            type="button"
                                            aria-label={tr('Зарахувати')}
                                            onClick={() =>
                                                post(
                                                    `/tournaments/${tournament.id}/submissions/${item.id}`,
                                                    { approve: true },
                                                )
                                            }
                                            className="grid size-9 place-items-center rounded-control bg-primary/15 text-primary hover:bg-primary/25"
                                        >
                                            <Check className="size-4" />
                                        </button>
                                        <button
                                            type="button"
                                            aria-label={tr('Відхилити')}
                                            onClick={() =>
                                                post(
                                                    `/tournaments/${tournament.id}/submissions/${item.id}`,
                                                    { approve: false },
                                                )
                                            }
                                            className="gc-solid-2 grid size-9 place-items-center rounded-control text-white/60 hover:text-red-400"
                                        >
                                            <X className="size-4" />
                                        </button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                {bracket && rounds.length === 0 && groups.length === 0 && (
                    <section className="gc-solid rounded-xl p-4 sm:p-5">
                        <h2 className="mb-2 font-display text-lg font-semibold text-white">
                            {tr('Учасники')}
                        </h2>
                        {entries.length === 0 ? (
                            <p className="py-4 text-sm text-white/45">
                                {tr(
                                    'Поки ніхто не записався — будьте першими.',
                                )}
                            </p>
                        ) : (
                            <ul className="grid gap-1 sm:grid-cols-2">
                                {entries.map((entry) => (
                                    <li
                                        key={entry.id}
                                        className="flex items-center"
                                    >
                                        <Link
                                            href={
                                                spectator && !guest
                                                    ? `/tournaments/${tournament.id}/players/${entry.id}`
                                                    : entry.url
                                            }
                                            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control px-2 py-2 text-sm text-white hover:bg-[var(--gc-l3)]"
                                        >
                                            <EntryAvatar entry={entry} />
                                            <span className="truncate">
                                                {entry.name}
                                            </span>
                                            {tournament.check_in &&
                                                entry.checked_in && (
                                                    <Check
                                                        className="size-4 shrink-0 text-primary"
                                                        aria-label={tr(
                                                            'Участь підтверджено',
                                                        )}
                                                    />
                                                )}
                                        </Link>
                                        {me.can_manage && open && (
                                            <button
                                                type="button"
                                                aria-label={tr(
                                                    'Прибрати з турніру: {name}',
                                                    { name: entry.name },
                                                )}
                                                onClick={() =>
                                                    router.delete(
                                                        `/tournaments/${tournament.id}/entries/${entry.id}`,
                                                        {
                                                            preserveScroll: true,
                                                        },
                                                    )
                                                }
                                                className="grid size-10 shrink-0 place-items-center rounded-control text-white/45 hover:text-red-400"
                                            >
                                                <X className="size-4" />
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}
            </div>
            <MatchDialog
                tournamentId={tournament.id}
                match={picked}
                canManage={me.can_manage}
                onClose={() => setPicked(null)}
                spectator={spectator}
                faceit={faceit}
            />
        </>
    );
}

/** Поділитися турніром: посилання без реєстрації й код віджета сітки для свого сайту. */
function ShareTournament({ id }: { id: number }) {
    const [open, setOpen] = useState(false);
    const [copied, setCopied] = useState<string | null>(null);
    const origin = typeof window === 'undefined' ? '' : window.location.origin;
    const link = `${origin}/t/${id}`;
    const code = `<iframe src="${origin}/t/${id}/embed" width="100%" height="420" style="border:0;border-radius:12px" loading="lazy" title="GameCon"></iframe>`;
    const copy = (key: string, value: string) => {
        void navigator.clipboard?.writeText(value);
        setCopied(key);
        window.setTimeout(() => setCopied(null), 1600);
    };

    return (
        <div className="relative">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="gc-solid inline-flex h-10 items-center gap-2 rounded-control px-4 text-sm font-semibold text-white/80 hover:text-white"
            >
                <Share2 className="size-4" />
                {tr('Поділитися')}
            </button>
            {open && (
                <div className="gc-solid-2 absolute left-0 z-20 mt-2 w-[min(92vw,26rem)] space-y-3 rounded-2xl p-3 shadow-xl">
                    <div>
                        <p className="mb-1 text-xs text-white/55">
                            {tr(
                                'Посилання — сітку й результати видно без реєстрації',
                            )}
                        </p>
                        <div className="flex gap-2">
                            <input
                                aria-label={tr('Посилання')}
                                readOnly
                                value={link}
                                className="input-glass h-9 min-w-0 flex-1 rounded-xl px-3 text-xs text-white"
                                onFocus={(e) => e.currentTarget.select()}
                            />
                            <button
                                type="button"
                                onClick={() => copy('link', link)}
                                className="gc-solid h-9 shrink-0 rounded-xl px-3 text-xs font-semibold text-white"
                            >
                                {copied === 'link'
                                    ? tr('Скопійовано')
                                    : tr('Копіювати')}
                            </button>
                        </div>
                    </div>
                    <div>
                        <p className="mb-1 text-xs text-white/55">
                            {tr(
                                'Віджет для свого сайту — сітка оновлюється сама',
                            )}
                        </p>
                        <textarea
                            aria-label={tr('Код для вставлення')}
                            data-plain
                            readOnly
                            value={code}
                            rows={3}
                            className="input-glass w-full rounded-xl px-3 py-2 font-mono text-[11px] text-white"
                            onFocus={(e) => e.currentTarget.select()}
                        />
                        <button
                            type="button"
                            onClick={() => copy('code', code)}
                            className="gc-solid mt-1 h-9 rounded-xl px-3 text-xs font-semibold text-white"
                        >
                            {copied === 'code'
                                ? tr('Скопійовано')
                                : tr('Копіювати код')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
