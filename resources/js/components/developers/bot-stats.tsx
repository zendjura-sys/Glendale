import { BarChart3, Crown, TrendingDown, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate, shortNumber } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Metric =
    | 'installs'
    | 'uninstalls'
    | 'commands'
    | 'components'
    | 'messages'
    | 'auto_replies'
    | 'events_ok'
    | 'events_failed'
    | 'errors';

export type BotStatsData = {
    days: number;
    periods: number[];
    pro: boolean;
    series: ({ date: string } & Record<Metric, number>)[];
    totals: Record<Metric, number>;
    activity: number;
    previous_activity: number;
    installs_now: number;
    places: Partial<Record<'family' | 'clan' | 'community' | 'user', number>>;
    commands: { name: string; count: number }[];
    reliability: number | null;
};

const PLACE_LABELS: Record<string, string> = {
    family: tr('Сім’ї'),
    clan: tr('Клани й гільдії'),
    community: tr('Спільноти'),
    user: tr('Особисті повідомлення'),
};

/** Статистика бота для розробника: активність по днях, встановлення, команди, доставка подій. */
export function BotStats({ appId }: { appId: number }) {
    const [days, setDays] = useState(7);
    const [data, setData] = useState<BotStatsData | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let alive = true;
        fetch(`/developers/apps/${appId}/bot/stats?days=${days}`, {
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
        })
            .then((r) => (r.ok ? r.json() : Promise.reject(r)))
            .then((json: BotStatsData) => {
                if (alive) {
                    setData(json);
                    setFailed(false);
                }
            })
            .catch(() => alive && setFailed(true));

        return () => {
            alive = false;
        };
    }, [appId, days]);

    if (failed && !data) {
        return (
            <p className="rounded-xl bg-white/[0.03] px-3 py-2 text-xs text-white/55">
                {tr('Не вдалося завантажити статистику. Оновіть сторінку.')}
            </p>
        );
    }
    if (!data) {
        return (
            <div
                className="h-40 animate-pulse rounded-2xl bg-white/[0.03]"
                aria-hidden
            />
        );
    }

    const activity = data.series.map(
        (d) => d.commands + d.components + d.messages,
    );
    const peak = Math.max(1, ...activity);
    const delta =
        data.previous_activity > 0
            ? Math.round(
                  ((data.activity - data.previous_activity) /
                      data.previous_activity) *
                      100,
              )
            : null;
    const net = data.totals.installs - data.totals.uninstalls;
    const tiles: [string, string, string?][] = [
        [
            tr('Встановлено зараз'),
            shortNumber(data.installs_now),
            net !== 0
                ? `${net > 0 ? '+' : ''}${net} ${tr('за період')}`
                : undefined,
        ],
        [tr('Команди'), shortNumber(data.totals.commands)],
        [tr('Натискання кнопок'), shortNumber(data.totals.components)],
        [tr('Повідомлення бота'), shortNumber(data.totals.messages)],
        [tr('Автовідповіді'), shortNumber(data.totals.auto_replies)],
        [
            tr('Доставка подій'),
            data.reliability === null
                ? '—'
                : `${data.reliability.toLocaleString('uk-UA')}%`,
            data.totals.events_failed > 0
                ? tr('{n} не доставлено', {
                      n: data.totals.events_failed,
                  })
                : undefined,
        ],
    ];
    const places = Object.entries(data.places).filter(([, v]) => (v ?? 0) > 0);
    const commandPeak = Math.max(1, ...data.commands.map((c) => c.count));

    return (
        <section className="space-y-4 rounded-2xl bg-white/[0.03] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <BarChart3 className="size-4 text-white/60" />
                    {tr('Статистика бота')}
                    {delta !== null && (
                        <span
                            className={cn(
                                'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-[11px] font-semibold',
                                delta >= 0
                                    ? 'bg-emerald-400/10 text-emerald-200'
                                    : 'bg-red-400/10 text-red-300',
                            )}
                        >
                            {delta >= 0 ? (
                                <TrendingUp className="size-3" />
                            ) : (
                                <TrendingDown className="size-3" />
                            )}
                            {delta >= 0 ? '+' : ''}
                            {delta}%
                        </span>
                    )}
                </h3>
                <div
                    role="tablist"
                    aria-label={tr('Період')}
                    className="gc-solid-2 flex gap-1 rounded-xl p-1 text-xs"
                >
                    {data.periods.map((p) => {
                        const locked = p !== 7 && !data.pro;

                        return (
                            <button
                                key={p}
                                type="button"
                                role="tab"
                                aria-selected={data.days === p}
                                disabled={locked}
                                title={
                                    locked
                                        ? tr('Доступно з Dev Pro')
                                        : undefined
                                }
                                onClick={() => setDays(p)}
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition',
                                    data.days === p
                                        ? 'bg-white/10 text-white'
                                        : 'text-white/55 hover:text-white',
                                    locked && 'cursor-not-allowed opacity-50',
                                )}
                            >
                                {tr('{n} дн.', { n: p })}
                                {locked && <Crown className="size-3" />}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {tiles.map(([label, value, hint]) => (
                    <div
                        key={label}
                        className="gc-solid-2 min-w-0 rounded-xl px-3 py-2.5"
                    >
                        <div className="font-display text-xl font-bold text-white tabular-nums">
                            {value}
                        </div>
                        <div className="truncate text-xs text-white/50">
                            {label}
                        </div>
                        {hint && (
                            <div className="truncate text-[11px] text-white/40">
                                {hint}
                            </div>
                        )}
                    </div>
                ))}
            </div>

            <div>
                <div className="mb-2 text-xs font-medium text-white/50">
                    {tr('Активність по днях: команди, кнопки й повідомлення')}
                </div>
                <div
                    className="flex h-24 items-end gap-[3px]"
                    role="img"
                    aria-label={tr(
                        'Активність по днях: команди, кнопки й повідомлення',
                    )}
                >
                    {data.series.map((day, i) => (
                        <div
                            key={day.date}
                            title={`${formatDate(day.date, false)}: ${tr('команди')} ${day.commands} · ${tr('кнопки')} ${day.components} · ${tr('повідомлення')} ${day.messages}`}
                            className="min-w-0 flex-1 rounded-t-sm bg-primary/70"
                            style={{
                                height: `${Math.max(4, (activity[i] / peak) * 100)}%`,
                                opacity: activity[i] === 0 ? 0.25 : 1,
                            }}
                        />
                    ))}
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-white/35 tabular-nums">
                    <span>{formatDate(data.series[0].date, false)}</span>
                    <span>
                        {formatDate(
                            data.series[data.series.length - 1].date,
                            false,
                        )}
                    </span>
                </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <div className="mb-2 text-xs font-medium text-white/50">
                        {tr('Найпопулярніші команди')}
                    </div>
                    {!data.pro ? (
                        <p className="flex items-center gap-1.5 text-xs text-white/45">
                            <Crown className="size-3.5" />
                            {tr(
                                'Розбивка по командах і періоди 30/90 днів — з Dev Pro.',
                            )}
                        </p>
                    ) : data.commands.length === 0 ? (
                        <p className="text-xs text-white/45">
                            {tr('Команд за цей період ще не викликали.')}
                        </p>
                    ) : (
                        <ul className="space-y-1.5">
                            {data.commands.map((c) => (
                                <li
                                    key={c.name}
                                    className="flex items-center gap-2 text-sm"
                                >
                                    <span className="w-24 shrink-0 truncate font-mono text-xs text-white/75">
                                        /{c.name}
                                    </span>
                                    <span className="gc-solid-2 h-2 min-w-0 flex-1 overflow-hidden rounded-full">
                                        <span
                                            className="block h-full rounded-full bg-primary/70"
                                            style={{
                                                width: `${(c.count / commandPeak) * 100}%`,
                                            }}
                                        />
                                    </span>
                                    <span className="w-10 text-right text-xs text-white/55 tabular-nums">
                                        {shortNumber(c.count)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
                <div>
                    <div className="mb-2 text-xs font-medium text-white/50">
                        {tr('Де встановлено')}
                    </div>
                    {places.length === 0 ? (
                        <p className="text-xs text-white/45">
                            {tr('Бота ще ніде не встановили.')}
                        </p>
                    ) : (
                        <ul className="space-y-1.5">
                            {places.map(([key, value]) => (
                                <li
                                    key={key}
                                    className="flex items-center gap-2 text-sm"
                                >
                                    <span className="w-40 shrink-0 truncate text-xs text-white/70">
                                        {PLACE_LABELS[key] ?? key}
                                    </span>
                                    <span className="gc-solid-2 h-2 min-w-0 flex-1 overflow-hidden rounded-full">
                                        <span
                                            className="block h-full rounded-full bg-primary/70"
                                            style={{
                                                width: `${((value ?? 0) / Math.max(1, data.installs_now)) * 100}%`,
                                            }}
                                        />
                                    </span>
                                    <span className="w-10 text-right text-xs text-white/55 tabular-nums">
                                        {value}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
            {data.totals.errors > 0 && (
                <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {tr(
                        'Ваш сервер не відповів на {n} взаємодій. Перевірте Interactions Endpoint URL.',
                        { n: data.totals.errors },
                    )}
                </p>
            )}
            <p className="text-[11px] text-white/35">
                {tr(
                    'Бачите лише ви. Лічильники оновлюються одразу, день рахується за UTC.',
                )}
            </p>
        </section>
    );
}
