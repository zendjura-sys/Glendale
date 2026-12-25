import { Head, router } from '@inertiajs/react';
import {
    Bug,
    CircleCheck,
    RotateCcw,
    Skull,
    TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import { CopyReport } from '@/components/admin/copy-report';
import { PageHeader } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Platform = 'android' | 'pc' | 'wear';

type Group = {
    fingerprint: string;
    report: string;
    kind: 'crash' | 'error';
    message: string;
    stack: string | null;
    route: string | null;
    os: string | null;
    device: string | null;
    platforms: Platform[];
    versions: { version: string; count: number }[];
    count: number;
    open: boolean;
    first_seen_at: string;
    last_seen_at: string;
};

type Props = {
    status: 'open' | 'resolved';
    platform: Platform | null;
    days: 1 | 7 | 30;
    summary: { open: number; crashes: number; today: number };
    groups: Group[];
};

const PLATFORMS: [Platform | null, string][] = [
    [null, 'Усі'],
    ['android', 'Android'],
    ['pc', 'ПК'],
    ['wear', 'Годинник'],
];

function when(value: string): string {
    const date = new Date(value.replace(' ', 'T') + 'Z');

    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleString('uk-UA', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
          });
}

function Segmented<T extends string | number | null>({
    value,
    options,
    onChange,
}: {
    value: T;
    options: [T, string][];
    onChange: (value: T) => void;
}) {
    return (
        <div className="gc-solid-2 flex rounded-xl p-1 text-sm">
            {options.map(([key, label]) => (
                <button
                    key={String(key)}
                    type="button"
                    onClick={() => onChange(key)}
                    className={cn(
                        'rounded-lg px-3 py-1.5 font-medium transition',
                        value === key
                            ? 'bg-sky-500 text-white'
                            : 'text-white/55 hover:text-white',
                    )}
                >
                    {tr(label)}
                </button>
            ))}
        </div>
    );
}

/** Адмінка → Помилки застосунку: падіння й помилки з Android, ПК і годинника, зведені в групи. */
export default function AppErrors({
    status,
    platform,
    days,
    summary,
    groups,
}: Props) {
    const [openStack, setOpenStack] = useState<string | null>(null);
    const visit = (
        next: Partial<{
            status: string;
            platform: Platform | null;
            days: number;
        }>,
    ) =>
        router.get(
            '/admin/app-errors',
            { status, platform, days, ...next },
            { preserveScroll: true, preserveState: true },
        );
    const resolve = (fingerprint: string, resolved: boolean) =>
        router.put(
            `/admin/app-errors/${fingerprint}`,
            { resolved },
            { preserveScroll: true },
        );

    return (
        <>
            <Head title={tr('Помилки застосунку — Адмін-панель')} />
            <PageHeader
                title={tr('Помилки застосунку')}
                description={tr(
                    'Падіння й помилки з Android, ПК і годинника. Однакові помилки зведено в групи; особисті дані (пошта, токени, телефони) прибрано ще на сервері.',
                )}
            />

            <div className="mb-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(
                    [
                        [TriangleAlert, tr('Відкритих груп'), summary.open],
                        [Skull, tr('З них падінь'), summary.crashes],
                        [Bug, tr('Випадків сьогодні'), summary.today],
                    ] as const
                ).map(([Icon, label, value]) => (
                    <div key={label} className="gc-solid rounded-2xl p-4">
                        <p className="flex items-center gap-2 text-sm text-white/55">
                            <Icon className="size-4 shrink-0" />
                            {tr(label)}
                        </p>
                        <p className="mt-2 font-display text-3xl font-bold text-white tabular-nums">
                            {value}
                        </p>
                    </div>
                ))}
            </div>

            <div className="gc-solid mb-4 flex flex-wrap items-center gap-2 rounded-2xl p-2.5">
                <Segmented
                    value={status}
                    options={[
                        ['open', 'Відкриті'],
                        ['resolved', tr('Виправлені')],
                    ]}
                    onChange={(s) => visit({ status: s })}
                />
                <Segmented
                    value={platform}
                    options={PLATFORMS}
                    onChange={(p) => visit({ platform: p })}
                />
                <Segmented
                    value={days}
                    options={[
                        [1, 'Доба'],
                        [7, '7 днів'],
                        [30, '30 днів'],
                    ]}
                    onChange={(d) => visit({ days: d })}
                />
            </div>

            {groups.length === 0 ? (
                <EmptyState
                    icon={CircleCheck}
                    title={
                        status === 'open'
                            ? tr('Відкритих помилок немає')
                            : tr('Виправлених помилок ще немає')
                    }
                    text={tr(
                        'Застосунок надсилає звіти сам, щойно щось піде не так.',
                    )}
                />
            ) : (
                <div className="flex flex-col gap-3">
                    {groups.length > 1 && (
                        <CopyReport
                            text={groups.map((g) => g.report)}
                            label={tr('Скопіювати всі ({n})', {
                                n: groups.length,
                            })}
                            className="self-start"
                        />
                    )}
                    {groups.map((g) => (
                        <section
                            key={g.fingerprint}
                            className="gc-solid rounded-2xl p-4"
                        >
                            <div className="flex flex-wrap items-start gap-3">
                                <span
                                    className={cn(
                                        'mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
                                        g.kind === 'crash'
                                            ? 'bg-rose-500/15 text-rose-300'
                                            : 'bg-amber-400/15 text-amber-200',
                                    )}
                                >
                                    {g.kind === 'crash'
                                        ? tr('Падіння')
                                        : tr('Помилка')}
                                </span>
                                <div className="min-w-0 grow basis-60">
                                    <p className="font-mono text-sm [overflow-wrap:anywhere] text-white">
                                        {g.message}
                                    </p>
                                    <p className="mt-1.5 text-xs text-white/50">
                                        {tr(
                                            '{n} випадків · уперше {first} · востаннє {last}',
                                            {
                                                n: g.count,
                                                first: when(g.first_seen_at),
                                                last: when(g.last_seen_at),
                                            },
                                        )}
                                        {g.route ? ` · ${g.route}` : ''}
                                        {g.device ? ` · ${g.device}` : ''}
                                        {g.os ? ` · ${g.os}` : ''}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {g.versions.map((v) => (
                                            <span
                                                key={v.version}
                                                className="rounded-md bg-white/[0.06] px-2 py-0.5 text-xs text-white/70 tabular-nums"
                                            >
                                                {v.version} × {v.count}
                                            </span>
                                        ))}
                                        {g.platforms.map((p) => (
                                            <span
                                                key={p}
                                                className="rounded-md bg-sky-500/10 px-2 py-0.5 text-xs text-sky-200"
                                            >
                                                {tr(
                                                    PLATFORMS.find(
                                                        ([k]) => k === p,
                                                    )?.[1] ?? p,
                                                )}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <CopyReport
                                        text={g.report}
                                        label={tr('Скопіювати для розробника')}
                                    />
                                    {g.stack && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOpenStack(
                                                    openStack === g.fingerprint
                                                        ? null
                                                        : g.fingerprint,
                                                )
                                            }
                                            className="gc-solid-2 rounded-xl px-3 py-1.5 text-sm text-white/70 hover:text-white"
                                        >
                                            {openStack === g.fingerprint
                                                ? tr('Сховати стек')
                                                : tr('Стек')}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            resolve(g.fingerprint, g.open)
                                        }
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium',
                                            g.open
                                                ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                                : 'gc-solid-2 text-white/70 hover:text-white',
                                        )}
                                    >
                                        {g.open ? (
                                            <CircleCheck className="size-4" />
                                        ) : (
                                            <RotateCcw className="size-4" />
                                        )}
                                        {g.open
                                            ? tr('Виправлено')
                                            : tr('Повернути')}
                                    </button>
                                </div>
                            </div>
                            {openStack === g.fingerprint && g.stack && (
                                <pre className="mt-3 max-h-80 overflow-auto rounded-xl bg-black/30 p-3 text-xs leading-relaxed whitespace-pre-wrap text-white/70">
                                    {g.stack}
                                </pre>
                            )}
                        </section>
                    ))}
                </div>
            )}
        </>
    );
}
