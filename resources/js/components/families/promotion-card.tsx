import { Link } from '@inertiajs/react';
import { Check, ChevronRight, ChevronsUp } from 'lucide-react';
import { plural } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type PromotionNeed = {
    key: 'days' | 'reports' | 'shifts';
    have: number;
    need: number;
};

export type MyExam = {
    questions: number;
    pass: number | null;
    pause_hours: number | null;
    passed: boolean;
    result: string | null;
    again_at: string | null;
    attempt: { q: string; options: string[] }[] | null;
};

export type MyPromotion = {
    rank: number;
    title: string;
    needs: PromotionNeed[];
    clean: boolean;
    ready: boolean;
    exam: MyExam | null;
};

export const needLabel = (key: PromotionNeed['key']) =>
    ({
        days: tr('Днів у ранзі'),
        reports: tr('Схвалених звітів'),
        shifts: tr('Відпрацьованих змін'),
    })[key];

const left = ({ key, have, need }: PromotionNeed) => {
    const n = need - have;
    const word = {
        days: plural(n, ['день', 'дні', 'днів']),
        reports: plural(n, ['звіт', 'звіти', 'звітів']),
        shifts: plural(n, ['зміна', 'зміни', 'змін']),
    }[key];
    return tr('Лишилося: {what}', { what: `${n} ${word}` });
};

export const examAgain = (iso: string) =>
    tr('Спробувати знову можна {when}', {
        when: new Date(iso).toLocaleString(LOCALE, {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
        }),
    });

/** Рядки умов: що виконано, а скільки ще лишилося — словом, не лише кольором. */
export function PromotionNeeds({ data }: { data: MyPromotion }) {
    const rows = data.needs.map((n) => ({
        key: n.key as string,
        label: needLabel(n.key),
        done: n.have >= n.need,
        note: n.have >= n.need ? `${n.need}` : left(n),
        value: n.have / Math.max(1, n.need),
    }));
    if (data.exam)
        rows.push({
            key: 'exam',
            label: tr('Екзамен'),
            done: data.exam.passed,
            note: data.exam.passed
                ? tr('Складено: {result}', { result: data.exam.result ?? '' })
                : data.exam.again_at
                  ? examAgain(data.exam.again_at)
                  : tr('Ще не складено'),
            value: data.exam.passed ? 1 : 0,
        });
    if (!data.clean)
        rows.push({
            key: 'clean',
            label: tr('Без діючих покарань'),
            done: false,
            note: tr('Спершу має зняти або сплисти покарання'),
            value: 0,
        });

    return (
        <ul className="space-y-2.5">
            {rows.map((r) => (
                <li key={r.key}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="flex items-center gap-1.5">
                            {r.done && (
                                <Check
                                    className="size-4 text-emerald-400"
                                    aria-hidden
                                />
                            )}
                            {r.label}
                        </span>
                        <span className="text-right text-xs text-[var(--gc-text-2)] tabular-nums">
                            {r.note}
                        </span>
                    </div>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--gc-l2)]">
                        <span
                            className={cn(
                                'block h-full rounded-full',
                                r.done
                                    ? 'bg-emerald-400'
                                    : 'bg-[var(--gc-accent)]',
                            )}
                            style={{
                                width: `${Math.round(Math.min(1, r.value) * 100)}%`,
                            }}
                        />
                    </span>
                </li>
            ))}
        </ul>
    );
}

/** «Мій ранг» на огляді сім’ї: скільки лишилося до наступного. */
export function PromotionCard({
    data,
    href,
}: {
    data: MyPromotion;
    href: string;
}) {
    return (
        <div className="space-y-3 p-3 sm:p-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--gc-text)]">
                <ChevronsUp
                    className="size-4 text-[var(--gc-accent)]"
                    aria-hidden
                />
                {tr('Шлях до рангу «{rank}»', { rank: data.title })}
            </div>
            {data.ready ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr('Усі умови виконано. Рішення — за лідером.')}
                </p>
            ) : (
                <PromotionNeeds data={data} />
            )}
            {data.exam && !data.exam.passed && !data.exam.again_at && (
                <Link
                    href={href}
                    className="inline-flex items-center gap-1 text-sm font-medium text-[var(--gc-accent)]"
                >
                    {tr('Скласти екзамен')}
                    <ChevronRight className="size-4" aria-hidden />
                </Link>
            )}
        </div>
    );
}
