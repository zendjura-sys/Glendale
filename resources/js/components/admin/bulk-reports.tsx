import { router } from '@inertiajs/react';
import { Ban, Flag, Gavel, Trash2, VolumeX, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Action = 'delete' | 'mute' | 'strike' | 'ban' | 'dismiss';

/** Вибрані скарги: зниклі з черги самі випадають, понад межу вибрати не можна. */
export function useReportSelection(
    all: { id: number; urgent?: boolean }[],
    limit: number,
) {
    const [picked, setPicked] = useState<number[]>([]);
    const available = all.slice(0, limit);
    const ids = all
        .filter((item) => picked.includes(item.id))
        .map((item) => item.id);

    return {
        ids,
        limit,
        total: available.length,
        urgent: all.filter((item) => item.urgent && ids.includes(item.id))
            .length,
        has: (id: number) => ids.includes(id),
        full: ids.length >= limit,
        toggle: (id: number) =>
            setPicked(
                ids.includes(id)
                    ? ids.filter((x) => x !== id)
                    : [...ids, id].slice(0, limit),
            ),
        all: () => setPicked(available.map((item) => item.id)),
        clear: () => setPicked([]),
    };
}

export type ReportSelection = ReturnType<typeof useReportSelection>;

/** Прапорець біля скарги: видима галочка мала, зона натискання повна. */
export function SelectBox({
    selection,
    id,
    label,
}: {
    selection: ReportSelection;
    id: number;
    label: string;
}) {
    const checked = selection.has(id);

    return (
        <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
            <Checkbox
                className="size-5 rounded-md"
                checked={checked}
                disabled={!checked && selection.full}
                onCheckedChange={() => selection.toggle(id)}
                aria-label={label}
            />
        </label>
    );
}

/** Панель рішень для вибраних скарг: «Вибрати всі» і ті самі дії, що в однієї скарги. */
export function BulkBar({
    type,
    selection,
    muteHours,
    hoursLabel,
}: {
    type: 'reports' | 'people';
    selection: ReportSelection;
    muteHours: number[];
    hoursLabel: (h: number) => string;
}) {
    const [hours, setHours] = useState(24);
    const [busy, setBusy] = useState(false);
    const count = selection.ids.length;
    const actions: {
        key: Action;
        label: string;
        icon: LucideIcon;
        tone: string;
    }[] = [
        ...(type === 'reports'
            ? [
                  {
                      key: 'delete' as const,
                      label: tr('Видалити'),
                      icon: Trash2,
                      tone: 'bg-red-500/15 text-red-400 hover:bg-red-500/25',
                  },
              ]
            : [
                  {
                      key: 'ban' as const,
                      label: tr('Заблокувати'),
                      icon: Gavel,
                      tone: 'bg-red-500/15 text-red-400 hover:bg-red-500/25',
                  },
                  {
                      key: 'strike' as const,
                      label: tr('Страйк'),
                      icon: Flag,
                      tone: 'bg-[var(--gc-l3)] text-white/80 hover:text-white',
                  },
              ]),
        {
            key: 'dismiss',
            label: tr('Відхилити'),
            icon: Ban,
            tone: 'bg-[var(--gc-l3)] text-white/80 hover:text-white',
        },
        {
            key: 'mute',
            label:
                type === 'reports'
                    ? tr('Видалити й заглушити')
                    : tr('Заборонити писати'),
            icon: VolumeX,
            tone: 'bg-amber-500/15 text-amber-200 hover:bg-amber-500/25',
        },
    ];
    const run = (action: Action, label: string) => {
        if (
            !window.confirm(
                tr('{action}: вибрано {count}. Продовжити?', {
                    action: label,
                    count,
                }),
            )
        )
            return;
        router.post(
            '/admin/moderation/bulk',
            {
                type,
                action,
                ids: selection.ids,
                hours: action === 'mute' ? hours : null,
            },
            {
                preserveScroll: true,
                onStart: () => setBusy(true),
                onSuccess: selection.clear,
                onFinish: () => setBusy(false),
            },
        );
    };

    if (selection.total < 2 && count === 0) return null;

    return (
        <div
            className={cn(
                'mb-3 rounded-xl bg-[var(--gc-l2)] px-1 py-0.5',
                count > 0 && 'sticky top-20 z-10 pb-2 shadow-lg',
            )}
        >
            <div className="flex min-h-11 items-center gap-1">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center text-sm text-white/80">
                    <span className="flex size-11 shrink-0 items-center justify-center">
                        <Checkbox
                            className="size-5 rounded-md"
                            checked={
                                count === 0
                                    ? false
                                    : count >= selection.total
                                      ? true
                                      : 'indeterminate'
                            }
                            onCheckedChange={() =>
                                count >= selection.total
                                    ? selection.clear()
                                    : selection.all()
                            }
                        />
                    </span>
                    <span role="status">
                        {count > 0
                            ? tr('Вибрано: {count}', { count })
                            : tr('Вибрати всі ({count})', {
                                  count: selection.total,
                              })}
                    </span>
                </label>
                {count > 0 && (
                    <button
                        type="button"
                        onClick={selection.clear}
                        aria-label={tr('Зняти вибір')}
                        title={tr('Зняти вибір')}
                        className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white/60 hover:text-white"
                    >
                        <X className="size-4" />
                    </button>
                )}
            </div>
            {count > 0 && (
                <div className="px-2">
                    <div className="flex flex-wrap items-center gap-2">
                        {actions.map(({ key, label, icon: Icon, tone }) => {
                            const button = (
                                <button
                                    key={key}
                                    type="button"
                                    disabled={busy}
                                    onClick={() => run(key, label)}
                                    className={cn(
                                        'inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm disabled:opacity-50',
                                        tone,
                                    )}
                                >
                                    <Icon className="size-4" />
                                    {label}
                                </button>
                            );
                            return key === 'mute' ? (
                                <span
                                    key={key}
                                    className="inline-flex items-center gap-1"
                                >
                                    <select
                                        value={hours}
                                        onChange={(e) =>
                                            setHours(Number(e.target.value))
                                        }
                                        aria-label={tr('На скільки заглушити')}
                                        className="input-glass h-10 rounded-xl px-2 text-sm text-white"
                                    >
                                        {muteHours.map((h) => (
                                            <option key={h} value={h}>
                                                {hoursLabel(h)}
                                            </option>
                                        ))}
                                    </select>
                                    {button}
                                </span>
                            ) : (
                                button
                            );
                        })}
                    </div>
                    {selection.urgent > 0 && (
                        <p className="mt-2 text-xs text-white/65">
                            {tr(
                                'Серед вибраних є скарги про безпеку дітей: {count}. Гуртом їх не відхилити, розгляньте кожну окремо.',
                                { count: selection.urgent },
                            )}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

/** Позначка скарги про безпеку дітей. */
export function UrgentMark() {
    return (
        <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-400">
            {tr('Безпека дітей')}
        </span>
    );
}
