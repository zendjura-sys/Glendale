import { router } from '@inertiajs/react';
import { DoorOpen } from 'lucide-react';
import { useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type LeaveSummary = {
    total: number;
    items: { key: string; label: string; count: number }[];
};

/** «Вийти з сім’ї» й одне необов’язкове питання: чому. Відповідь анонімна. */
export function LeaveFamily({
    base,
    options,
}: {
    base: string;
    options: Record<string, string>;
}) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="ml-auto text-xs text-[var(--gc-text-2)] transition hover:text-red-400"
            >
                {tr('Вийти з сім’ї')}
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="gap-4 sm:max-w-md">
                    <div>
                        <DialogTitle className="font-display text-lg font-semibold text-white">
                            {tr('Вийти з сім’ї?')}
                        </DialogTitle>
                        <DialogDescription className="mt-1 text-sm text-white/60">
                            {tr(
                                'Баланс залишиться в історії, але вивести його вже не вийде.',
                            )}
                        </DialogDescription>
                    </div>
                    <fieldset>
                        <legend className="text-sm font-semibold text-[var(--gc-text)]">
                            {tr('Чому йдете? (необов’язково)')}
                        </legend>
                        <p className="mt-0.5 mb-2 text-[13px] text-[var(--gc-text-2)]">
                            {tr(
                                'Анонімно: лідер побачить лише загальний підсумок, коли відповідей буде щонайменше 5.',
                            )}
                        </p>
                        <div className="flex flex-col gap-1.5">
                            {Object.entries(options).map(([key, label]) => (
                                <button
                                    key={key}
                                    type="button"
                                    aria-pressed={reason === key}
                                    onClick={() =>
                                        setReason(reason === key ? null : key)
                                    }
                                    className={cn(
                                        'min-h-10 rounded-xl px-3.5 py-2 text-left text-sm transition',
                                        reason === key
                                            ? 'bg-[#2f5df0] text-[#fff]'
                                            : 'bg-[var(--gc-l2)] text-[var(--gc-text)] hover:bg-[var(--gc-l3)]',
                                    )}
                                >
                                    {tr(label)}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="gc-ghost-btn h-10 px-4"
                        >
                            {tr('Залишитися')}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                                router.post(
                                    `${base}/leave`,
                                    { reason },
                                    {
                                        onStart: () => setBusy(true),
                                        onFinish: () => setBusy(false),
                                    },
                                )
                            }
                            className="inline-flex h-10 items-center rounded-xl bg-red-500/15 px-4 text-sm font-semibold text-red-400 transition hover:bg-red-500/25 disabled:opacity-50"
                        >
                            {tr('Вийти')}
                        </button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}

/** Підсумок лідерові: чому йшли за останні три місяці. */
export function LeaveReasonsCard({ data }: { data: LeaveSummary }) {
    return (
        <section className="gc-solid rounded-2xl p-4">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--gc-text)]">
                <DoorOpen className="size-4.5" />
                {tr('Чому йшли з сім’ї')}
            </h2>
            <p className="mt-0.5 mb-3 text-[13px] text-[var(--gc-text-2)]">
                {tr(
                    'За останні три місяці · відповідей: {n}. Оновлюється щоп’ять відповідей, щоб лишатися анонімним.',
                    { n: data.total },
                )}
            </p>
            <ul className="space-y-2.5">
                {data.items.map((item) => (
                    <li key={item.key} className="text-sm">
                        <span className="flex justify-between gap-3 text-[var(--gc-text)]">
                            <span>{tr(item.label)}</span>
                            <span className="tabular-nums">{item.count}</span>
                        </span>
                        <span
                            aria-hidden
                            className="mt-1 block h-1.5 rounded-full bg-[var(--gc-l3)]"
                        >
                            <span
                                className="block h-full rounded-full bg-[#2f5df0]"
                                style={{
                                    width: `${(item.count / data.total) * 100}%`,
                                }}
                            />
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
