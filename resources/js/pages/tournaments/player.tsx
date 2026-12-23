import { thumb } from '@/lib/thumb';
import { Head, Link, router } from '@inertiajs/react';
import { ArrowLeft, Crown, Radio, Trophy } from 'lucide-react';
import {
    TournamentMoments,
    type TournamentMoment,
} from '@/components/tournaments/spectator';
import {
    formatLabel,
    type EntryCard,
    type TournamentCard,
} from '@/components/tournaments/tournament-ui';
import { initials } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type PlayerMatch = {
    id: number;
    stage: 'upper' | 'lower' | 'final' | 'swiss' | 'group';
    group: number | null;
    round: number;
    opponent: EntryCard | null;
    result: 'win' | 'loss' | 'bye' | 'live' | 'upcoming';
    score: string | null;
};

type Props = {
    tournament: TournamentCard;
    entry: EntryCard;
    stats: { played: number; wins: number; losses: number; champion: boolean };
    matches: PlayerMatch[];
    mvp: {
        open: boolean;
        votes: number;
        is_mvp: boolean;
        mine: boolean;
        can_vote: boolean;
    } | null;
    moments: TournamentMoment[];
};

const stageName = (m: PlayerMatch) =>
    ({
        upper: tr('Сітка · раунд {n}', { n: m.round }),
        lower: tr('Нижня сітка · раунд {n}', { n: m.round }),
        final: tr('Гранд-фінал'),
        swiss: tr('Швейцарка · раунд {n}', { n: m.round }),
        group: tr('Група {letter} · тур {n}', {
            letter: String.fromCharCode(64 + (m.group ?? 1)),
            n: m.round,
        }),
    })[m.stage];

const RESULT: Record<PlayerMatch['result'], [string, string]> = {
    win: [tr('Перемога'), 'bg-emerald-400/15 text-emerald-200'],
    loss: [tr('Поразка'), 'bg-red-500/15 text-red-300'],
    bye: [tr('Вільний прохід'), 'bg-white/5 text-white/50'],
    live: [tr('Наживо'), 'bg-red-500/90 text-white'],
    upcoming: [tr('Попереду'), 'bg-white/5 text-white/60'],
};

/** Сторінка гравця турніру: матчі, перемоги й поразки, MVP від глядачів і його моменти. */
export default function TournamentPlayer({
    tournament,
    entry,
    stats,
    matches,
    mvp,
    moments,
}: Props) {
    return (
        <>
            <Head title={`${entry.name} · ${tournament.title}`} />
            <h1 className="sr-only">{`${entry.name} · ${tournament.title}`}</h1>
            <div className="mx-auto max-w-3xl space-y-3.5">
                <Link
                    href={`/tournaments/${tournament.id}`}
                    className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white"
                >
                    <ArrowLeft className="size-4" />
                    {tournament.title}
                </Link>

                <header className="gc-solid flex flex-wrap items-center gap-4 rounded-xl p-4 sm:p-5">
                    {entry.avatar ? (
                        <img
                            src={thumb(entry.avatar, 160)}
                            alt=""
                            className={cn(
                                'size-16 object-cover',
                                entry.family ? 'rounded-xl' : 'rounded-full',
                            )}
                        />
                    ) : (
                        <span className="grid size-16 place-items-center rounded-full bg-white/10 text-xl font-semibold text-white/75">
                            {initials(entry.name)}
                        </span>
                    )}
                    <div className="min-w-0 flex-1">
                        <Link
                            href={entry.url}
                            className="block truncate font-display text-2xl font-bold text-white hover:underline"
                        >
                            {entry.name}
                        </Link>
                        <p className="text-sm text-white/55">
                            {formatLabel(tournament.format)} ·{' '}
                            {tournament.server.name}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {stats.champion && (
                                <span className="inline-flex items-center gap-1 rounded-chip bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
                                    <Trophy className="size-3.5" />
                                    {tr('Переможець турніру')}
                                </span>
                            )}
                            {mvp?.is_mvp && (
                                <span className="inline-flex items-center gap-1 rounded-chip bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-200">
                                    <Crown className="size-3.5" />
                                    MVP
                                </span>
                            )}
                        </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                        {(
                            [
                                [tr('Матчів'), stats.played],
                                [tr('Перемог'), stats.wins],
                                [tr('Поразок'), stats.losses],
                            ] as const
                        ).map(([label, value]) => (
                            <div
                                key={label}
                                className="gc-solid-2 rounded-xl px-3 py-2"
                            >
                                <span className="block font-display text-xl font-semibold text-white tabular-nums">
                                    {value}
                                </span>
                                <span className="text-[11px] text-white/45">
                                    {label}
                                </span>
                            </div>
                        ))}
                    </div>
                </header>

                {mvp && (
                    <section className="gc-solid flex flex-wrap items-center gap-3 rounded-xl p-4">
                        <Crown className="size-5 text-amber-300" />
                        <span className="flex-1 text-sm text-white/70">
                            {mvp.open
                                ? tr(
                                      'Голосування за MVP триває · голосів: {n}',
                                      {
                                          n: mvp.votes,
                                      },
                                  )
                                : tr('Голосів за MVP: {n}', { n: mvp.votes })}
                        </span>
                        {mvp.can_vote && (
                            <button
                                type="button"
                                aria-pressed={mvp.mine}
                                onClick={() =>
                                    router.post(
                                        `/tournaments/${tournament.id}/mvp`,
                                        { entry_id: entry.id },
                                        { preserveScroll: true },
                                    )
                                }
                                className={cn(
                                    'h-9 rounded-control px-4 text-sm font-semibold',
                                    mvp.mine
                                        ? 'bg-primary text-white'
                                        : 'btn-glow',
                                )}
                            >
                                {mvp.mine
                                    ? tr('Ваш MVP')
                                    : tr('Голосувати за MVP')}
                            </button>
                        )}
                    </section>
                )}

                <section className="gc-solid rounded-xl p-4 sm:p-5">
                    <h2 className="mb-3 font-display text-lg font-semibold text-white">
                        {tr('Матчі')}
                    </h2>
                    {matches.length === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr('Матчі з’являться, коли турнір почнеться.')}
                        </p>
                    ) : (
                        <ul className="space-y-2">
                            {matches.map((m) => {
                                const [label, tone] = RESULT[m.result];
                                return (
                                    <li
                                        key={m.id}
                                        className="gc-solid-2 flex items-center gap-3 rounded-xl px-3 py-2.5"
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-[11px] text-white/45">
                                                {stageName(m)}
                                            </span>
                                            <span className="block truncate text-sm text-white">
                                                {m.opponent
                                                    ? tr('проти {name}', {
                                                          name: m.opponent.name,
                                                      })
                                                    : tr('без суперника')}
                                            </span>
                                        </span>
                                        {m.score && (
                                            <span className="font-display font-semibold text-white tabular-nums">
                                                {m.score}
                                            </span>
                                        )}
                                        <span
                                            className={cn(
                                                'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-[11px] font-semibold',
                                                tone,
                                            )}
                                        >
                                            {m.result === 'live' && (
                                                <Radio className="size-3" />
                                            )}
                                            {label}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                {moments.length > 0 && (
                    <TournamentMoments
                        tournamentId={tournament.id}
                        moments={moments}
                        canAdd={false}
                    />
                )}
            </div>
        </>
    );
}
