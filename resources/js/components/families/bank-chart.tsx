import { tr } from '@/lib/i18n';
import { uah, uahShort } from '@/lib/money';

export type BankWeek = {
    week: string;
    in: number;
    out: number;
    after: number | null;
};

const label = (iso: string) => {
    const [, m, d] = iso.split('-');
    return `${d}.${m}`;
};

/**
 * Прихід і розхід по тижнях (8 останніх): пари стовпчиків, підпис тижня знизу,
 * точна сума — у підказці й у тексті для дикторів.
 */
export function BankChart({ weeks }: { weeks: BankWeek[] }) {
    const peak = Math.max(1, ...weeks.flatMap((w) => [w.in, w.out]));
    const total = weeks.reduce(
        (sum, w) => ({ in: sum.in + w.in, out: sum.out + w.out }),
        { in: 0, out: 0 },
    );
    const last = [...weeks].reverse().find((w) => w.after !== null);

    if (total.in === 0 && total.out === 0) {
        return (
            <p className="text-sm text-[var(--gc-text-2)]">
                {tr('За 8 тижнів руху грошей не було.')}
            </p>
        );
    }

    return (
        <figure className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--gc-text-2)]">
                <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-emerald-400" />
                    {tr('Прихід')} · {uahShort(total.in)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-rose-400" />
                    {tr('Розхід')} · {uahShort(total.out)}
                </span>
                {last && (
                    <span className="ml-auto tabular-nums">
                        {tr('Залишок: {sum}', { sum: uah(last.after ?? 0) })}
                    </span>
                )}
            </div>
            <div
                className="grid h-36 items-end gap-2"
                style={{
                    gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
                }}
            >
                {weeks.map((w) => (
                    <div
                        key={w.week}
                        className="flex h-full flex-col justify-end gap-1"
                        title={`${label(w.week)}: +${uah(w.in)} / −${uah(w.out)}`}
                    >
                        <div className="flex flex-1 items-end justify-center gap-0.5">
                            <span
                                className="w-2.5 rounded-t-sm bg-emerald-400 sm:w-3.5"
                                style={{
                                    height: `${(w.in / peak) * 100}%`,
                                    minHeight: w.in ? 2 : 0,
                                }}
                            />
                            <span
                                className="w-2.5 rounded-t-sm bg-rose-400 sm:w-3.5"
                                style={{
                                    height: `${(w.out / peak) * 100}%`,
                                    minHeight: w.out ? 2 : 0,
                                }}
                            />
                        </div>
                        <span className="text-center text-[11px] text-[var(--gc-text-2)] tabular-nums">
                            {label(w.week)}
                        </span>
                    </div>
                ))}
            </div>
            <figcaption className="sr-only">
                {weeks
                    .map(
                        (w) =>
                            `${label(w.week)}: ${tr('прихід')} ${uah(w.in)}, ${tr('розхід')} ${uah(w.out)}`,
                    )
                    .join('; ')}
            </figcaption>
        </figure>
    );
}
