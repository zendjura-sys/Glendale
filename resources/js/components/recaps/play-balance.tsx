import { HeartPulse } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type Balance = {
    from: string;
    to: string;
    minutes: number;
    previous: number;
    days: { day: string; minutes: number }[];
    games: { label: string; minutes: number }[];
    goal_hours: number | null;
    remind: boolean;
    enabled: boolean;
    percent: number | null;
};

const GOALS = [5, 10, 15, 20, 25, 30, 40];

const hours = (m: number) =>
    m >= 60
        ? tr('{h} год {m} хв', { h: Math.floor(m / 60), m: m % 60 })
        : tr('{m} хв', { m });

/** Баланс гри й життя: години тижня, ціль, дні та ігри. Без осуду — лише цифри й м’яке нагадування. */
export function PlayBalanceCard({ initial }: { initial: Balance }) {
    const [b, setB] = useState(initial);
    const save = async (
        patch: Partial<Pick<Balance, 'goal_hours' | 'remind' | 'enabled'>>,
    ) => {
        try {
            const next = await api<Balance>('PUT', '/play-balance', {
                goal_hours: b.goal_hours,
                remind: b.remind,
                enabled: b.enabled,
                ...patch,
            });
            setB(next);
            toast.success(tr('Збережено'));
        } catch {
            toast.error(tr('Не вдалося зберегти'));
        }
    };
    const max = Math.max(60, ...b.days.map((d) => d.minutes));
    const over = b.percent !== null && b.percent >= 100;
    const diff = b.minutes - b.previous;

    return (
        <section className="gc-solid rounded-2xl p-5">
            <h2 className="mb-1 flex items-center gap-2 font-semibold text-white">
                <HeartPulse className="size-4 text-emerald-300" />
                {tr('Баланс гри й життя')}
            </h2>
            {!b.enabled ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-white/55">
                        {tr('Облік часу в грі вимкнено.')}
                    </p>
                    <button
                        type="button"
                        className="gc-ghost-btn"
                        onClick={() => save({ enabled: true })}
                    >
                        {tr('Увімкнути')}
                    </button>
                </div>
            ) : (
                <>
                    <p className="text-sm text-white/55">
                        {tr(
                            'Цей тиждень (пн–нд) за статусом «Граю в…» з ПК, Steam, Discord і телефона.',
                        )}
                    </p>
                    <div className="mt-3 flex items-baseline gap-2">
                        <span className="font-display text-3xl font-bold text-white tabular-nums">
                            {hours(b.minutes)}
                        </span>
                        {b.goal_hours !== null && (
                            <span className="text-sm text-white/55">
                                {tr('з {goal} год', { goal: b.goal_hours })}
                            </span>
                        )}
                    </div>
                    {b.percent !== null && (
                        <div
                            className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.08]"
                            role="progressbar"
                            aria-valuenow={Math.min(100, b.percent)}
                            aria-valuemin={0}
                            aria-valuemax={100}
                        >
                            <div
                                className={cn(
                                    'h-full rounded-full transition-[width]',
                                    over ? 'bg-amber-400' : 'bg-emerald-400',
                                )}
                                style={{
                                    width: `${Math.min(100, b.percent)}%`,
                                }}
                            />
                        </div>
                    )}
                    {b.previous > 0 && (
                        <p className="mt-1.5 text-xs text-white/50">
                            {diff <= 0
                                ? tr('На {t} менше, ніж минулого тижня', {
                                      t: hours(-diff),
                                  })
                                : tr('На {t} більше, ніж минулого тижня', {
                                      t: hours(diff),
                                  })}
                        </p>
                    )}
                    <div
                        className="mt-4 flex h-20 items-end gap-1.5"
                        aria-hidden
                    >
                        {b.days.map((d) => (
                            <div
                                key={d.day}
                                className="flex flex-1 flex-col items-center gap-1"
                            >
                                <div
                                    className="w-full rounded-md bg-primary/70"
                                    style={{
                                        height: `${Math.max(3, (d.minutes / max) * 64)}px`,
                                    }}
                                    title={hours(d.minutes)}
                                />
                                <span className="text-[10px] text-white/45">
                                    {new Date(d.day).toLocaleDateString(
                                        LOCALE,
                                        { weekday: 'short' },
                                    )}
                                </span>
                            </div>
                        ))}
                    </div>
                    {b.games.length > 0 && (
                        <ul className="mt-3 space-y-1.5">
                            {b.games.map((g) => (
                                <li
                                    key={g.label}
                                    className="flex items-center gap-3 text-sm"
                                >
                                    <span className="flex-1 truncate text-white">
                                        {g.label}
                                    </span>
                                    <span className="text-white/55 tabular-nums">
                                        {hours(g.minutes)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/[0.06] pt-3 text-sm">
                        <label className="flex items-center gap-2 text-white/70">
                            {tr('Ціль на тиждень')}
                            <select
                                className="rounded-lg border border-white/10 bg-white/[0.06] px-2 py-1 text-white"
                                value={b.goal_hours ?? ''}
                                onChange={(e) =>
                                    save({
                                        goal_hours:
                                            e.target.value === ''
                                                ? null
                                                : Number(e.target.value),
                                    })
                                }
                            >
                                <option value="">{tr('Без цілі')}</option>
                                {GOALS.map((g) => (
                                    <option key={g} value={g}>
                                        {tr('не більше {h} год', { h: g })}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="flex items-center gap-2 text-white/70">
                            <input
                                type="checkbox"
                                checked={b.remind}
                                disabled={b.goal_hours === null}
                                onChange={(e) =>
                                    save({ remind: e.target.checked })
                                }
                            />
                            {tr('М’яке нагадування')}
                        </label>
                        <button
                            type="button"
                            className="ml-auto text-xs text-white/45 hover:text-white/70"
                            onClick={() => save({ enabled: false })}
                        >
                            {tr('Не рахувати час')}
                        </button>
                    </div>
                </>
            )}
        </section>
    );
}
