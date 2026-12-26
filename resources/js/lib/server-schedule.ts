import { tr } from '@/lib/i18n';

export type ScheduleItem = {
    id: number;
    kind: 'restart' | 'wipe';
    repeats: 'once' | 'daily' | 'weekly';
    note: string | null;
    next_at: string;
};

export type ServerScheduleData = {
    items: ScheduleItem[];
    alerts: boolean;
    can_manage: boolean;
    verified: boolean;
};

/** «2 дн 5 год», «3 год 07 хв», а в останню годину — «09:41». Після початку — null. */
export function countdown(to: string, now: number): string | null {
    const left = Math.floor((new Date(to).getTime() - now) / 1000);
    if (left <= 0) return null;
    const hours = Math.floor(left / 3600);
    const two = (n: number) => String(n).padStart(2, '0');
    const minutes = Math.floor(left / 60) % 60;
    if (hours >= 48)
        return tr('{d} дн {h} год', {
            d: Math.floor(hours / 24),
            h: hours % 24,
        });
    if (hours >= 1) return tr('{h} год {m} хв', { h: hours, m: two(minutes) });
    return `${two(minutes)}:${two(left % 60)}`;
}

export const kindLabel = (kind: ScheduleItem['kind']) =>
    kind === 'wipe' ? tr('Вайп') : tr('Рестарт');

export const repeatLabel = (repeats: ScheduleItem['repeats']) =>
    repeats === 'daily'
        ? tr('щодня')
        : repeats === 'weekly'
          ? tr('щотижня')
          : tr('один раз');
