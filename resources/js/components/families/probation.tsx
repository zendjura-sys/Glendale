import { router } from '@inertiajs/react';
import { Hourglass } from 'lucide-react';
import { useState } from 'react';
import {
    btnDanger,
    btnGhost,
    btnPrimary,
    btnSuccess,
} from '@/components/families/ui';
import { inputClass } from '@/components/servers/server-form';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type ProbationState = {
    until: string;
    days_left: number;
    due: boolean;
};

const day = (iso: string) =>
    new Date(iso).toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'long',
        timeZone: 'Europe/Kyiv',
    });

/** Огляд сім’ї: власний випробувальний термін — скільки лишилося й хто допоможе. */
export function ProbationCard({
    data,
}: {
    data: ProbationState & { mentor: string | null };
}) {
    return (
        <div className="space-y-2 p-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--gc-text)]">
                <Hourglass className="size-4 text-amber-400" aria-hidden />
                {tr('Випробувальний термін')}
            </div>
            <p className="font-display text-2xl font-semibold text-[var(--gc-text)] tabular-nums">
                {data.due
                    ? tr('Лідер вирішує')
                    : tr('Залишилося днів: {n}', { n: data.days_left })}
            </p>
            <p className="text-xs text-[var(--gc-text-2)]">
                {tr('Триває до {date}.', { date: day(data.until) })}{' '}
                {data.mentor
                    ? tr('Ваш наставник — {name}', { name: data.mentor })
                    : tr('Наставника ще не призначили')}
            </p>
        </div>
    );
}

/** Бірка в складі: скільки днів лишилося або що час вирішувати. */
export function ProbationBadge({ data }: { data: ProbationState }) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs',
                data.due
                    ? 'bg-amber-400/20 font-semibold text-amber-400'
                    : 'bg-white/10 text-white/60',
            )}
            title={tr('Випробувальний термін')}
        >
            <Hourglass className="size-3" aria-hidden />
            {data.due
                ? tr('Потрібне рішення')
                : tr('Випробування: {n} дн.', { n: data.days_left })}
        </span>
    );
}

/** Рішення лідера в картці учасника: призначити, продовжити, зарахувати чи попрощатися. */
export function ProbationManage({
    url,
    probation,
    onDone,
}: {
    url: string;
    probation: ProbationState | null;
    onDone: () => void;
}) {
    const [days, setDays] = useState(7);
    const [reason, setReason] = useState('');
    const act = (action: 'start' | 'extend' | 'pass' | 'fail') =>
        router.post(
            `${url}/probation`,
            {
                action,
                days: action === 'start' || action === 'extend' ? days : null,
                reason: reason || null,
            },
            { preserveScroll: true, onSuccess: onDone },
        );

    return (
        <div
            className="gc-solid space-y-3 rounded-2xl p-3 shadow-none!"
            data-probation
        >
            <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Hourglass className="size-4 text-amber-400" aria-hidden />
                    {tr('Випробувальний термін')}
                </div>
                <p className="mt-0.5 text-xs text-white/50">
                    {probation
                        ? probation.due
                            ? tr(
                                  'Термін сплив {date}. Зарахуйте, продовжте або попрощайтеся.',
                                  { date: day(probation.until) },
                              )
                            : tr('Триває до {date}.', {
                                  date: day(probation.until),
                              })
                        : tr(
                              'Поки він триває, ранг сам не підвищується. Наприкінці ви отримаєте нагадування.',
                          )}
                </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-[110px_1fr]">
                <label className="block text-xs text-white/50">
                    {tr('Днів')}
                    <input
                        type="number"
                        min={1}
                        max={60}
                        value={days}
                        onChange={(e) => setDays(Number(e.target.value))}
                        className={cn(inputClass, 'mt-1 h-10')}
                    />
                </label>
                <label className="block text-xs text-white/50">
                    {tr('Коментар (побачить учасник)')}
                    <input
                        value={reason}
                        maxLength={300}
                        onChange={(e) => setReason(e.target.value)}
                        className={cn(inputClass, 'mt-1 h-10')}
                    />
                </label>
            </div>
            <div className="flex flex-wrap gap-2">
                {probation ? (
                    <>
                        <button
                            type="button"
                            onClick={() => act('pass')}
                            className={btnSuccess}
                        >
                            {tr('Зарахувати')}
                        </button>
                        <button
                            type="button"
                            disabled={days < 1}
                            onClick={() => act('extend')}
                            className={btnGhost}
                        >
                            {tr('Продовжити')}
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                confirm(
                                    tr(
                                        'Завершити випробувальний термін і виключити учасника?',
                                    ),
                                ) && act('fail')
                            }
                            className={btnDanger}
                        >
                            {tr('Не зарахувати')}
                        </button>
                    </>
                ) : (
                    <button
                        type="button"
                        disabled={days < 1}
                        onClick={() => act('start')}
                        className={btnPrimary}
                    >
                        {tr('Призначити термін')}
                    </button>
                )}
            </div>
        </div>
    );
}
