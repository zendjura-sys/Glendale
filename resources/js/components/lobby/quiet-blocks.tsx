import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { keepBlocks } from '@/lib/lobby-use';

/** «Ви це не відкриваєте»: блоки лобі, яких давно не торкались. Прибрати чи лишити — вирішує людина. */
export function QuietBlocks({
    userId,
    items,
    selected,
    onChange,
}: {
    userId: number;
    items: { key: string; label: string }[];
    selected: string[];
    onChange: (next: string[]) => void;
}) {
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(false);
    if (done || items.length === 0) return null;

    const keys = items.map((i) => i.key);
    const keep = () => {
        keepBlocks(userId, keys);
        setDone(true);
    };
    const save = (categories: string[]) =>
        api('PUT', '/settings/lobby-categories', { categories }).then(() =>
            onChange(categories),
        );
    const hide = () => {
        setBusy(true);
        save(selected.filter((key) => !keys.includes(key)))
            .then(() => {
                keep();
                toast.success(
                    tr('Прибрали. Повернути можна в «Що показувати».'),
                    {
                        action: {
                            label: tr('Повернути'),
                            onClick: () =>
                                void save(selected).catch(() =>
                                    toast.error(
                                        tr('Не вдалося зберегти лобі.'),
                                    ),
                                ),
                        },
                    },
                );
            })
            .catch(() => toast.error(tr('Не вдалося зберегти лобі.')))
            .finally(() => setBusy(false));
    };

    return (
        <section
            data-test="quiet-blocks"
            className="flex flex-wrap items-center gap-3 rounded-2xl bg-[var(--gc-l2)] p-4"
        >
            <Sparkles className="size-5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1 basis-64">
                <h2 className="text-[15px] font-semibold">
                    {tr('Прибрати те, що ви не відкриваєте?')}
                </h2>
                <p className="text-sm text-[var(--gc-text-2)]">
                    {items.map((i) => i.label).join(', ')}
                </p>
            </div>
            <div className="flex gap-2">
                <button
                    type="button"
                    className="gc-ghost-btn"
                    onClick={keep}
                    disabled={busy}
                >
                    {tr('Лишити')}
                </button>
                <button
                    type="button"
                    className="gc-primary-btn h-10 px-4"
                    onClick={hide}
                    disabled={busy}
                >
                    {tr('Прибрати')}
                </button>
            </div>
        </section>
    );
}
