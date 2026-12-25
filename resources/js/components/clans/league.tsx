import { zoned } from '@/lib/event-time';
import { formatText } from '@/components/gc/inline-format';
import { Link, router } from '@inertiajs/react';
import {
    Check,
    Flag,
    Link2,
    Medal,
    Swords,
    Trophy,
    Users,
    X,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { FaceitLink } from '@/components/games/faceit-link';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ClanCard } from '@/types';

/** Ліга кланів: спільні типи й блоки для сторінки ліги та вкладки «Ліга» в клані. */

export type LeagueSeason = {
    id: number;
    title: string;
    status: 'open' | 'finished';
    is_live: boolean;
    starts_at: string;
    ends_at: string;
    finished_at: string | null;
};

export type LeagueMatch = {
    id: number;
    status:
        | 'challenged'
        | 'accepted'
        | 'declined'
        | 'reported'
        | 'confirmed'
        | 'disputed'
        | 'resolved'
        | 'cancelled';
    status_label: string;
    home: ClanCard;
    away: ClanCard;
    scheduled_at: string | null;
    home_score: number | null;
    away_score: number | null;
    home_delta: number | null;
    away_delta: number | null;
    reported_by_clan_id: number | null;
    note: string | null;
    /** Матч прив’язано до кімнати Faceit — результат зарахується сам. */
    faceit?: boolean;
    created_at: string;
    /** Склад вашого клану — лише на незіграні матчі. */
    lineup?: LeagueLineup;
};

export type LeagueLineup = {
    players: {
        user: { id: number; name: string; avatar_url?: string | null };
        role: 'main' | 'sub';
        status: 'invited' | 'confirmed' | 'declined';
        note: string | null;
    }[];
    mine: { role: 'main' | 'sub'; status: string } | null;
    confirmed: number;
    main: number;
};

export type LeagueMember = {
    id: number;
    name: string;
    avatar_url: string | null;
};

export type LeagueRow = {
    place: number;
    clan: ClanCard;
    rating: number;
    played: number;
    wins: number;
    draws: number;
    losses: number;
};

export type ClanLeagueState = {
    season: LeagueSeason;
    entry: {
        rating: number;
        played: number;
        wins: number;
        draws: number;
        losses: number;
        place: number | null;
    } | null;
    can_manage: boolean;
    /** Можна прив’язати матч Faceit (ключ є, функція увімкнена). */
    faceit?: boolean;
    can_join: boolean;
    matches: LeagueMatch[];
    members?: LeagueMember[];
    opponents: { id: number; name: string; tag: string; rating: number }[];
};

export const leagueBtn =
    'btn-glow inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold disabled:opacity-50';
export const leagueGhost =
    'gc-solid-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-xl px-3 text-sm text-white/75 hover:text-white';
const input =
    'input-glass h-9 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';

const post = (url: string, data: Record<string, unknown> = {}) =>
    router.post(url, data as never, { preserveScroll: true });

export const seasonDates = (s: LeagueSeason) => {
    const f = (iso: string) =>
        new Date(iso).toLocaleDateString(LOCALE, {
            day: 'numeric',
            month: 'short',
        });

    return `${f(s.starts_at)} — ${f(s.ends_at)}`;
};

const when = (iso: string) =>
    new Date(iso).toLocaleString(LOCALE, {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    });

const TONE: Record<LeagueMatch['status'], string> = {
    challenged: 'bg-amber-400/15 text-amber-200',
    accepted: 'bg-sky-400/15 text-sky-200',
    reported: 'bg-violet-400/15 text-violet-200',
    disputed: 'bg-red-500/15 text-red-300',
    confirmed: 'bg-emerald-400/15 text-emerald-200',
    resolved: 'bg-emerald-400/15 text-emerald-200',
    declined: 'bg-white/5 text-white/45',
    cancelled: 'bg-white/5 text-white/45',
};

const statusLabel = (s: LeagueMatch['status']) =>
    ({
        challenged: tr('Виклик'),
        accepted: tr('Прийнято'),
        declined: tr('Відхилено'),
        reported: tr('Чекає підтвердження'),
        confirmed: tr('Зіграно'),
        disputed: tr('Спір'),
        resolved: tr('Вирішено модератором'),
        cancelled: tr('Скасовано'),
    })[s];

/** Картка-секція в стилі сторінок клану. */
export function LeagueCard({
    title,
    icon: Icon,
    actions,
    children,
}: {
    title: string;
    icon: typeof Trophy;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
            <div className="mb-3 flex items-center gap-2">
                <Icon className="size-4 text-sky-400" />
                <h2 className="flex-1 font-display text-base font-semibold text-white">
                    {title}
                </h2>
                {actions}
            </div>
            {children}
        </section>
    );
}

function Delta({ value }: { value: number | null }) {
    if (value === null) return null;

    return (
        <span
            className={cn(
                'text-[11px] font-semibold',
                value > 0
                    ? 'text-emerald-300'
                    : value < 0
                      ? 'text-red-300'
                      : 'text-white/45',
            )}
        >
            {value > 0 ? `+${value}` : value}
        </span>
    );
}

function Side({
    clan,
    delta,
    right,
}: {
    clan: ClanCard;
    delta: number | null;
    right?: boolean;
}) {
    return (
        <Link
            href={`/clans/${clan.slug}`}
            className={cn(
                'flex min-w-0 flex-1 flex-col',
                right ? 'items-end text-right' : 'items-start',
            )}
        >
            <span className="line-clamp-2 max-w-full text-sm font-semibold break-words text-white hover:underline">
                {clan.display_name}
            </span>
            <Delta value={delta} />
        </Link>
    );
}

/**
 * Рядок матчу. Якщо передано `clanId` і `canManage`, показує дії сторони:
 * прийняти/відхилити виклик, внести рахунок, підтвердити чи оскаржити результат.
 */
export function MatchRow({
    match,
    clanId,
    canManage = false,
    moderate = false,
    faceit = false,
    footer,
}: {
    match: LeagueMatch;
    clanId?: number;
    canManage?: boolean;
    moderate?: boolean;
    faceit?: boolean;
    footer?: ReactNode;
}) {
    const [score, setScore] = useState<{ h: string; a: string } | null>(null);
    const [faceitOpen, setFaceitOpen] = useState(false);
    const mine = clanId !== undefined && canManage;
    const isHome = clanId === match.home.id;
    const base =
        clanId !== undefined
            ? `/clans/${isHome ? match.home.slug : match.away.slug}/league/matches/${match.id}`
            : '';
    const played = match.home_score !== null && match.away_score !== null;
    const scoreUrl = moderate
        ? `/clans/league/matches/${match.id}/resolve`
        : `${base}/report`;

    return (
        <div className="gc-solid-2 rounded-xl p-3">
            <div className="flex items-center gap-3">
                <Side clan={match.home} delta={match.home_delta} />
                <span className="shrink-0 text-center">
                    <span className="block font-display text-lg font-semibold text-white tabular-nums">
                        {played
                            ? `${match.home_score} : ${match.away_score}`
                            : 'vs'}
                    </span>
                    <span
                        className={cn(
                            'inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold',
                            TONE[match.status],
                        )}
                    >
                        {statusLabel(match.status)}
                    </span>
                </span>
                <Side clan={match.away} delta={match.away_delta} right />
            </div>
            {(match.scheduled_at || match.note) && (
                <p className="mt-2 text-center text-xs text-white/50">
                    {match.scheduled_at && when(match.scheduled_at)}
                    {match.scheduled_at && match.note && ' · '}
                    {formatText(match.note)}
                </p>
            )}

            {footer}
            {(mine || moderate) && (
                <div className="mt-2.5 flex flex-wrap justify-center gap-2">
                    {mine && !isHome && match.status === 'challenged' && (
                        <>
                            <button
                                type="button"
                                className={leagueBtn}
                                onClick={() => post(`${base}/accept`)}
                            >
                                <Check className="size-4" /> {tr('Прийняти')}
                            </button>
                            <button
                                type="button"
                                className={leagueGhost}
                                onClick={() => post(`${base}/decline`)}
                            >
                                <X className="size-4" /> {tr('Відхилити')}
                            </button>
                        </>
                    )}
                    {mine &&
                        isHome &&
                        ['challenged', 'accepted'].includes(match.status) && (
                            <button
                                type="button"
                                className={leagueGhost}
                                onClick={() =>
                                    confirm(tr('Скасувати матч?')) &&
                                    post(`${base}/cancel`)
                                }
                            >
                                <X className="size-4" /> {tr('Скасувати')}
                            </button>
                        )}
                    {((mine && match.status === 'accepted') ||
                        (moderate &&
                            ['accepted', 'reported', 'disputed'].includes(
                                match.status,
                            ))) &&
                        score === null && (
                            <button
                                type="button"
                                className={leagueBtn}
                                onClick={() =>
                                    setScore({
                                        h: String(match.home_score ?? ''),
                                        a: String(match.away_score ?? ''),
                                    })
                                }
                            >
                                <Flag className="size-4" />{' '}
                                {moderate
                                    ? tr('Зарахувати рахунок')
                                    : tr('Внести рахунок')}
                            </button>
                        )}
                    {mine &&
                        faceit &&
                        ['accepted', 'reported'].includes(match.status) &&
                        !faceitOpen && (
                            <button
                                type="button"
                                className={leagueGhost}
                                onClick={() => setFaceitOpen(true)}
                            >
                                <Link2 className="size-4" />
                                {match.faceit
                                    ? tr('Faceit: чекаємо результат')
                                    : tr('Результат з Faceit')}
                            </button>
                        )}
                    {mine &&
                        match.status === 'reported' &&
                        match.reported_by_clan_id !== clanId && (
                            <>
                                <button
                                    type="button"
                                    className={leagueBtn}
                                    onClick={() => post(`${base}/confirm`)}
                                >
                                    <Check className="size-4" />{' '}
                                    {tr('Підтвердити')}
                                </button>
                                <button
                                    type="button"
                                    className={leagueGhost}
                                    onClick={() => post(`${base}/dispute`)}
                                >
                                    {tr('Оскаржити')}
                                </button>
                            </>
                        )}
                    {mine &&
                        match.status === 'reported' &&
                        match.reported_by_clan_id === clanId && (
                            <span className="text-xs text-white/50">
                                {tr('Чекаємо підтвердження суперника')}
                            </span>
                        )}
                    {mine && match.status === 'disputed' && (
                        <span className="text-xs text-white/50">
                            {tr('Результат оскаржено — вирішить модератор')}
                        </span>
                    )}
                </div>
            )}

            {faceitOpen && (
                <div className="mt-2.5">
                    <FaceitLink
                        url={`${base}/faceit`}
                        linked={match.faceit === true}
                        onDone={() => setFaceitOpen(false)}
                    />
                </div>
            )}

            {score !== null && (
                <form
                    className="mt-2.5 flex flex-wrap items-center justify-center gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.post(
                            scoreUrl,
                            {
                                home_score: Number(score.h),
                                away_score: Number(score.a),
                            },
                            {
                                preserveScroll: true,
                                onSuccess: () => setScore(null),
                            },
                        );
                    }}
                >
                    <input
                        type="number"
                        min={0}
                        max={999}
                        required
                        aria-label={match.home.display_name}
                        value={score.h}
                        onChange={(e) =>
                            setScore({ ...score, h: e.target.value })
                        }
                        className={cn(input, 'w-20 text-center')}
                    />
                    <span className="text-white/50">:</span>
                    <input
                        type="number"
                        min={0}
                        max={999}
                        required
                        aria-label={match.away.display_name}
                        value={score.a}
                        onChange={(e) =>
                            setScore({ ...score, a: e.target.value })
                        }
                        className={cn(input, 'w-20 text-center')}
                    />
                    <button type="submit" className={leagueBtn}>
                        {tr('Зберегти')}
                    </button>
                    <button
                        type="button"
                        className={leagueGhost}
                        onClick={() => setScore(null)}
                    >
                        {tr('Скасувати')}
                    </button>
                </form>
            )}
        </div>
    );
}

/** Таблиця сезону: місце, клан, рейтинг ELO, матчі. */
export function LeagueTable({
    rows,
    highlight,
}: {
    rows: LeagueRow[];
    highlight?: number;
}) {
    if (rows.length === 0) {
        return (
            <p className="py-6 text-center text-sm text-white/50">
                {tr('У сезоні ще немає кланів — подайте заявку першими.')}
            </p>
        );
    }

    return (
        <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
                <thead>
                    <tr className="text-left text-xs text-white/45">
                        <th className="w-10 px-1 py-1.5 text-center">#</th>
                        <th className="px-1 py-1.5">{tr('Клан')}</th>
                        <th className="px-1 py-1.5 text-right">
                            {tr('Рейтинг')}
                        </th>
                        <th className="px-1 py-1.5 text-center">{tr('І')}</th>
                        <th className="px-1 py-1.5 text-center">
                            {tr('В-Н-П')}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((r) => (
                        <tr
                            key={r.clan.id}
                            className={cn(
                                'border-t border-white/5',
                                highlight === r.clan.id && 'bg-sky-500/10',
                            )}
                        >
                            <td className="px-1 py-2 text-center font-bold text-white/70">
                                {r.place <= 3 ? (
                                    <Medal
                                        className={cn(
                                            'mx-auto size-4',
                                            [
                                                'text-amber-300',
                                                'text-slate-400',
                                                'text-orange-400',
                                            ][r.place - 1],
                                        )}
                                        aria-label={String(r.place)}
                                    />
                                ) : (
                                    r.place
                                )}
                            </td>
                            <td className="px-1 py-2">
                                <Link
                                    href={`/clans/${r.clan.slug}`}
                                    className="flex min-w-0 items-center gap-2 hover:underline"
                                >
                                    <span className="font-mono text-xs text-sky-400">
                                        [{r.clan.tag}]
                                    </span>
                                    <span className="truncate text-white">
                                        {r.clan.name}
                                    </span>
                                </Link>
                            </td>
                            <td className="px-1 py-2 text-right font-semibold text-white tabular-nums">
                                {r.rating}
                            </td>
                            <td className="px-1 py-2 text-center text-white/65 tabular-nums">
                                {r.played}
                            </td>
                            <td className="px-1 py-2 text-center text-white/65 tabular-nums">
                                {r.wins}-{r.draws}-{r.losses}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** Форма виклику: суперник із ліги, дата (необов’язково), примітка. */
function ChallengeForm({
    slug,
    opponents,
}: {
    slug: string;
    opponents: ClanLeagueState['opponents'];
}) {
    const [data, setData] = useState({
        opponent_id: '',
        scheduled_at: '',
        note: '',
    });

    if (opponents.length === 0) {
        return (
            <p className="text-sm text-white/50">
                {tr('Поки що нема кого викликати — інші клани ще не в лізі.')}
            </p>
        );
    }

    return (
        <form
            className="grid gap-2 sm:grid-cols-2"
            onSubmit={(e) => {
                e.preventDefault();
                router.post(
                    `/clans/${slug}/league/challenge`,
                    {
                        opponent_id: Number(data.opponent_id),
                        scheduled_at: zoned(data.scheduled_at) || null,
                        note: data.note || null,
                    },
                    {
                        preserveScroll: true,
                        onSuccess: () =>
                            setData({
                                opponent_id: '',
                                scheduled_at: '',
                                note: '',
                            }),
                    },
                );
            }}
        >
            <select
                required
                aria-label={tr('Суперник')}
                value={data.opponent_id}
                onChange={(e) =>
                    setData({ ...data, opponent_id: e.target.value })
                }
                className={cn(input, 'sm:col-span-2')}
            >
                <option value="">{tr('Оберіть суперника')}</option>
                {opponents.map((o) => (
                    <option key={o.id} value={o.id}>
                        [{o.tag}] {o.name} · {o.rating}
                    </option>
                ))}
            </select>
            <input
                type="datetime-local"
                aria-label={tr('Коли')}
                value={data.scheduled_at}
                onChange={(e) =>
                    setData({ ...data, scheduled_at: e.target.value })
                }
                className={input}
            />
            <input
                maxLength={200}
                placeholder={tr('Примітка: формат, карта…')}
                value={data.note}
                onChange={(e) => setData({ ...data, note: e.target.value })}
                className={input}
            />
            <button type="submit" className={cn(leagueBtn, 'sm:col-span-2')}>
                <Swords className="size-4" /> {tr('Викликати')}
            </button>
        </form>
    );
}

/** Вкладка «Ліга» в клані: місце й рейтинг, заявка, виклики й матчі клану. */
export function ClanLeaguePanel({
    clan,
    league,
}: {
    clan: Pick<ClanCard, 'id' | 'slug'>;
    league: ClanLeagueState;
}) {
    const { season, entry } = league;

    return (
        <>
            <LeagueCard
                title={season.title}
                icon={Trophy}
                actions={
                    <Link href="/clans/league" className={leagueGhost}>
                        {tr('Таблиця ліги')}
                    </Link>
                }
            >
                <p className="mb-3 text-sm text-white/55">
                    {seasonDates(season)} ·{' '}
                    {season.status === 'finished'
                        ? tr('сезон завершено')
                        : season.is_live
                          ? tr('сезон триває')
                          : tr('прийом заявок')}
                </p>
                {entry ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                        {(
                            [
                                [tr('Місце'), entry.place ?? '—'],
                                [tr('Рейтинг'), entry.rating],
                                [tr('Перемоги'), entry.wins],
                                [tr('Нічиї'), entry.draws],
                                [tr('Поразки'), entry.losses],
                            ] as [string, number | string][]
                        ).map(([label, value]) => (
                            <div
                                key={label}
                                className="gc-solid-2 rounded-xl px-3 py-2"
                            >
                                <span className="block text-[11px] text-white/45">
                                    {label}
                                </span>
                                <span className="font-display text-lg font-semibold text-white tabular-nums">
                                    {value}
                                </span>
                            </div>
                        ))}
                    </div>
                ) : league.can_join ? (
                    <div className="flex flex-wrap items-center gap-3">
                        <p className="flex-1 text-sm text-white/65">
                            {tr(
                                'Подайте заявку — клан стартує з рейтингом 1000 і зможе викликати суперників.',
                            )}
                        </p>
                        <button
                            type="button"
                            className={leagueBtn}
                            onClick={() =>
                                post(`/clans/${clan.slug}/league/join`)
                            }
                        >
                            <Trophy className="size-4" />{' '}
                            {tr('Подати заявку в лігу')}
                        </button>
                    </div>
                ) : (
                    <p className="text-sm text-white/55">
                        {season.status === 'finished'
                            ? tr('Клан не брав участі в цьому сезоні.')
                            : tr(
                                  'Клан ще не в лізі. Заявку подає лідер або офіцер.',
                              )}
                    </p>
                )}
            </LeagueCard>

            {entry && league.can_manage && season.is_live && (
                <LeagueCard title={tr('Викликати на матч')} icon={Swords}>
                    <ChallengeForm
                        slug={clan.slug}
                        opponents={league.opponents}
                    />
                </LeagueCard>
            )}

            {entry && (
                <LeagueCard title={tr('Матчі клану')} icon={Flag}>
                    {league.matches.length === 0 ? (
                        <p className="py-4 text-center text-sm text-white/50">
                            {tr('Матчів ще не було.')}
                        </p>
                    ) : (
                        <div className="space-y-2">
                            {league.matches.map((m) => (
                                <MatchRow
                                    key={m.id}
                                    match={m}
                                    clanId={clan.id}
                                    canManage={league.can_manage}
                                    faceit={league.faceit === true}
                                    footer={
                                        m.lineup && (
                                            <LineupBlock
                                                base={`/clans/${clan.slug}/league/matches/${m.id}`}
                                                lineup={m.lineup}
                                                members={league.members ?? []}
                                                canManage={league.can_manage}
                                            />
                                        )
                                    }
                                />
                            ))}
                        </div>
                    )}
                </LeagueCard>
            )}
        </>
    );
}

export type LeaguePrediction = {
    home: number;
    away: number;
    mine: number | null;
};

export type LeaguePredictor = {
    user: {
        id: number;
        name: string;
        username?: string | null;
        avatar_url?: string | null;
    };
    points: number;
    hits: number;
    made: number;
};

/**
 * Прогноз на матч ліги: «хто переможе» до результату. Частки голосів видно одразу,
 * свій вибір можна змінити, поки матч не зіграно. Без грошей — лише XP.
 */
export function PredictionBar({
    match,
    prediction,
    points,
}: {
    match: LeagueMatch;
    prediction: LeaguePrediction | undefined;
    points: number;
}) {
    const p = prediction ?? { home: 0, away: 0, mine: null };
    const total = p.home + p.away;
    const open = ['challenged', 'accepted'].includes(match.status);
    if (!open && total === 0) return null;
    const share = (n: number) =>
        total === 0 ? 50 : Math.round((n / total) * 100);
    const pick = (clanId: number) =>
        router.post(
            `/clans/league/matches/${match.id}/predict`,
            { clan_id: clanId },
            { preserveScroll: true },
        );
    const side = (clan: ClanCard, votes: number) => {
        const mine = p.mine === clan.id;
        return (
            <button
                type="button"
                disabled={!open}
                onClick={() => pick(clan.id)}
                aria-pressed={mine}
                className={cn(
                    'flex h-9 flex-1 items-center justify-between gap-2 rounded-lg px-3 text-xs font-semibold transition disabled:cursor-default',
                    mine
                        ? 'bg-sky-500 text-white'
                        : 'bg-white/5 text-white/70 enabled:hover:bg-white/10',
                )}
            >
                <span className="truncate">
                    {mine ? '✓ ' : ''}
                    {clan.tag ?? clan.name}
                </span>
                <span className="tabular-nums opacity-80">{share(votes)}%</span>
            </button>
        );
    };

    return (
        <div className="mt-2.5 border-t border-white/5 pt-2.5">
            <p className="mb-1.5 text-center text-[11px] text-white/45">
                {open
                    ? tr('Хто переможе? Влучний прогноз — {points} XP', {
                          points,
                      })
                    : tr('Прогнози: {count}', { count: total })}
            </p>
            <div className="flex gap-2">
                {side(match.home, p.home)}
                {side(match.away, p.away)}
            </div>
        </div>
    );
}

/** Таблиця прогнозистів сезону: очки за влучні прогнози. */
export function PredictorsTable({ rows }: { rows: LeaguePredictor[] }) {
    if (rows.length === 0) {
        return (
            <p className="text-sm text-white/50">
                {tr(
                    'Ще ніхто не вгадав жодного матчу. Зробіть прогноз на найближчий!',
                )}
            </p>
        );
    }

    return (
        <ol className="space-y-1.5">
            {rows.map((r, i) => (
                <li key={r.user.id} className="flex items-center gap-3 text-sm">
                    <span className="w-5 text-right text-white/40 tabular-nums">
                        {i + 1}
                    </span>
                    {r.user.username ? (
                        <Link
                            href={`/${r.user.username}`}
                            className="flex-1 truncate text-white hover:underline"
                        >
                            {r.user.name}
                        </Link>
                    ) : (
                        <span className="flex-1 truncate text-white">
                            {r.user.name}
                        </span>
                    )}
                    <span className="text-xs text-white/45 tabular-nums">
                        {r.hits}/{r.made}
                    </span>
                    <span className="w-14 text-right font-semibold text-sky-300 tabular-nums">
                        {r.points} XP
                    </span>
                </li>
            ))}
        </ol>
    );
}

const LINEUP_TONE = {
    invited: 'text-amber-200',
    confirmed: 'text-emerald-300',
    declined: 'text-red-300',
} as const;

/**
 * Склад на матч: лідер обирає основу й заміни з учасників клану, гравці відповідають
 * «Буду» / «Не зможу» з приміткою (коли вільні). Видно, скільки основних підтвердили.
 */
function LineupBlock({
    base,
    lineup,
    members,
    canManage,
}: {
    base: string;
    lineup: LeagueLineup;
    members: LeagueMember[];
    canManage: boolean;
}) {
    const [editing, setEditing] = useState(false);
    const [roles, setRoles] = useState<Record<number, 'main' | 'sub'>>({});
    const [note, setNote] = useState('');
    const startEdit = () => {
        setRoles(
            Object.fromEntries(lineup.players.map((p) => [p.user.id, p.role])),
        );
        setEditing(true);
    };
    const cycle = (id: number) =>
        setRoles((r) => {
            const next = { ...r };
            if (r[id] === undefined) next[id] = 'main';
            else if (r[id] === 'main') next[id] = 'sub';
            else delete next[id];
            return next;
        });
    const save = () => {
        const ids = (role: 'main' | 'sub') =>
            Object.entries(roles)
                .filter(([, v]) => v === role)
                .map(([k]) => Number(k));
        router.post(
            `${base}/lineup`,
            { main: ids('main'), subs: ids('sub') },
            { preserveScroll: true, onSuccess: () => setEditing(false) },
        );
    };
    const answer = (going: boolean) =>
        router.post(
            `${base}/lineup/respond`,
            { going, note: note.trim() || null },
            { preserveScroll: true, onSuccess: () => setNote('') },
        );
    const statusText = (s: LeagueLineup['players'][number]['status']) =>
        ({
            invited: tr('чекаємо'),
            confirmed: tr('буде'),
            declined: tr('не зможе'),
        })[s];
    const mainCount = Object.values(roles).filter((r) => r === 'main').length;

    if (!canManage && lineup.players.length === 0) return null;

    return (
        <div className="mt-2.5 border-t border-white/5 pt-2.5">
            <div className="mb-1.5 flex items-center gap-2">
                <Users className="size-3.5 text-white/45" />
                <span className="flex-1 text-[11px] text-white/45">
                    {lineup.main > 0
                        ? tr(
                              'Склад: підтвердили {confirmed} з {main} основних',
                              {
                                  confirmed: lineup.confirmed,
                                  main: lineup.main,
                              },
                          )
                        : tr('Склад на матч ще не обрано')}
                </span>
                {canManage && !editing && (
                    <button
                        type="button"
                        className="text-[11px] font-semibold text-sky-300 hover:underline"
                        onClick={startEdit}
                    >
                        {lineup.players.length
                            ? tr('Змінити склад')
                            : tr('Обрати склад')}
                    </button>
                )}
            </div>

            {editing ? (
                <div className="space-y-2">
                    <p className="text-[11px] text-white/45">
                        {tr(
                            'Натискайте на гравця: основа → заміна → прибрати.',
                        )}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                        {members.map((m) => {
                            const role = roles[m.id];
                            return (
                                <button
                                    key={m.id}
                                    type="button"
                                    aria-pressed={role !== undefined}
                                    onClick={() => cycle(m.id)}
                                    className={cn(
                                        'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition',
                                        role === 'main'
                                            ? 'bg-sky-500 text-white'
                                            : role === 'sub'
                                              ? 'bg-violet-500/70 text-white'
                                              : 'bg-white/5 text-white/65 hover:bg-white/10',
                                    )}
                                >
                                    {m.name}
                                    {role && (
                                        <span className="text-[10px] opacity-80">
                                            {role === 'main'
                                                ? tr('основа')
                                                : tr('заміна')}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                        <span className="mr-auto text-[11px] text-white/45 tabular-nums">
                            {tr('Основа: {count}', { count: mainCount })}
                        </span>
                        <button
                            type="button"
                            className={leagueGhost}
                            onClick={() => setEditing(false)}
                        >
                            {tr('Скасувати')}
                        </button>
                        <button
                            type="button"
                            className={leagueBtn}
                            onClick={save}
                        >
                            <Check className="size-4" /> {tr('Зберегти склад')}
                        </button>
                    </div>
                </div>
            ) : (
                lineup.players.length > 0 && (
                    <ul className="flex flex-wrap gap-x-3 gap-y-1">
                        {lineup.players.map((p) => (
                            <li
                                key={p.user.id}
                                className="text-xs text-white/75"
                            >
                                {p.user.name}
                                {p.role === 'sub' && (
                                    <span className="text-white/40">
                                        {' '}
                                        · {tr('заміна')}
                                    </span>
                                )}{' '}
                                <span className={LINEUP_TONE[p.status]}>
                                    {statusText(p.status)}
                                </span>
                                {p.note && (
                                    <span className="text-white/40">
                                        {' '}
                                        — {formatText(p.note)}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                )
            )}

            {lineup.mine && !editing && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input
                        className={cn(input, 'min-w-40 flex-1')}
                        maxLength={120}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder={tr('Коли вільні? Напр. «після 20:00»')}
                        aria-label={tr('Примітка для лідерів')}
                    />
                    <button
                        type="button"
                        className={cn(
                            leagueBtn,
                            lineup.mine.status === 'confirmed' &&
                                'ring-2 ring-emerald-400/60',
                        )}
                        onClick={() => answer(true)}
                    >
                        <Check className="size-4" /> {tr('Буду')}
                    </button>
                    <button
                        type="button"
                        className={cn(
                            leagueGhost,
                            lineup.mine.status === 'declined' && 'text-red-300',
                        )}
                        onClick={() => answer(false)}
                    >
                        <X className="size-4" /> {tr('Не зможу')}
                    </button>
                </div>
            )}
        </div>
    );
}
