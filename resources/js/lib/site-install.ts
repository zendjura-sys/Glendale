import { useSyncExternalStore } from 'react';
import type { Device } from '@/lib/app-platforms';

/**
 * «Сайт як застосунок»: коли пропонувати і чим. Подію браузера ловимо одразу під час завантаження
 * сторінки (`watchInstall` у app.tsx) — вона приходить раніше, ніж з’явиться картка.
 */

type PromptEvent = Event & {
    prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const VISITS = 'gc.install.visits';
const CLOSED = 'gc.install.closed';
const HERE = 'gc.install.here';
export const VISITS_NEEDED = 3;
export const QUIET_DAYS = 90;

export type Offer = 'app' | 'prompt' | 'iphone' | null;

/** Що пропонуємо: на Android спершу наш застосунок, далі — системна кнопка, на iPhone — кроки. */
export function offerFor(now: {
    device: Device;
    appReady: boolean;
    canPrompt: boolean;
    installed: boolean;
    /** Вбудований браузер іншого застосунку: кнопки «Поділитися» з потрібним пунктом там немає. */
    embedded: boolean;
}): Offer {
    if (now.installed || now.embedded) return null;
    if (now.device === 'android' && now.appReady) return 'app';
    if (now.device === 'ios') return 'iphone';

    return now.canPrompt ? 'prompt' : null;
}

/** Третій візит і не закривали останні 90 днів. */
export function isTime(
    visits: number,
    closedAt: number | null,
    now: number,
): boolean {
    return (
        visits >= VISITS_NEEDED &&
        (closedAt === null || now - closedAt > QUIET_DAYS * 86_400_000)
    );
}

function read(key: string): number | null {
    try {
        return Number(localStorage.getItem(key)) || null;
    } catch {
        return null;
    }
}

function write(key: string, value: number): void {
    try {
        localStorage.setItem(key, String(value));
    } catch {
        // Приватний режим: пропозицію просто не показуємо.
    }
}

/** Візит — одна вкладка від відкриття до закриття, а не кожна сторінка. */
export function countVisit(): void {
    try {
        if (sessionStorage.getItem(HERE)) return;
        sessionStorage.setItem(HERE, '1');
    } catch {
        return;
    }
    write(VISITS, Math.min((read(VISITS) ?? 0) + 1, 99));
}

export const timeToOffer = (): boolean =>
    isTime(read(VISITS) ?? 0, read(CLOSED), Date.now());

export const closeOffer = (): void => write(CLOSED, Date.now());

export function runsInstalled(): boolean {
    return (
        window.matchMedia(
            '(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui), (display-mode: window-controls-overlay)',
        ).matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
}

export const isEmbedded = (ua: string): boolean =>
    /FBAN|FBAV|Instagram|Telegram|TikTok|musical_ly|Line\/|Viber|Twitter|GSA\/|; wv\)/i.test(
        ua,
    );

let waiting: PromptEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((tell) => tell());

export function watchInstall(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        waiting = event as PromptEvent;
        changed();
    });
    window.addEventListener('appinstalled', () => {
        waiting = null;
        closeOffer();
        changed();
    });
}

/** Чи браузер готовий показати своє вікно встановлення. */
export function useCanPrompt(): boolean {
    return useSyncExternalStore(
        (tell) => {
            listeners.add(tell);

            return () => listeners.delete(tell);
        },
        () => waiting !== null,
        () => false,
    );
}

/** Системне вікно встановлення. Подія одноразова: вдруге браузер надішле нову. */
export async function askInstall(): Promise<boolean> {
    const event = waiting;
    waiting = null;
    const outcome = await event?.prompt().catch(() => null);
    changed();

    return outcome?.outcome === 'accepted';
}
