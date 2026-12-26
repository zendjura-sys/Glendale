import { Flame } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { localInput } from '@/lib/event-time';
import { LOCALE, tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';

type Hours = { hours: { hour: string; at: string }[]; enough: boolean };

/** Три години, коли на записи людини реагують найчастіше. Мало даних — блоку немає (T122). */
export function BestHours({
    onPick,
    value,
    className,
}: {
    /** Дотик ставить найближчий такий час (значення для datetime-local). */
    onPick?: (at: string) => void;
    value?: string;
    className?: string;
}) {
    const on = usePlugin('best_time');
    const [data, setData] = useState<Hours | null>(null);
    useEffect(() => {
        if (!on) return;
        let gone = false;
        api<Hours>('GET', '/me/best-hours').then(
            (d) => !gone && setData(d),
            () => undefined,
        );

        return () => {
            gone = true;
        };
    }, [on]);

    if (!on || !data?.enough) return null;

    return (
        <div className={cn('flex flex-wrap items-center gap-1.5', className)}>
            <span className="inline-flex items-center gap-1.5 text-xs text-white/60">
                <Flame className="size-3.5" />
                {tr('Вас найбільше читають')}
            </span>
            {data.hours.map(({ hour, at }) => {
                const local = localInput(at);
                const label = new Date(at).toLocaleTimeString(LOCALE, {
                    hour: '2-digit',
                    minute: '2-digit',
                });

                return onPick ? (
                    <button
                        key={hour}
                        type="button"
                        onClick={() => onPick(local)}
                        aria-pressed={value === local}
                        className={cn(
                            'h-8 rounded-full px-3 text-xs font-semibold tabular-nums transition',
                            value === local
                                ? 'bg-(--gc-text) text-(--gc-l1)'
                                : 'bg-white/[0.08] text-white/80 hover:text-white',
                        )}
                    >
                        {label}
                    </button>
                ) : (
                    <span
                        key={hour}
                        className="rounded-full bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-white tabular-nums"
                    >
                        {label}
                    </span>
                );
            })}
        </div>
    );
}
