import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowLeft,
    Flag,
    Gavel,
    Plus,
    Shield,
    Target,
    Trophy,
} from 'lucide-react';
import { useState } from 'react';
import {
    ClanLeaguePanel,
    LeagueCard,
    LeagueTable,
    MatchRow,
    PredictionBar,
    PredictorsTable,
    leagueBtn,
    leagueGhost,
    seasonDates,
} from '@/components/clans/league';
import type {
    ClanLeagueState,
    LeagueMatch,
    LeaguePrediction,
    LeaguePredictor,
    LeagueRow,
    LeagueSeason,
} from '@/components/clans/league';
import { EmptyState } from '@/components/gc/widget';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ClanCard } from '@/types';
import { ClanLogo } from '@/components/clans/clan-logo';

type Props = {
    season: LeagueSeason | null;
    seasons: LeagueSeason[];
    table: LeagueRow[];
    matches: LeagueMatch[];
    my_clans: (ClanCard & { league: ClanLeagueState | null })[];
    can_moderate: boolean;
    disputes: LeagueMatch[];
    predictions: {
        matches: Record<string, LeaguePrediction>;
        leaders: LeaguePredictor[];
        points: number;
    } | null;
};

const input =
    'input-glass h-9 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';

/** Персонал: новий сезон (назва й дати). Дія пишеться в журнал. */
function SeasonForm() {
    const [data, setData] = useState({ title: '', starts_at: '', ends_at: '' });

    return (
        <form
            className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]"
            onSubmit={(e) => {
                e.preventDefault();
                router.post('/clans/league/seasons', data, {
                    preserveScroll: true,
                    onSuccess: () =>
                        setData({ title: '', starts_at: '', ends_at: '' }),
                });
            }}
        >
            <input
                required
                minLength={3}
                maxLength={80}
                placeholder={tr('Назва сезону')}
                value={data.title}
                onChange={(e) => setData({ ...data, title: e.target.value })}
                className={input}
            />
            <input
                required
                type="date"
                aria-label={tr('Початок')}
                value={data.starts_at}
                onChange={(e) =>
                    setData({ ...data, starts_at: e.target.value })
                }
                className={input}
            />
            <input
                required
                type="date"
                aria-label={tr('Кінець')}
                value={data.ends_at}
                onChange={(e) => setData({ ...data, ends_at: e.target.value })}
                className={input}
            />
            <button type="submit" className={leagueBtn}>
                <Plus className="size-4" /> {tr('Створити сезон')}
            </button>
        </form>
    );
}

/** Ліга кланів: таблиця сезону за ELO, останні матчі, мої клани в лізі й панель модератора. */
export default function ClanLeague({
    season,
    seasons,
    table,
    matches,
    my_clans,
    can_moderate,
    disputes,
    predictions,
}: Props) {
    const [clanId, setClanId] = useState(my_clans[0]?.id ?? null);
    const active = my_clans.find((c) => c.id === clanId) ?? null;

    return (
        <>
            <Head title={tr('Ліга кланів')} />
            <div className="mb-4 flex flex-wrap items-center gap-3">
                <Link
                    href="/clans"
                    className={leagueGhost}
                    aria-label={tr('Клани й гільдії')}
                >
                    <ArrowLeft className="size-4" />
                </Link>
                <h1 className="flex flex-1 items-center gap-2 font-display text-xl font-semibold text-white sm:text-2xl">
                    <Trophy className="size-6 text-amber-300" />
                    {tr('Ліга кланів')}
                </h1>
                {seasons.length > 1 && (
                    <select
                        aria-label={tr('Сезон')}
                        value={season?.id ?? ''}
                        onChange={(e) =>
                            router.get(
                                '/clans/league',
                                { season: e.target.value },
                                { preserveScroll: true },
                            )
                        }
                        className={cn(input, 'w-auto')}
                    >
                        {seasons.map((s) => (
                            <option key={s.id} value={s.id}>
                                {s.title}
                            </option>
                        ))}
                    </select>
                )}
            </div>

            {!season ? (
                <>
                    <EmptyState
                        icon={Trophy}
                        title={tr('Сезон ліги ще не оголошено')}
                        text={tr(
                            'Щойно адміністрація відкриє сезон, лідери й офіцери зможуть подати заявку клану.',
                        )}
                        link={{
                            href: '/clans',
                            label: tr('Переглянути клани'),
                        }}
                    />
                    {can_moderate && (
                        <div className="mt-4">
                            <LeagueCard title={tr('Новий сезон')} icon={Shield}>
                                <SeasonForm />
                            </LeagueCard>
                        </div>
                    )}
                </>
            ) : (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                    <div className="min-w-0 space-y-4">
                        <LeagueCard
                            title={season.title}
                            icon={Trophy}
                            actions={
                                <span
                                    className={cn(
                                        'rounded-full px-2.5 py-1 text-xs font-semibold',
                                        season.status === 'finished'
                                            ? 'bg-white/5 text-white/55'
                                            : season.is_live
                                              ? 'bg-emerald-400/15 text-emerald-200'
                                              : 'bg-amber-400/15 text-amber-200',
                                    )}
                                >
                                    {season.status === 'finished'
                                        ? tr('Завершено')
                                        : season.is_live
                                          ? tr('Триває')
                                          : tr('Прийом заявок')}
                                </span>
                            }
                        >
                            <p className="mb-3 text-sm text-white/55">
                                {seasonDates(season)} ·{' '}
                                {tr(
                                    'Рейтинг ELO: старт 1000, K = 32. Результат зараховується, коли його підтвердить суперник.',
                                )}
                            </p>
                            <LeagueTable rows={table} highlight={active?.id} />
                        </LeagueCard>

                        <LeagueCard title={tr('Матчі сезону')} icon={Flag}>
                            {matches.length === 0 ? (
                                <p className="py-4 text-center text-sm text-white/50">
                                    {tr('Матчів ще не було.')}
                                </p>
                            ) : (
                                <div className="space-y-2">
                                    {matches.map((m) => (
                                        <MatchRow
                                            key={m.id}
                                            match={m}
                                            footer={
                                                predictions && (
                                                    <PredictionBar
                                                        match={m}
                                                        prediction={
                                                            predictions.matches[
                                                                m.id
                                                            ]
                                                        }
                                                        points={
                                                            predictions.points
                                                        }
                                                    />
                                                )
                                            }
                                        />
                                    ))}
                                </div>
                            )}
                        </LeagueCard>
                    </div>

                    <div className="min-w-0 space-y-4">
                        {my_clans.length > 0 ? (
                            <>
                                {my_clans.length > 1 && (
                                    <div className="flex flex-wrap gap-2">
                                        {my_clans.map((c) => (
                                            <button
                                                key={c.id}
                                                type="button"
                                                onClick={() => setClanId(c.id)}
                                                className={cn(
                                                    'inline-flex h-10 items-center gap-2 rounded-xl px-2 pr-3 text-sm',
                                                    c.id === clanId
                                                        ? 'bg-sky-500 text-white'
                                                        : 'gc-solid text-white/70',
                                                )}
                                            >
                                                <ClanLogo clan={c} size="sm" />
                                                {c.tag}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {active?.league && (
                                    <ClanLeaguePanel
                                        clan={active}
                                        league={active.league}
                                    />
                                )}
                            </>
                        ) : (
                            <LeagueCard title={tr('Ваш клан')} icon={Shield}>
                                <p className="text-sm text-white/60">
                                    {tr(
                                        'Заявку в лігу подає лідер або офіцер клану. Створіть клан чи вступіть до наявного.',
                                    )}
                                </p>
                                <Link
                                    href="/clans"
                                    className={cn(leagueBtn, 'mt-3')}
                                >
                                    {tr('До кланів')}
                                </Link>
                            </LeagueCard>
                        )}

                        {predictions && (
                            <LeagueCard
                                title={tr('Прогнозисти сезону')}
                                icon={Target}
                            >
                                <PredictorsTable rows={predictions.leaders} />
                            </LeagueCard>
                        )}

                        {can_moderate && (
                            <LeagueCard
                                title={tr('Модерація ліги')}
                                icon={Gavel}
                            >
                                <div className="space-y-3">
                                    {disputes.length > 0 ? (
                                        disputes.map((m) => (
                                            <MatchRow
                                                key={m.id}
                                                match={m}
                                                moderate
                                            />
                                        ))
                                    ) : (
                                        <p className="text-sm text-white/50">
                                            {tr('Спорів немає.')}
                                        </p>
                                    )}
                                    {season.status === 'open' && (
                                        <button
                                            type="button"
                                            className={cn(
                                                leagueGhost,
                                                'w-full',
                                            )}
                                            onClick={() =>
                                                confirm(
                                                    tr(
                                                        'Завершити сезон? Незіграні матчі скасуються, клани отримають підсумки.',
                                                    ),
                                                ) &&
                                                router.post(
                                                    `/clans/league/seasons/${season.id}/finish`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                        >
                                            <Flag className="size-4" />{' '}
                                            {tr(
                                                'Завершити сезон і підбити підсумки',
                                            )}
                                        </button>
                                    )}
                                    <SeasonForm />
                                </div>
                            </LeagueCard>
                        )}
                    </div>
                </div>
            )}
        </>
    );
}
