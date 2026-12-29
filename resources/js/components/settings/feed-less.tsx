import { useState } from 'react';
import { toast } from 'sonner';
import { SettingsCard } from '@/layouts/settings/layout';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

export type FeedLessItem = { kind: string; value: string; label: string };

/** Автори, теми й ігри, яких людина просила показувати менше. */
export function FeedLess({ initial }: { initial: FeedLessItem[] }) {
    const [items, setItems] = useState(initial);
    if (items.length === 0) return null;

    const restore = async (item: FeedLessItem) => {
        try {
            const response = await api<{ less: FeedLessItem[] }>(
                'DELETE',
                '/feed/less',
                { kind: item.kind, value: item.value },
            );
            setItems(response.less);
        } catch {
            toast.error(tr('Не вдалося. Спробуйте ще раз.'));
        }
    };

    return (
        <SettingsCard
            title={tr('Показую менше')}
            description={tr(
                'Автори, теми й ігри, які ви прибрали зі стрічки. Натисніть, щоб повернути.',
            )}
        >
            <div className="flex flex-wrap gap-2">
                {items.map((item) => (
                    <button
                        key={item.kind + item.value}
                        type="button"
                        onClick={() => void restore(item)}
                        aria-label={tr('Повернути: {name}', {
                            name: item.label,
                        })}
                        className="gc-solid-2 min-h-11 rounded-control px-3 text-sm text-white/80"
                    >
                        {item.label} ×
                    </button>
                ))}
            </div>
        </SettingsCard>
    );
}
