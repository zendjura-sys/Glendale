import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { dayKey } from '@/lib/event-time';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Props = {
    /** Скільки подій кожного дня. */
    counts: Map<string, number>;
    day: string | null;
    onPick: (day: string | null) => void;
};

const label = (date: Date) =>
    date.toLocaleDateString(LOCALE, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
    });

/** Телефон: два тижні стрічкою. */
export function DayStrip({ counts, day, onPick }: Props) {
    const days = Array.from({ length: 14 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);

        return d;
    });

    return (
        <div className="-mx-1 mb-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-1 lg:hidden">
            {days.map((d) => {
                const key = dayKey(d);
                const count = counts.get(key) ?? 0;

                return (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={day === key}
                        aria-label={`${label(d)} · ${tr('Подій: {n}', { n: count })}`}
                        onClick={() => onPick(day === key ? null : key)}
                        className={cn(
                            'flex h-16 w-12 shrink-0 flex-col items-center justify-center rounded-xl transition',
                            day === key
                                ? 'bg-primary text-primary-foreground'
                                : 'gc-solid text-white',
                            count === 0 && day !== key && 'text-white/60',
                        )}
                    >
                        <span className="text-xs">
                            {d.toLocaleDateString(LOCALE, { weekday: 'short' })}
                        </span>
                        <span className="text-base font-semibold">
                            {d.getDate()}
                        </span>
                        <span
                            className={cn(
                                'size-1.5 rounded-full',
                                count === 0
                                    ? 'bg-transparent'
                                    : day === key
                                      ? 'bg-current'
                                      : 'bg-[var(--gc-accent)]',
                            )}
                        />
                    </button>
                );
            })}
        </div>
    );
}

/** Комп’ютер: місяць сіткою; день із подіями — з крапкою. */
export function MonthGrid({ counts, day, onPick }: Props) {
    const [month, setMonth] = useState(() => {
        const d = new Date();

        return new Date(d.getFullYear(), d.getMonth(), 1);
    });
    const shift = (n: number) =>
        setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
    const lead = (month.getDay() + 6) % 7;
    const total = new Date(
        month.getFullYear(),
        month.getMonth() + 1,
        0,
    ).getDate();
    const cells = [
        ...Array.from({ length: lead }, () => null),
        ...Array.from(
            { length: total },
            (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1),
        ),
    ];
    // 1 січня 2024 — понеділок: назви днів мовою людини.
    const week = Array.from({ length: 7 }, (_, i) =>
        new Date(2024, 0, i + 1).toLocaleDateString(LOCALE, {
            weekday: 'short',
        }),
    );
    const today = dayKey(new Date());
    const arrow =
        'flex size-9 items-center justify-center rounded-lg text-white/70 transition hover:bg-[var(--gc-l2)] hover:text-white';

    return (
        <div className="gc-solid rounded-2xl p-3.5">
            <div className="mb-2 flex items-center justify-between">
                <button
                    type="button"
                    className={arrow}
                    onClick={() => shift(-1)}
                    aria-label={tr('Попередній місяць')}
                >
                    <ChevronLeft className="size-4" />
                </button>
                <p className="text-sm font-semibold text-white first-letter:uppercase">
                    {month.toLocaleDateString(LOCALE, {
                        month: 'long',
                        year: 'numeric',
                    })}
                </p>
                <button
                    type="button"
                    className={arrow}
                    onClick={() => shift(1)}
                    aria-label={tr('Наступний місяць')}
                >
                    <ChevronRight className="size-4" />
                </button>
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center">
                {week.map((w) => (
                    <span key={w} className="py-1 text-xs text-white/55">
                        {w}
                    </span>
                ))}
                {cells.map((d, i) => {
                    if (d === null) return <span key={`e${i}`} />;
                    const key = dayKey(d);
                    const count = counts.get(key) ?? 0;

                    return (
                        <button
                            key={key}
                            type="button"
                            disabled={count === 0}
                            aria-pressed={day === key}
                            aria-label={`${label(d)} · ${tr('Подій: {n}', { n: count })}`}
                            onClick={() => onPick(day === key ? null : key)}
                            className={cn(
                                'relative flex aspect-square items-center justify-center rounded-lg text-sm transition',
                                day === key
                                    ? 'bg-primary font-semibold text-primary-foreground'
                                    : count > 0
                                      ? 'bg-[var(--gc-l2)] font-semibold text-white hover:bg-[var(--gc-l3)]'
                                      : 'text-white/50',
                                key === today &&
                                    day !== key &&
                                    'outline outline-1 outline-[var(--gc-accent)]',
                            )}
                        >
                            {d.getDate()}
                            {count > 0 && (
                                <span
                                    className={cn(
                                        'absolute bottom-1 size-1 rounded-full',
                                        day === key
                                            ? 'bg-current'
                                            : 'bg-[var(--gc-accent)]',
                                    )}
                                />
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
