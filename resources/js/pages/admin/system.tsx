import { MasterDetail } from '@/components/admin/master-detail';
import { Head, Link, router } from '@inertiajs/react';
import {
    Archive,
    Bug,
    Check,
    CheckCheck,
    DatabaseBackup,
    Download,
    ListChecks,
    RotateCcw,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { CopyReport } from '@/components/admin/copy-report';
import { PageHeader, StatCard } from '@/components/gc/admin';
import { formatBytes, formatDate, timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Backup = { name: string; size: number; created_at: string };
type FailedJob = {
    uuid: string;
    queue: string;
    job: string;
    error: string;
    failed_at: string;
};
type Queue = {
    pending: number;
    oldest: number | null;
    failed_total: number;
    failed: FailedJob[];
};
type ErrorRow = {
    id: number;
    class: string;
    message: string;
    file: string | null;
    line: number | null;
    url: string | null;
    method: string | null;
    count: number;
    first_seen_at: string;
    last_seen_at: string;
    resolved: boolean;
    report: string;
};

/** Адмінка → Система: резервні копії бази й журнал помилок. */
export default function AdminSystem({
    backups,
    backup_stale,
    backup_cloud,
    log: errors,
    queue,
    show,
    stats,
}: {
    backups: Backup[];
    backup_stale: boolean;
    backup_cloud: {
        ready: boolean;
        last: {
            at: string;
            ok: boolean;
            file: string;
            error: string | null;
        } | null;
    };
    log: ErrorRow[];
    queue: Queue;
    show: 'open' | 'resolved';
    stats: { open: number; today: number };
}) {
    const [busy, setBusy] = useState(false);

    const backup = () => {
        setBusy(true);
        router.post(
            '/admin/system/backups',
            {},
            { preserveScroll: true, onFinish: () => setBusy(false) },
        );
    };

    return (
        <>
            <Head title={tr('Система — Адмін-панель')} />
            <PageHeader
                title={tr('Система')}
                description={tr(
                    'Резервні копії бази (щодня о 04:10, зберігаються останні 14), черга фонових задач і журнал помилок сервера.',
                )}
            />

            <div className="mb-3.5 grid grid-cols-2 gap-3 md:grid-cols-3">
                <StatCard
                    label={tr('Відкритих помилок')}
                    value={stats.open}
                    icon={Bug}
                />
                <StatCard
                    label={tr('Помилок сьогодні')}
                    value={stats.today}
                    icon={Bug}
                    delay={50}
                />
                <StatCard
                    label={tr('Резервних копій')}
                    value={backups.length}
                    icon={Archive}
                    delay={100}
                />
            </div>

            <section className="gc-solid mb-3.5 rounded-2xl p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                    <h2 className="grow basis-40 font-semibold text-white">
                        {tr('Резервні копії')}
                    </h2>
                    <button
                        type="button"
                        onClick={backup}
                        disabled={busy}
                        className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                    >
                        <DatabaseBackup className="size-4" />
                        {busy ? tr('Створюється…') : tr('Створити зараз')}
                    </button>
                </div>
                {backup_stale && (
                    <p className="mb-3 rounded-xl bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
                        {tr(
                            'Остання копія старша за дві доби. Перевірте, що на сервері працює планувальник (schedule:run).',
                        )}
                    </p>
                )}
                {/* Хмара (№268): зашифрована копія поза сервером. */}
                {!backup_cloud.ready ? (
                    <p className="mb-3 rounded-xl bg-white/[0.04] px-3 py-2 text-sm text-white/60">
                        {tr('Копії лежать лише на цьому сервері.')}{' '}
                        <Link
                            href="/admin/integrations"
                            className="font-medium text-[var(--gc-accent)] underline underline-offset-2"
                        >
                            {tr('Підключити хмару')}
                        </Link>
                    </p>
                ) : backup_cloud.last && !backup_cloud.last.ok ? (
                    <p className="mb-3 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-200">
                        {tr('Копія не дійшла в хмару: {error}', {
                            error: backup_cloud.last.error ?? '',
                        })}
                    </p>
                ) : (
                    <p className="mb-3 rounded-xl bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200">
                        {backup_cloud.last
                            ? tr('Хмара: остання копія {file} · {at}', {
                                  file: backup_cloud.last.file,
                                  at: timeAgo(backup_cloud.last.at),
                              })
                            : tr(
                                  'Хмару підключено — наступна копія піде туди зашифрованою.',
                              )}
                    </p>
                )}
                {backups.length === 0 ? (
                    <p className="text-sm text-white/45">
                        {tr('Копій ще немає.')}
                    </p>
                ) : (
                    <ul className="divide-y divide-white/[0.06]">
                        {backups.map((b) => (
                            <li
                                key={b.name}
                                className="flex items-center gap-3 py-2 text-sm"
                            >
                                <span className="min-w-0 flex-1 truncate text-white/85">
                                    {b.name}
                                </span>
                                <span className="text-xs text-white/45">
                                    {formatBytes(b.size)} ·{' '}
                                    {formatDate(b.created_at)}
                                </span>
                                <a
                                    href={`/admin/system/backups/${b.name}`}
                                    className="rounded-lg p-2.5 text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                                    aria-label={tr('Завантажити')}
                                >
                                    <Download className="size-4" />
                                </a>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="gc-solid mb-3.5 rounded-2xl p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                    <h2 className="flex grow basis-40 items-center gap-2 font-semibold text-white">
                        <ListChecks className="size-4 text-sky-400" />
                        {tr('Черга задач')}
                    </h2>
                    {queue.failed_total > 0 && (
                        <>
                            <button
                                type="button"
                                onClick={() =>
                                    router.post(
                                        '/admin/system/jobs/all/retry',
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                                className="flex h-9 items-center gap-2 rounded-xl bg-[var(--gc-l2)] px-3 text-sm font-semibold text-white hover:bg-[var(--gc-l3)]"
                            >
                                <RotateCcw className="size-4" />
                                {tr('Повторити всі')}
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    router.delete('/admin/system/jobs/all', {
                                        preserveScroll: true,
                                    })
                                }
                                className="flex h-9 items-center gap-2 rounded-xl px-3 text-sm text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                            >
                                <Trash2 className="size-4" />
                                {tr('Очистити')}
                            </button>
                        </>
                    )}
                </div>
                <p className="mb-3 text-sm text-white/60 tabular-nums">
                    {tr('Чекають: {n}', { n: queue.pending })}
                    {queue.oldest !== null &&
                        queue.pending > 0 &&
                        ' · ' +
                            tr('найстаріша — {ago}', {
                                ago: timeAgo(
                                    new Date(queue.oldest * 1000).toISOString(),
                                ),
                            })}
                    {' · '}
                    {tr('Впали: {n}', { n: queue.failed_total })}
                </p>
                {queue.pending > 100 && (
                    <p className="mb-3 rounded-xl bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
                        {tr(
                            'У черзі понад 100 задач. Перевірте, що на сервері працює обробник черги (queue:work).',
                        )}
                    </p>
                )}
                {queue.failed.length === 0 ? (
                    <p className="text-sm text-white/45">
                        {tr('Задач, що впали, немає.')}
                    </p>
                ) : (
                    <ul className="divide-y divide-white/[0.06]">
                        {queue.failed.map((j) => (
                            <li
                                key={j.uuid}
                                className="flex items-start gap-3 py-2 text-sm"
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block font-medium break-words text-white/85">
                                        {j.job || tr('Задача')}{' '}
                                        <span className="text-xs text-white/40">
                                            {j.queue} · {timeAgo(j.failed_at)}
                                        </span>
                                    </span>
                                    <span className="block text-xs break-words text-red-300/80">
                                        {j.error}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post(
                                            `/admin/system/jobs/${j.uuid}/retry`,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                    className="rounded-lg p-2.5 text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                                    aria-label={tr('Повторити')}
                                >
                                    <RotateCcw className="size-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.delete(
                                            `/admin/system/jobs/${j.uuid}`,
                                            { preserveScroll: true },
                                        )
                                    }
                                    className="rounded-lg p-2.5 text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                                    aria-label={tr('Прибрати')}
                                >
                                    <Trash2 className="size-4" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="gc-solid rounded-2xl p-4">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <h2 className="grow basis-40 font-semibold text-white">
                        {tr('Журнал помилок')}
                    </h2>
                    {(['open', 'resolved'] as const).map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            onClick={() =>
                                router.get(
                                    '/admin/system',
                                    tab === 'open' ? {} : { show: tab },
                                    { preserveScroll: true },
                                )
                            }
                            className={cn(
                                'h-9 rounded-xl px-3 text-sm',
                                show === tab
                                    ? 'bg-primary text-white'
                                    : 'gc-solid-2 text-white/70 hover:text-white',
                            )}
                        >
                            {tab === 'open' ? tr('Відкриті') : tr('Вирішені')}
                        </button>
                    ))}
                    {errors.length > 1 && (
                        <CopyReport
                            text={errors.map((e) => e.report)}
                            label={tr('Скопіювати всі ({n})', {
                                n: errors.length,
                            })}
                        />
                    )}
                    {show === 'open' && errors.length > 1 && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(
                                    tr(
                                        'Позначити всі помилки вирішеними? Якщо якась повториться, вона знову зʼявиться тут.',
                                    ),
                                ) &&
                                router.post(
                                    '/admin/system/errors/resolve-all',
                                    {},
                                    { preserveScroll: true },
                                )
                            }
                            className="flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/60 hover:text-white"
                        >
                            <CheckCheck className="size-4" />
                            {tr('Вирішити всі')}
                        </button>
                    )}
                    {show === 'resolved' && errors.length > 0 && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(
                                    tr('Прибрати вирішені помилки з журналу?'),
                                ) &&
                                router.delete('/admin/system/errors', {
                                    preserveScroll: true,
                                })
                            }
                            className="flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/60 hover:text-red-400"
                        >
                            <Trash2 className="size-4" />
                            {tr('Очистити')}
                        </button>
                    )}
                </div>
                <MasterDetail
                    items={errors}
                    getKey={(e) => e.id}
                    empty={
                        show === 'open'
                            ? tr('Помилок немає — усе працює.')
                            : tr('Вирішених помилок немає.')
                    }
                    renderRow={(e) => (
                        <>
                            <span className="flex items-center gap-2">
                                <span className="truncate font-mono text-xs text-sky-400">
                                    {e.class}
                                </span>
                                <span className="ml-auto shrink-0 text-xs font-semibold text-white/70 tabular-nums">
                                    ×{e.count}
                                </span>
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-sm text-white/85">
                                {e.message || tr('(без тексту)')}
                            </span>
                            <span className="text-xs text-white/40">
                                {timeAgo(e.last_seen_at)}
                            </span>
                        </>
                    )}
                    renderDetail={(e) => (
                        <div className="gc-solid-2 space-y-3 rounded-2xl p-4">
                            <p className="font-mono text-xs text-sky-400">
                                {e.class}
                            </p>
                            <p className="text-sm whitespace-pre-line text-white/90">
                                {e.message || tr('(без тексту)')}
                            </p>
                            <dl className="grid gap-1 font-mono text-xs text-white/60">
                                <div>
                                    {e.file}:{e.line}
                                </div>
                                {e.url && (
                                    <div>
                                        {e.method} {e.url}
                                    </div>
                                )}
                                <div>
                                    {tr('Уперше: {first}', {
                                        first: formatDate(e.first_seen_at),
                                    })}
                                </div>
                                <div>
                                    {tr('Востаннє: {last} · разів: {n}', {
                                        last: formatDate(e.last_seen_at),
                                        n: e.count,
                                    })}
                                </div>
                            </dl>
                            <CopyReport
                                text={e.report}
                                label={tr('Скопіювати для розробника')}
                                className="mr-2"
                            />
                            {!e.resolved && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post(
                                            `/admin/system/errors/${e.id}/resolve`,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.08] px-3 text-sm text-white hover:bg-white/[0.12]"
                                >
                                    <Check className="size-4" />
                                    {tr('Вирішено')}
                                </button>
                            )}
                        </div>
                    )}
                />
            </section>
        </>
    );
}
