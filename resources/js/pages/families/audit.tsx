import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import { InfiniteScroll } from '@/components/families/section-embed';
import { ListSkeleton } from '@/components/gc/skeletons';
import { Lock, ScrollText } from 'lucide-react';
import { useState } from 'react';
import { FamilyShell } from '@/components/families/family-shell';
import { Empty, Panel, kyivDateTime } from '@/components/families/ui';
import { selectClass } from '@/components/gc/admin';
import type { AuditEntry, FamilyShellProps, Paginated } from '@/types';
import { tr } from '@/lib/i18n';

type Props = FamilyShellProps & {
    logs: Paginated<AuditEntry>;
    actions: Record<string, string>;
    action: string | null;
    member?: number | null;
    people?: { id: number; name: string }[];
};

const formatValue = (value: unknown): string => {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'boolean') return value ? tr('так') : tr('ні');
    if (typeof value === 'object') return JSON.stringify(value);

    return String(value as string | number);
};

export default function FamilyAudit(props: Props) {
    const { family, logs, actions, action, member = null, people = [] } = props;
    const filter = (next: { action?: string | null; member?: number | null }) =>
        router.get(
            `/f/${family.slug}/audit`,
            {
                action:
                    (next.action !== undefined ? next.action : action) ||
                    undefined,
                member:
                    (next.member !== undefined ? next.member : member) ||
                    undefined,
            },
            { preserveScroll: true, preserveState: true, replace: true },
        );
    const [open, setOpen] = useState<number | null>(null);

    return (
        <FamilyShell {...props} title={tr('Аудит')}>
            <Panel
                actions={
                    <div className="grid w-full gap-2 sm:grid-cols-2">
                        {people.length > 0 && (
                            <select
                                aria-label={tr('Учасник')}
                                value={member ?? ''}
                                onChange={(e) =>
                                    filter({
                                        member: Number(e.target.value) || null,
                                    })
                                }
                                className={cn(selectClass, 'w-full min-w-0')}
                            >
                                <option value="">{tr('Усі учасники')}</option>
                                {people.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        )}
                        <select
                            aria-label={tr('Дія')}
                            value={action ?? ''}
                            onChange={(e) =>
                                filter({ action: e.target.value || null })
                            }
                            className={cn(selectClass, 'w-full min-w-0')}
                        >
                            <option value="">{tr('Усі дії')}</option>
                            {Object.entries(actions).map(([k, v]) => (
                                <option key={k} value={k}>
                                    {v}
                                </option>
                            ))}
                        </select>
                    </div>
                }
            >
                <p className="mb-3 flex items-center gap-1.5 text-xs text-white/40">
                    <Lock className="size-3.5" />{' '}
                    {tr(
                        'Записи незмінні: їх не може відредагувати чи видалити навіть лідер.',
                    )}
                </p>
                {logs.data.length === 0 ? (
                    <Empty icon={ScrollText} text={tr('Записів немає')} />
                ) : (
                    <InfiniteScroll
                        data="logs"
                        loading={
                            <ListSkeleton rows={3} avatar="none" card={false} />
                        }
                        preserveUrl
                    >
                        <ul className="divide-y divide-white/[0.05]">
                            {logs.data.map((l) => (
                                <li key={l.id} className="py-2.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setOpen(open === l.id ? null : l.id)
                                        }
                                        className="flex w-full items-start gap-3 text-left"
                                    >
                                        <span className="mt-0.5 w-20 shrink-0 text-xs text-white/35 tabular-nums sm:w-24">
                                            {kyivDateTime(l.created_at)}
                                        </span>
                                        <div className="min-w-0 flex-1 text-sm">
                                            <span className="font-semibold text-white">
                                                {l.action_label}
                                            </span>
                                            {l.target && (
                                                <span className="text-xs text-white/70">
                                                    {' '}
                                                    → {l.target}
                                                </span>
                                            )}
                                            <div className="text-xs text-white/40">
                                                {l.actor ?? tr('Система')}
                                            </div>
                                        </div>
                                    </button>
                                    {open === l.id && l.details && (
                                        <dl className="gc-solid-2 mt-2 grid grid-cols-1 gap-x-4 gap-y-1 rounded-xl p-3 text-xs sm:ml-27 sm:grid-cols-[auto_1fr]">
                                            {Object.entries(l.details).map(
                                                ([k, v]) => (
                                                    <div
                                                        key={k}
                                                        className="contents"
                                                    >
                                                        <dt className="text-white/40">
                                                            {k}
                                                        </dt>
                                                        <dd className="break-all text-white/75">
                                                            {formatValue(v)}
                                                        </dd>
                                                    </div>
                                                ),
                                            )}
                                        </dl>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </InfiniteScroll>
                )}
            </Panel>
        </FamilyShell>
    );
}
