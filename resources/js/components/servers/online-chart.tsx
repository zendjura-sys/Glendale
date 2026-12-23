import { useState } from 'react';
import { clockTime, formatDate, shortNumber } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type OnlineDay = { day: string; players: number; average: number };
export type OnlineHours = {
    hours: { at: string; players: number | null }[];
    best: number | null;
};

/** Онлайн сервера: остання доба по годинах або два тижні по днях. Наведіть чи торкніться — точне число. */
export function OnlineChart({
    days,
    hours,
}: {
    days: OnlineDay[];
    hours: OnlineHours;
}) {
    const [tab, setTab] = useState<'day' | 'weeks'>(
        hours.hours.length ? 'day' : 'weeks',
    );
    const [picked, setPicked] = useState<number | null>(null);
    const bars =
        tab === 'day'
            ? hours.hours.map((h) => ({
                  key: h.at,
                  label: clockTime(h.at),
                  value: h.players,
                  note: null as number | null,
              }))
            : days.map((d) => ({
                  key: d.day,
                  label: formatDate(d.day),
                  value: d.players as number | null,
                  note: d.average as number | null,
              }));
    const peak = Math.max(1, ...bars.map((b) => b.value ?? 0));
    const top = bars.findIndex((b) => b.value === peak);
    const shown = bars[picked ?? (top === -1 ? bars.length - 1 : top)];

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
                <h2 className="flex-1 font-display text-xl font-bold">
                    {tr('Онлайн')}
                </h2>
                <div className="flex gap-1" role="group">
                    {(
                        [
                            ['day', tr('Доба')],
                            ['weeks', tr('Два тижні')],
                        ] as const
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={tab === key}
                            onClick={() => {
                                setTab(key);
                                setPicked(null);
                            }}
                            className={cn(
                                'h-10 rounded-xl px-3 text-sm',
                                tab === key
                                    ? 'bg-[var(--gc-l3)] font-semibold'
                                    : 'text-[var(--gc-text-2)]',
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>
            {bars.length === 0 || !shown ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr('Даних ще немає: рахуємо онлайн кожні 10 хвилин.')}
                </p>
            ) : (
                <>
                    <p
                        className="text-sm text-[var(--gc-text-2)]"
                        aria-live="polite"
                    >
                        {picked === null && tr('Найбільше') + ': '}
                        <strong className="text-[var(--gc-text)] tabular-nums">
                            {shown.value === null
                                ? tr('немає даних')
                                : tr('{n} гравців', { n: shown.value })}
                        </strong>
                        {', '}
                        {shown.label}
                        {shown.note !== null &&
                            ` · ${tr('у середньому {n}', { n: shown.note })}`}
                    </p>
                    <div className="flex h-28 items-end gap-[2px]">
                        {bars.map((bar, i) => (
                            <button
                                key={bar.key}
                                type="button"
                                aria-label={`${bar.label}: ${bar.value ?? tr('немає даних')}`}
                                onPointerEnter={() => setPicked(i)}
                                onPointerLeave={() => setPicked(null)}
                                onFocus={() => setPicked(i)}
                                onBlur={() => setPicked(null)}
                                className="flex h-full min-w-0 flex-1 items-end"
                            >
                                <span
                                    className={cn(
                                        'w-full rounded-t-[4px]',
                                        bar.value === null
                                            ? 'bg-[var(--gc-hairline)]'
                                            : 'bg-primary',
                                        picked !== null &&
                                            picked !== i &&
                                            'opacity-45',
                                    )}
                                    style={{
                                        height: `${Math.max(2, ((bar.value ?? 0) / peak) * 100)}%`,
                                    }}
                                />
                            </button>
                        ))}
                    </div>
                    <div className="flex justify-between text-xs text-[var(--gc-text-2)] tabular-nums">
                        <span>{bars[0].label}</span>
                        <span>{tr('до {n}', { n: shortNumber(peak) })}</span>
                        <span>{bars[bars.length - 1].label}</span>
                    </div>
                    {hours.best !== null && (
                        <p className="text-sm">
                            {tr('Найлюдніше близько {h}:00 за Києвом.', {
                                h: hours.best,
                            })}
                        </p>
                    )}
                </>
            )}
        </div>
    );
}
