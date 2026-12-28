import {
    CircleHelp,
    AlertTriangle,
    Briefcase,
    CheckCircle2,
    Clock3,
    Coins,
    Swords,
    XCircle,
    MoreHorizontal,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { timeAgo } from '@/lib/format';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FamilyReportItem, ReportType } from '@/types';
import { kyivDate } from './ui';
import { tr } from '@/lib/i18n';

export const reportIcons: Record<ReportType, LucideIcon> = {
    bizwar: Swords,
    contract: Briefcase,
    investment: Coins,
    other: MoreHorizontal,
};

const tierLabels = {
    light: tr('Легкий'),
    medium: tr('Середній'),
    heavy: tr('Важкий'),
};

export function reportSummary(r: FamilyReportItem): string {
    const d = r.data ?? {};
    switch (r.type) {
        case 'bizwar':
            return tr('{v} перемог · {v2} поразок{v3}', {
                v: d.wins ?? 0,
                v2: d.losses ?? 0,
                v3: d.hours?.length
                    ? ` · ${d.hours.map((h) => `${h}:00`).join(', ')}`
                    : '',
            });
        case 'contract':
            return `${d.count ?? 0} × ${tierLabels[d.tier ?? 'light']}`;
        case 'investment':
            return tr('Інвестиція {uah}', { uah: uah(d.amount ?? 0) });
        default:
            return r.description ?? tr('Інше');
    }
}

const statusView = {
    pending: {
        icon: Clock3,
        label: tr('На перевірці'),
        tone: 'bg-amber-400/15 text-amber-400',
    },
    approved: {
        icon: CheckCircle2,
        label: tr('Схвалено'),
        tone: 'bg-emerald-500/15 text-emerald-400',
    },
    rejected: {
        icon: XCircle,
        label: tr('Відхилено'),
        tone: 'bg-red-500/15 text-red-400',
    },
};

export function ReportStatus({
    status,
}: {
    status: FamilyReportItem['status'];
}) {
    const s = statusView[status];

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs font-medium',
                s.tone,
            )}
        >
            <s.icon className="size-3" /> {s.label}
        </span>
    );
}

export function ReportRow({
    report,
    meId,
}: {
    report: FamilyReportItem;
    meId: number;
}) {
    const Icon = reportIcons[report.type] ?? CircleHelp;
    const similar = !!report.flags?.similar_reports;
    // Плитка-статус ліворуч: схожий скрін — червона, схвалено — зелена, інакше — тип звіту.
    const box = similar
        ? 'bg-red-500/15 text-red-400'
        : report.status === 'approved'
          ? 'bg-emerald-500/15 text-emerald-400'
          : report.status === 'rejected'
            ? 'bg-[var(--gc-l3)] text-white/50'
            : 'bg-amber-400/15 text-amber-400';

    const money = (
        <>
            <div
                className={cn(
                    'text-sm font-bold whitespace-nowrap tabular-nums',
                    report.status === 'approved'
                        ? 'text-emerald-400'
                        : report.status === 'rejected'
                          ? 'text-white/50 line-through'
                          : 'text-white',
                )}
            >
                {report.reward > 0 ? uah(report.reward) : '—'}
            </div>
            {report.points > 0 && (
                <div className="text-xs font-semibold text-amber-400">
                    +{tr('{n} балів', { n: report.points })}
                </div>
            )}
        </>
    );

    return (
        <article className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-2.5 odd:bg-[var(--gc-l2)] sm:grid-cols-[40px_minmax(0,1fr)_auto_104px]">
            <span
                className={cn(
                    'flex size-10 items-center justify-center rounded-xl',
                    box,
                )}
            >
                {similar ? (
                    <AlertTriangle className="size-5" />
                ) : (
                    <Icon className="size-5" />
                )}
            </span>
            <div className="min-w-0">
                <div className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate text-sm font-semibold text-white">
                        {report.type_label}
                    </span>
                    <span className="shrink-0 text-xs text-white/50 tabular-nums max-sm:hidden">
                        #{report.id} · {kyivDate(report.event_date)}
                    </span>
                </div>
                <div className="truncate text-[13px] text-white/60">
                    {reportSummary(report)}
                </div>
                <div className="truncate text-xs text-white/50 tabular-nums sm:hidden">
                    #{report.id} · {kyivDate(report.event_date)}
                </div>
                <div className="truncate text-xs text-white/50">
                    {report.for_friend &&
                        (report.beneficiary.id === meId
                            ? tr('від {display} · ', {
                                  display: report.submitter.display,
                              })
                            : tr('за {display} · ', {
                                  display: report.beneficiary.display,
                              }))}
                    {timeAgo(report.created_at)}
                    {report.reviewer &&
                        tr(' · перевірив {display}', {
                            display: report.reviewer.display,
                        })}
                </div>
            </div>
            <div className="flex flex-col items-end gap-1 max-sm:col-start-3">
                <ReportStatus status={report.status} />
                {similar && (
                    <span className="inline-flex items-center gap-1 rounded-chip bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-400">
                        <AlertTriangle className="size-3" />{' '}
                        {tr('схожий скриншот')}
                    </span>
                )}
                <div className="text-right sm:hidden">{money}</div>
            </div>
            <div className="text-right max-sm:hidden">{money}</div>
            {report.review_comment && (
                <p className="col-span-full mt-2 rounded-lg bg-[var(--gc-l3)] px-3 py-2 text-xs text-white/75 sm:ml-[52px]">
                    {report.review_comment}
                </p>
            )}
        </article>
    );
}
