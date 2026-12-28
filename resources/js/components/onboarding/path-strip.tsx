import { Check } from 'lucide-react';
import { Fragment, useState } from 'react';
import { listWords } from '@/lib/modes';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type PathDay = { day: number; items: { key: string; name: string }[] };

/** Смуга семи днів: •—•—•. Точка — день; натиснути — побачити, що того дня відкриється. */
export function PathStrip({
    days,
    today,
    className,
}: {
    days: PathDay[];
    /** Сьогоднішній день; 0 — шлях ще не почато. */
    today: number;
    className?: string;
}) {
    // Спершу — завтрашній день: людина хоче знати, що буде далі.
    const [open, setOpen] = useState(Math.min(today + 1, days.length));
    const picked = days.find((day) => day.day === open);
    const names = listWords((picked?.items ?? []).map((item) => tr(item.name)));

    return (
        <div className={className}>
            <ol
                className="-mx-0.5 flex items-center"
                aria-label={tr('Сім днів')}
            >
                {days.map((day, i) => {
                    const done = day.day < today;
                    const now = day.day === today;

                    return (
                        <Fragment key={day.day}>
                            {i > 0 && (
                                <li
                                    aria-hidden
                                    className={cn(
                                        'h-0.5 min-w-1 flex-1 rounded-full',
                                        day.day <= today
                                            ? 'bg-primary'
                                            : 'bg-[var(--gc-l3)]',
                                    )}
                                />
                            )}
                            <li className="shrink-0">
                                <button
                                    type="button"
                                    aria-current={now ? 'step' : undefined}
                                    aria-pressed={open === day.day}
                                    aria-label={tr('День {n}', { n: day.day })}
                                    onClick={() => setOpen(day.day)}
                                    className="group grid h-11 w-9 place-items-center sm:w-11"
                                >
                                    <span
                                        className={cn(
                                            'grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums transition',
                                            done || now
                                                ? 'bg-primary text-primary-foreground'
                                                : 'gc-solid-2 group-hover:bg-[var(--gc-l3)]',
                                            open === day.day &&
                                                'ring-2 ring-[var(--gc-text)] ring-offset-2 ring-offset-[var(--gc-l1)]',
                                        )}
                                    >
                                        {done ? (
                                            <Check className="size-4" />
                                        ) : (
                                            day.day
                                        )}
                                    </span>
                                </button>
                            </li>
                        </Fragment>
                    );
                })}
            </ol>
            <p className="mt-2 text-sm" aria-live="polite">
                <span className="font-semibold">
                    {open === today
                        ? tr('Сьогодні')
                        : today > 0 && open === today + 1
                          ? tr('Завтра')
                          : tr('День {n}', { n: open })}
                </span>
                {names !== '' && (
                    <span className="text-[var(--gc-text-2)]">: {names}</span>
                )}
            </p>
        </div>
    );
}
