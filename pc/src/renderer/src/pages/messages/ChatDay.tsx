import { useEffect, useRef } from 'react';

export type DayWindow<T> = { message_id: number | null; messages: T[]; has_more: boolean; has_newer: boolean };

/** Місцева дата «рік-місяць-день» — її чекають поле дати й сервер. */
export function dayValue(at: Date): string {
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

export function dayName(iso: string, now = new Date()): string {
    const at = new Date(iso);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (dayValue(at) === dayValue(now)) return 'Сьогодні';
    if (dayValue(at) === dayValue(yesterday)) return 'Вчора';
    return at.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

export const newDay = (iso: string, before?: string): boolean => !before || dayValue(new Date(iso)) !== dayValue(new Date(before));

/** Мітка дати в чаті. Натиснули — календар: чат відкриється на вибраному дні. */
export function DayMark({ iso, onOpen }: { iso: string; onOpen: (date: string) => void }) {
    const input = useRef<HTMLInputElement>(null);
    const wait = useRef(0);
    useEffect(() => () => window.clearTimeout(wait.current), []);
    return (
        <div className="relative flex justify-center py-1">
            <button
                type="button"
                title="Перейти до дати"
                aria-label={`${dayName(iso)}. Перейти до дати`}
                onClick={() => {
                    if (!input.current) return;
                    input.current.value = dayValue(new Date(iso));
                    input.current.max = dayValue(new Date());
                    input.current.showPicker();
                }}
                className="min-h-8 rounded-xl bg-white/[0.06] px-3 text-xs font-medium text-white/70 hover:text-white"
            >
                {dayName(iso)}
            </button>
            <input
                ref={input}
                type="date"
                tabIndex={-1}
                aria-hidden="true"
                className="pointer-events-none absolute top-full left-1/2 h-px w-px opacity-0"
                onChange={(e) => {
                    const date = e.target.value;
                    window.clearTimeout(wait.current);
                    if (date) wait.current = window.setTimeout(() => onOpen(date), 200);
                }}
            />
        </div>
    );
}
