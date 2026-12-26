import { Head, Link, router } from '@inertiajs/react';
import {
    Activity,
    AlertTriangle,
    Hourglass,
    Layers,
    Rocket,
    Turtle,
} from 'lucide-react';
import { useState } from 'react';
import { PageHeader, StatCard } from '@/components/gc/admin';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Hour = {
    hour: string;
    requests: number;
    errors: number;
    slow: number;
    avg_ms: number | null;
};
type Window = { requests: number; errors: number; slow: number; rate: number };
type Release = {
    version: string;
    codename: string | null;
    at: string;
    hours: number;
    before: Window;
    after: Window;
    verdict: 'worse' | 'better' | 'same';
    new_errors: {
        id: number;
        class: string;
        message: string;
        count: number;
        resolved: boolean;
    }[];
};
type Report = {
    hours: Hour[];
    day: {
        requests: number;
        errors: number;
        slow: number;
        error_rate: number;
        open_errors: number;
    };
    slow_pages: {
        method: string;
        route: string;
        hits: number;
        errors: number;
        avg_ms: number;
        max_ms: number;
    }[];
    queue: { pending: number; oldest: string | null; failed_day: number };
    releases: Release[];
    spike_threshold: number;
    slow_ms: number;
    version: string;
};

const fmt = (n: number) => n.toLocaleString('uk-UA');
const hourLabel = (iso: string) =>
    new Date(iso).toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
    });

/** Стовпчики за годинами; підказка на наведенні — точне значення. */
function Bars({
    hours,
    pick,
    tone,
    label,
}: {
    hours: Hour[];
    pick: (h: Hour) => number;
    tone: string;
    label: string;
}) {
    const max = Math.max(1, ...hours.map(pick));
    return (
        <div>
            <div className="mb-1 flex items-baseline justify-between text-xs text-white/50">
                <span>{label}</span>
                <span>{tr('макс. {n}', { n: fmt(max) })}</span>
            </div>
            <div
                className="flex h-24 items-end gap-[2px]"
                role="img"
                aria-label={label}
            >
                {hours.map((h) => {
                    const v = pick(h);
                    return (
                        <div
                            key={h.hour}
                            title={`${hourLabel(h.hour)} — ${fmt(v)}`}
                            className={cn(
                                'min-w-0 flex-1 rounded-t-[3px]',
                                v > 0 ? tone : 'bg-white/[0.04]',
                            )}
                            style={{
                                height: `${v > 0 ? Math.max(4, (v / max) * 100) : 4}%`,
                            }}
                        />
                    );
                })}
            </div>
        </div>
    );
}

const VERDICT = {
    worse: [tr('Гірше після релізу'), 'bg-rose-500/15 text-rose-300'],
    better: [tr('Краще після релізу'), 'bg-emerald-500/15 text-emerald-300'],
    same: ['Без змін', 'bg-white/[0.06] text-white/60'],
} as const;

function ReleaseCard({ release }: { release: Release }) {
    const [label, tone] = VERDICT[release.verdict];
    return (
        <li className="space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-2">
                <Rocket className="size-4 text-primary" />
                <span className="font-mono text-sm font-semibold text-white">
                    {release.version}
                </span>
                {release.codename && (
                    <span className="text-xs text-white/50">
                        {release.codename}
                    </span>
                )}
                <span className="text-xs text-white/40">
                    {timeAgo(release.at)}
                </span>
                <span
                    className={cn(
                        'ml-auto rounded-full px-2 py-0.5 text-xs',
                        tone,
                    )}
                >
                    {tr(label)}
                </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
                {(
                    [
                        [tr('Збоїв на 1000'), 'rate'],
                        [tr('Збоїв 500'), 'errors'],
                        [tr('Повільних'), 'slow'],
                    ] as const
                ).map(([name, key]) => (
                    <div key={key} className="rounded-xl bg-white/[0.03] p-2">
                        <p className="text-white/45">{tr(name)}</p>
                        <p className="mt-0.5 font-mono text-white">
                            {fmt(release.before[key])}
                            <span className="text-white/35"> → </span>
                            <span
                                className={cn(
                                    release.after[key] > release.before[key]
                                        ? 'text-rose-300'
                                        : release.after[key] <
                                            release.before[key]
                                          ? 'text-emerald-300'
                                          : 'text-white',
                                )}
                            >
                                {fmt(release.after[key])}
                            </span>
                        </p>
                    </div>
                ))}
            </div>
            <p className="text-xs text-white/40">
                {tr('Доба до релізу → {h} год після', { h: release.hours })}
            </p>
            {release.new_errors.length > 0 && (
                <ul className="space-y-1 text-xs">
                    <li className="text-white/55">
                        {tr('Нові помилки після релізу')}:
                    </li>
                    {release.new_errors.map((e) => (
                        <li key={e.id} className="flex gap-2">
                            <span
                                className={cn(
                                    'font-mono',
                                    e.resolved
                                        ? 'text-white/40 line-through'
                                        : 'text-rose-300',
                                )}
                            >
                                {e.class} ×{e.count}
                            </span>
                            <span className="min-w-0 truncate text-white/50">
                                {e.message}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}

/** Адмінка → Здоров'я сайту: запити, збої 500, повільні сторінки, черга й звіт після релізу. */
export default function Health({
    report,
    problems,
}: {
    report: Report;
    problems: { title: string; text: string }[];
}) {
    const [threshold, setThreshold] = useState(String(report.spike_threshold));
    const { day, queue } = report;

    return (
        <>
            <Head title={tr('Здоров’я сайту — Адмін-панель')} />
            <PageHeader
                title={tr('Здоров’я сайту')}
                description={tr(
                    'Запити й збої за 48 годин, повільні сторінки, черга задач і що змінилося після релізу. Версія {v}.',
                    { v: report.version },
                )}
                actions={
                    <Link
                        href="/admin/system"
                        className="rounded-xl px-3 py-2 text-sm text-white/75 hover:bg-white/[0.06]"
                    >
                        {tr('Журнал помилок і черга')}
                    </Link>
                }
            />

            {problems.length > 0 && (
                <section className="gc-solid mb-4 rounded-2xl p-4">
                    <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                        <AlertTriangle className="size-4 text-amber-400" />
                        {tr('Потребує уваги')}
                    </h2>
                    <ul className="divide-y divide-(--gc-hairline)">
                        {problems.map((p) => (
                            <li key={p.title} className="py-3 last:pb-0">
                                <p className="text-sm font-semibold text-white">
                                    {tr(p.title)}
                                </p>
                                <p className="mt-1 text-sm wrap-anywhere whitespace-pre-line text-white/70">
                                    {p.text}
                                </p>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                    icon={Activity}
                    label={tr('Запитів за добу')}
                    value={fmt(day.requests)}
                />
                <StatCard
                    icon={AlertTriangle}
                    label={tr('Збоїв 500 за добу')}
                    value={fmt(day.errors)}
                    hint={tr('{n} на 1000 запитів · відкритих груп: {g}', {
                        n: day.error_rate,
                        g: day.open_errors,
                    })}
                />
                <StatCard
                    icon={Turtle}
                    label={tr('Повільних за добу')}
                    value={fmt(day.slow)}
                    hint={tr('довше {ms} мс', { ms: report.slow_ms })}
                />
                <StatCard
                    icon={Layers}
                    label={tr('Черга задач')}
                    value={fmt(queue.pending)}
                    hint={
                        queue.failed_day > 0
                            ? tr('провалено за добу: {n}', {
                                  n: queue.failed_day,
                              })
                            : queue.oldest
                              ? tr('найстаріша {t}', {
                                    t: timeAgo(queue.oldest),
                                })
                              : tr('порожня')
                    }
                />
            </div>

            <section className="gc-solid mt-4 space-y-4 rounded-2xl p-4">
                <Bars
                    hours={report.hours}
                    pick={(h) => h.requests}
                    tone="bg-primary/60"
                    label={tr('Запити за годину (48 год)')}
                />
                <Bars
                    hours={report.hours}
                    pick={(h) => h.errors}
                    tone="bg-rose-400/80"
                    label={tr('Збої 500 за годину')}
                />
                <div className="flex justify-between text-[11px] text-white/35">
                    <span>{hourLabel(report.hours[0]?.hour ?? '')}</span>
                    <span>{tr('зараз')}</span>
                </div>
            </section>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <section className="gc-solid rounded-2xl">
                    <h2 className="flex items-center gap-2 p-4 pb-2 font-display text-lg font-bold text-white">
                        <Turtle className="size-4 text-primary" />
                        {tr('Повільні й збійні сторінки (7 днів)')}
                    </h2>
                    {report.slow_pages.length === 0 ? (
                        <p className="p-4 pt-0 text-sm text-white/50">
                            {tr('Усе швидко й без збоїв.')}
                        </p>
                    ) : (
                        <ul className="divide-y divide-white/[0.05] text-sm">
                            {report.slow_pages.map((p) => (
                                <li
                                    key={`${p.method} ${p.route}`}
                                    className="flex items-center gap-3 px-4 py-2"
                                >
                                    <span className="w-12 shrink-0 font-mono text-[11px] text-white/40">
                                        {p.method}
                                    </span>
                                    <span className="min-w-0 flex-1 truncate font-mono text-white/85">
                                        {p.route}
                                    </span>
                                    {p.errors > 0 && (
                                        <span className="shrink-0 text-xs text-rose-300">
                                            {tr('500 ×{n}', { n: p.errors })}
                                        </span>
                                    )}
                                    <span className="shrink-0 text-xs text-white/50">
                                        ×{fmt(p.hits)} ·{' '}
                                        {tr('{ms} мс', { ms: fmt(p.avg_ms) })}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="gc-solid rounded-2xl">
                    <h2 className="flex items-center gap-2 p-4 pb-2 font-display text-lg font-bold text-white">
                        <Rocket className="size-4 text-primary" />
                        {tr('Що зламалося після релізу')}
                    </h2>
                    {report.releases.length === 0 ? (
                        <p className="p-4 pt-0 text-sm text-white/50">
                            {tr(
                                'Звіт з’явиться після першого збору даних нової версії.',
                            )}
                        </p>
                    ) : (
                        <ul className="divide-y divide-white/[0.05]">
                            {report.releases.map((r) => (
                                <ReleaseCard key={r.version} release={r} />
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            <form
                className="gc-solid mt-4 flex flex-wrap items-end gap-3 rounded-2xl p-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    router.put(
                        '/admin/health/threshold',
                        { threshold: Number(threshold) },
                        { preserveScroll: true },
                    );
                }}
            >
                <Hourglass className="mb-2 size-5 text-primary" />
                <label className="grid gap-1 text-sm text-white/70">
                    {tr('Алерт у Telegram від стількох збоїв 500 за 10 хвилин')}
                    <input
                        type="number"
                        min={3}
                        max={10000}
                        value={threshold}
                        onChange={(e) => setThreshold(e.target.value)}
                        className="w-32 rounded-xl bg-black/30 px-3 py-2 text-white ring-1 ring-white/10 outline-none focus:ring-primary/60"
                    />
                </label>
                <button
                    type="submit"
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white"
                >
                    {tr('Зберегти')}
                </button>
                <p className="basis-full text-xs text-white/40">
                    {tr(
                        'Чат для алертів задається в «Інтеграції → Алерти в Telegram» (тип «Збої»).',
                    )}
                </p>
            </form>
        </>
    );
}
