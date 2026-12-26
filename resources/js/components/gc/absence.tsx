import { router } from '@inertiajs/react';
import { Palmtree } from 'lucide-react';
import { useState } from 'react';
import { btnGhost, btnPrimary } from '@/components/families/ui';
import { inputClass } from '@/components/servers/server-form';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type AbsenceState = {
    from: string;
    to: string;
    reason: string | null;
    now: boolean;
};

export type AbsencePanelData = {
    mine: AbsenceState | null;
    max_days: number;
    can_limit: boolean;
};

const day = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
    });

/** Київський день «сьогодні + n» у вигляді для поля дати. */
const kyivDay = (plus = 0) =>
    new Date(Date.now() + plus * 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Europe/Kyiv',
    });

/** Бірка в складі: людина у відпустці або скоро йде. */
export function AbsenceBadge({ data }: { data: AbsenceState }) {
    return (
        <span
            className="inline-flex items-center gap-1 rounded-chip bg-white/10 px-2 py-0.5 text-xs text-white/70"
            title={data.reason ?? undefined}
        >
            <Palmtree className="size-3" aria-hidden />
            {data.now
                ? tr('Відпустка до {date}', { date: day(data.to) })
                : tr('Відпустка з {date}', { date: day(data.from) })}
            {data.reason ? ` · ${data.reason}` : ''}
        </span>
    );
}

/** «Мене не буде з … до …» над складом сім’ї чи клану. */
export function AbsencePanel({
    kind,
    id,
    data,
}: {
    kind: 'family' | 'clan';
    id: number;
    data: AbsencePanelData;
}) {
    const url = `/absence/${kind}/${id}`;
    const [open, setOpen] = useState(false);
    const [from, setFrom] = useState(() => kyivDay());
    const [to, setTo] = useState(() => kyivDay(6));
    const [reason, setReason] = useState('');
    const [days, setDays] = useState(data.max_days);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const mine = data.mine;
    const options = {
        preserveScroll: true,
        onStart: () => setBusy(true),
        onFinish: () => setBusy(false),
        onError: setErrors,
        onSuccess: () => {
            setErrors({});
            setOpen(false);
        },
    };

    return (
        <section
            className="gc-solid space-y-3 rounded-2xl p-3 shadow-none!"
            data-absence
        >
            <div className="flex flex-wrap items-center gap-3">
                <Palmtree
                    className="size-5 shrink-0 text-[var(--gc-text-2)]"
                    aria-hidden
                />
                <div className="min-w-0 flex-1 basis-52">
                    <div className="text-sm font-semibold text-[var(--gc-text)]">
                        {mine
                            ? mine.now
                                ? tr('Ви у відпустці до {date}', {
                                      date: day(mine.to),
                                  })
                                : tr('Відпустка {from} — {to}', {
                                      from: day(mine.from),
                                      to: day(mine.to),
                                  })
                            : tr('Їдете ненадовго?')}
                    </div>
                    <p className="text-xs text-[var(--gc-text-2)]">
                        {data.max_days === 0
                            ? tr('Відпустки вимкнено. Дозвольте їх нижче.')
                            : mine
                              ? tr(
                                    'Нагадування й норми чекають. Зароблене не змінюється.',
                                )
                              : tr(
                                    'Попередьте — і вас не вважатимуть неактивними.',
                                )}
                    </p>
                </div>
                {mine ? (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => router.delete(url, options)}
                        className={btnGhost}
                    >
                        {mine.now ? tr('Я вже тут') : tr('Скасувати')}
                    </button>
                ) : (
                    data.max_days > 0 && (
                        <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => setOpen(!open)}
                            className={btnGhost}
                        >
                            {open ? tr('Згорнути') : tr('Мене не буде')}
                        </button>
                    )
                )}
            </div>

            {open && !mine && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.post(url, { from, to, reason }, options);
                    }}
                    className="grid items-start gap-3 sm:grid-cols-[160px_160px_1fr_auto]"
                >
                    <label className="block text-xs text-[var(--gc-text-2)]">
                        {tr('Перший день')}
                        <input
                            type="date"
                            required
                            min={kyivDay()}
                            max={kyivDay(60)}
                            value={from}
                            onChange={(e) => setFrom(e.target.value)}
                            className={cn(inputClass, 'mt-1 h-10')}
                        />
                        {errors.from && (
                            <span
                                role="alert"
                                className="mt-1 block text-red-400"
                            >
                                {errors.from}
                            </span>
                        )}
                    </label>
                    <label className="block text-xs text-[var(--gc-text-2)]">
                        {tr('Останній день')}
                        <input
                            type="date"
                            required
                            min={from}
                            value={to}
                            onChange={(e) => setTo(e.target.value)}
                            className={cn(inputClass, 'mt-1 h-10')}
                        />
                        {errors.to && (
                            <span
                                role="alert"
                                className="mt-1 block text-red-400"
                            >
                                {errors.to}
                            </span>
                        )}
                    </label>
                    <label className="block text-xs text-[var(--gc-text-2)]">
                        {tr('Причина (за бажанням)')}
                        <input
                            value={reason}
                            maxLength={200}
                            onChange={(e) => setReason(e.target.value)}
                            className={cn(inputClass, 'mt-1 h-10')}
                        />
                        <span className="mt-1 block">
                            {tr('Її бачать лише керівники. Можна до {n} дн.', {
                                n: data.max_days,
                            })}
                        </span>
                    </label>
                    <button
                        type="submit"
                        disabled={busy}
                        className={cn(btnPrimary, 'sm:mt-5')}
                    >
                        {tr('Записати')}
                    </button>
                </form>
            )}

            {data.can_limit && (
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.put(`${url}/limit`, { days }, options);
                    }}
                    className="flex flex-wrap items-center gap-2 text-xs text-[var(--gc-text-2)]"
                >
                    <label
                        htmlFor={`absence-limit-${id}`}
                        className="min-w-0 flex-1 basis-52"
                    >
                        {tr('Скільки днів дозволено (0 — вимкнути)')}
                    </label>
                    <input
                        id={`absence-limit-${id}`}
                        type="number"
                        min={0}
                        max={90}
                        value={days}
                        onChange={(e) => setDays(Number(e.target.value))}
                        className={cn(inputClass, 'h-9 w-20 text-center')}
                    />
                    {days !== data.max_days && (
                        <button
                            type="submit"
                            disabled={busy}
                            className={cn(btnPrimary, 'h-9')}
                        >
                            {tr('Зберегти')}
                        </button>
                    )}
                    {errors.days && (
                        <span role="alert" className="text-red-400">
                            {errors.days}
                        </span>
                    )}
                </form>
            )}
        </section>
    );
}
