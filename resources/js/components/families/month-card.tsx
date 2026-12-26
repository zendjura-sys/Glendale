import { CalendarRange } from 'lucide-react';
import { Panel } from '@/components/families/ui';
import { LOCALE, tr } from '@/lib/i18n';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';

type Key = 'active' | 'reports' | 'joined' | 'left' | 'treasury';

export type FamilyMonth = {
    /** Сім’я ще замолода: з якого числа буде з чим порівнювати. */
    since?: string;
    from?: string;
    day?: number;
    prev_from?: string;
    prev_day?: number;
    rows?: { key: Key; now: number; was: number }[];
};

const date = (iso: string, day?: number) =>
    new Date(`${iso.slice(0, 8)}${String(day ?? 1).padStart(2, '0')}T12:00:00`);

const dayMonth = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric',
    month: 'long',
});

const span = (iso: string, day: number) =>
    day > 1
        ? dayMonth.formatRange(date(iso), date(iso, day))
        : dayMonth.format(date(iso));

/** «Місяць до місяця» (T102): різниця словом і числом, не лише кольором. */
export function MonthCard({ data }: { data: FamilyMonth }) {
    const label: Record<Key, string> = {
        active: tr('Активні люди'),
        reports: tr('Схвалені звіти'),
        joined: tr('Прийшли'),
        left: tr('Пішли'),
        treasury: tr('Зміна казни'),
    };

    return (
        <Panel
            flat
            title={
                data.since
                    ? tr('Порівняння ще попереду')
                    : span(data.from ?? '', data.day ?? 1)
            }
            icon={CalendarRange}
        >
            {data.since ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr(
                        'Порівняння з’явиться з {date}: спершу має минути повний місяць.',
                        { date: dayMonth.format(date(data.since)) },
                    )}
                </p>
            ) : (
                <>
                    <p className="text-xs text-[var(--gc-text-2)]">
                        {tr('проти {range}', {
                            range: span(
                                data.prev_from ?? '',
                                data.prev_day ?? 1,
                            ),
                        })}
                    </p>
                    <dl className="mt-2 space-y-2" data-family-month>
                        {data.rows?.map((r) => {
                            const diff = r.now - r.was;
                            const show = (n: number) =>
                                r.key === 'treasury' ? uah(n) : String(n);
                            const good = r.key === 'left' ? diff < 0 : diff > 0;
                            return (
                                <div
                                    key={r.key}
                                    className="flex items-center justify-between gap-3"
                                >
                                    <div>
                                        <dt className="text-sm">
                                            {label[r.key]}
                                        </dt>
                                        <dd
                                            className={cn(
                                                'text-xs',
                                                diff === 0
                                                    ? 'text-[var(--gc-text-2)]'
                                                    : good
                                                      ? 'text-emerald-400'
                                                      : 'text-amber-400',
                                            )}
                                        >
                                            {diff === 0
                                                ? tr('стільки ж')
                                                : diff > 0
                                                  ? tr('більше на {n}', {
                                                        n: show(diff),
                                                    })
                                                  : tr('менше на {n}', {
                                                        n: show(-diff),
                                                    })}
                                        </dd>
                                    </div>
                                    <dd className="text-lg font-semibold tabular-nums">
                                        {show(r.now)}
                                    </dd>
                                </div>
                            );
                        })}
                    </dl>
                </>
            )}
        </Panel>
    );
}
