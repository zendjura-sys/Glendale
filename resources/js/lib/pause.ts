import { clockTime } from '@/lib/format';
import { tr } from '@/lib/i18n';

export type PauseFor = '30m' | '1h' | 'morning' | 'on' | 'off';

/** Строки тиші: ті самі для паузи сповіщень і для папки чатів. */
export const PAUSES: { key: PauseFor; label: () => string }[] = [
    { key: '30m', label: () => tr('30 хв') },
    { key: '1h', label: () => tr('1 година') },
    { key: 'morning', label: () => tr('До ранку') },
    { key: 'on', label: () => tr('Доки не ввімкну') },
];

/** Чи ще триває тиша. Сторінка може бути відкрита довше, ніж сама пауза, тож звіряємо з годинником. */
export function pauseActive(
    until: string | null | undefined,
    now = Date.now(),
): until is string {
    return !!until && (until === 'on' || Date.parse(until) > now);
}

/** «до 08:00» або порожньо, коли пауза без строку. */
export function pauseLabel(until: string): string {
    return until === 'on' ? '' : tr('до {time}', { time: clockTime(until) });
}
