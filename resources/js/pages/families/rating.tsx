import { router } from '@inertiajs/react';
import {
    BarChart3,
    Download,
    Flag,
    ImageIcon,
    Send,
    Trophy,
} from 'lucide-react';
import { FamilyShell } from '@/components/families/family-shell';
import { Empty, Panel, RankBadge, Segmented } from '@/components/families/ui';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FamilyShellProps, LeaderboardRow } from '@/types';
import { LOCALE, tr } from '@/lib/i18n';

type Period = 'week' | 'month' | 'season' | 'all';

type Season = {
    number: number;
    started_at: string | null;
    ended_at: string;
    top: { place: number; name: string; points: number }[];
    /** Картинка підсумків для Discord/Telegram. */
    image: string;
};

type Props = FamilyShellProps & {
    period: Period;
    periods: Record<Period, string>;
    season: { number: number; started_at: string | null; can_end: boolean };
    seasons: Season[];
    /** Чи можна надіслати підсумки в підключені Discord/Telegram. */
    can_share?: boolean;
    leaderboard: LeaderboardRow[];
    config: {
        bizwar: boolean;
        contracts: boolean;
        investments: boolean;
        events: boolean;
    };
};

const podium = [
    'from-amber-300/30 to-amber-500/10 ',
    'from-slate-200/20 to-slate-400/10 ring-slate-200/30',
    'from-orange-400/25 to-orange-700/10 ring-orange-400/30',
];

export default function FamilyRating(props: Props) {
    const {
        family,
        me,
        period,
        periods,
        leaderboard,
        config,
        season,
        seasons,
    } = props;
    const day = (iso: string) =>
        new Date(iso).toLocaleDateString(LOCALE, {
            day: 'numeric',
            month: 'short',
        });
    const endSeason = () => {
        if (
            confirm(
                tr(
                    'Завершити сезон {number}? Десятка найкращих збережеться, бали сезону почнуться з нуля.',
                    { number: season.number },
                ),
            )
        ) {
            router.post(
                `/f/${family.slug}/rating/season`,
                {},
                { preserveScroll: true },
            );
        }
    };
    const top = leaderboard.slice(0, 3);

    return (
        <FamilyShell {...props} title={tr('Рейтинг')}>
            <div className="flex flex-wrap items-center gap-2">
                <Segmented
                    value={period}
                    onChange={(v) =>
                        router.get(
                            `/f/${family.slug}/rating`,
                            { period: v === 'week' ? undefined : v },
                            {
                                preserveScroll: true,
                                preserveState: true,
                                replace: true,
                            },
                        )
                    }
                    options={(Object.keys(periods) as Period[]).map((k) => ({
                        value: k,
                        label: periods[k],
                    }))}
                />
                <span className="ml-auto text-xs text-white/40">
                    {tr('Враховується:')}{' '}
                    {[
                        config.bizwar && tr('бізвари'),
                        config.contracts && tr('контракти'),
                        config.investments && tr('інвестиції'),
                        config.events && tr('події'),
                    ]
                        .filter(Boolean)
                        .join(', ')}
                </span>
            </div>

            {period === 'season' && (
                <Panel>
                    <div className="flex flex-wrap items-center gap-3">
                        <Flag className="size-5 text-amber-400" />
                        <div className="mr-auto">
                            <p className="font-semibold text-white">
                                {tr('Сезон {number}', {
                                    number: season.number,
                                })}
                            </p>
                            <p className="text-xs text-white/45">
                                {season.started_at
                                    ? tr('З {date}', {
                                          date: day(season.started_at),
                                      })
                                    : tr(
                                          'Перший сезон — враховуються всі бали',
                                      )}
                            </p>
                        </div>
                        {season.can_end && (
                            <button
                                type="button"
                                onClick={endSeason}
                                className="gc-solid-2 inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white"
                            >
                                <Trophy className="size-4" />
                                {tr('Завершити сезон')}
                            </button>
                        )}
                    </div>
                    {seasons.length > 0 && (
                        <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {seasons.map((s) => (
                                <li
                                    key={s.number}
                                    className="gc-solid-2 rounded-2xl p-3"
                                >
                                    <p className="text-sm font-semibold text-white">
                                        {tr('Сезон {number}', {
                                            number: s.number,
                                        })}
                                        <span className="ml-2 text-xs font-normal text-white/40">
                                            {s.started_at
                                                ? `${day(s.started_at)} – `
                                                : ''}
                                            {day(s.ended_at)}
                                        </span>
                                    </p>
                                    {s.top.length === 0 ? (
                                        <p className="mt-1 text-xs text-white/40">
                                            {tr('Без балів')}
                                        </p>
                                    ) : (
                                        <ol className="mt-1.5 space-y-0.5 text-xs text-white/70">
                                            {s.top.slice(0, 3).map((r) => (
                                                <li
                                                    key={r.place}
                                                    className="flex gap-2"
                                                >
                                                    <span className="w-4 text-white/40">
                                                        {r.place}.
                                                    </span>
                                                    <span className="min-w-0 flex-1 truncate font-mono">
                                                        {r.name}
                                                    </span>
                                                    <span className="text-amber-400">
                                                        {r.points}
                                                    </span>
                                                </li>
                                            ))}
                                        </ol>
                                    )}
                                    {s.top.length > 0 && (
                                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                                            <a
                                                href={s.image}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 text-xs font-medium text-white/75 hover:text-white"
                                            >
                                                <ImageIcon className="size-3.5" />
                                                {tr('Картинка')}
                                            </a>
                                            <a
                                                href={s.image}
                                                download={`season-${s.number}.png`}
                                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white/[0.06] px-2.5 text-xs font-medium text-white/75 hover:text-white"
                                            >
                                                <Download className="size-3.5" />
                                                {tr('Завантажити')}
                                            </a>
                                            {props.can_share && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        router.post(
                                                            `/f/${family.slug}/rating/seasons/${s.number}/share`,
                                                            {},
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        )
                                                    }
                                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--gc-active)] px-2.5 text-xs font-semibold text-[var(--gc-accent)]"
                                                >
                                                    <Send className="size-3.5" />
                                                    {tr('У Discord / Telegram')}
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            )}

            {leaderboard.length === 0 ? (
                <Panel>
                    <Empty
                        icon={BarChart3}
                        text={tr('За цей період балів ще ніхто не заробив')}
                    />
                </Panel>
            ) : (
                <>
                    <div className="gc-compact-grid-2 sm:!grid-cols-3">
                        {top.map((row, i) => (
                            <div
                                key={row.id}
                                className={cn(
                                    'gc-solid relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-center',
                                    podium[i],
                                    i === 0 && 'sm:order-2 sm:-mt-2',
                                    i === 1 && 'sm:order-1 sm:mt-4',
                                    i === 2 && 'sm:order-3 sm:mt-6',
                                )}
                            >
                                <Trophy
                                    className={cn(
                                        'mx-auto size-8',
                                        i === 0
                                            ? 'text-amber-400'
                                            : i === 1
                                              ? 'text-slate-200'
                                              : 'text-orange-300',
                                    )}
                                />
                                <div className="mt-2 truncate font-mono text-sm font-semibold text-white">
                                    {row.display}
                                </div>
                                <RankBadge
                                    rank={row.rank}
                                    title={row.rank_title}
                                    className="mt-1"
                                />
                                <div className="mt-3 font-display text-3xl font-bold text-white">
                                    {row.points}
                                </div>
                                <div className="text-xs text-white/45">
                                    {tr('балів ·')} {uah(row.earned)}
                                </div>
                            </div>
                        ))}
                    </div>

                    <Panel padded={false} className="overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[640px] text-sm">
                                <thead className="text-left text-xs text-white/35">
                                    <tr className=" ">
                                        <th className="px-4 py-3 font-medium">
                                            #
                                        </th>
                                        <th className="py-3 font-medium">
                                            {tr('Учасник')}
                                        </th>
                                        <th className="py-3 text-center font-medium">
                                            {tr('Бізвари')}
                                        </th>
                                        <th className="py-3 text-center font-medium">
                                            {tr('Контракти')}
                                        </th>
                                        <th className="py-3 text-right font-medium">
                                            {tr('Інвестиції')}
                                        </th>
                                        <th className="py-3 text-center font-medium">
                                            {tr('Події')}
                                        </th>
                                        <th className="py-3 text-right font-medium">
                                            {tr('Заробіток')}
                                        </th>
                                        <th className="px-4 py-3 text-right font-medium">
                                            {tr('Бали')}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.04]">
                                    {leaderboard.map((row) => (
                                        <tr
                                            key={row.id}
                                            className={cn(
                                                row.id === me.id &&
                                                    'bg-gc-indigo/10',
                                            )}
                                        >
                                            <td className="px-4 py-2.5 text-white/45">
                                                {row.place}
                                            </td>
                                            <td className="py-2.5">
                                                <div className="font-mono text-xs text-white">
                                                    {row.display}
                                                </div>
                                                <div className="text-xs text-white/35">
                                                    {row.rank_title}
                                                </div>
                                            </td>
                                            <td className="py-2.5 text-center text-white/70">
                                                <span className="text-emerald-400">
                                                    {row.bizwar_wins}
                                                </span>
                                                <span className="text-white/25">
                                                    {' '}
                                                    /{' '}
                                                </span>
                                                <span className="text-red-400">
                                                    {row.bizwar_losses}
                                                </span>
                                            </td>
                                            <td className="py-2.5 text-center text-white/70">
                                                {row.contracts}
                                            </td>
                                            <td className="py-2.5 text-right text-white/70">
                                                {uah(row.invested)}
                                            </td>
                                            <td className="py-2.5 text-center text-white/70">
                                                {row.events}
                                            </td>
                                            <td className="py-2.5 text-right text-emerald-400">
                                                {uah(row.earned)}
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-display font-bold text-amber-400">
                                                {row.points}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Panel>
                </>
            )}
        </FamilyShell>
    );
}
