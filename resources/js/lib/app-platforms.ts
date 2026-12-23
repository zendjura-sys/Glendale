import { usePage } from '@inertiajs/react';
import { useSyncExternalStore } from 'react';
import { tr } from '@/lib/i18n';

/** Для яких систем застосунок справді викладено: файл чи посилання з адмінки. Рахує сервер. */
export function useAppPlatforms(): string[] {
    return usePage().props.site.app_platforms ?? [];
}

/** Підпис кнопки: «Застосунок для Android, Windows». Поки нічого не викладено — просто назва. */
export function useAppLabel(): string {
    const platforms = useAppPlatforms();

    return platforms.length > 0
        ? tr('Застосунок для {platforms}', {
              platforms: platforms.join(', '),
          })
        : tr('Застосунок GameCon');
}

export type Device =
    | 'android'
    | 'ios'
    | 'windows'
    | 'macos'
    | 'linux'
    | 'other';

/** Система, у якій відкрито сайт. iPad називає себе Mac, але в Mac немає сенсорного екрана. */
export function currentDevice(): Device {
    if (typeof navigator === 'undefined') return 'other';
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    if (/Windows/i.test(ua)) return 'windows';
    if (/Macintosh|Mac OS X/i.test(ua))
        return navigator.maxTouchPoints > 1 ? 'ios' : 'macos';
    if (/CrOS/i.test(ua)) return 'other';
    if (/Linux|X11/i.test(ua)) return 'linux';

    return 'other';
}

/** Назви систем, як їх віддає сервер у `app_platforms`. */
const PLATFORM_NAME: Record<Device, string | null> = {
    android: 'Android',
    ios: 'iPhone',
    windows: 'Windows',
    macos: 'macOS',
    linux: 'Linux',
    other: null,
};

const still = () => () => {};

/** Система людини, якщо для неї є наш застосунок; інакше null, і кнопку завантаження не показуємо. */
export function useAppDevice(): Exclude<Device, 'other'> | null {
    const device = useSyncExternalStore<Device>(
        still,
        currentDevice,
        () => 'other',
    );
    const name = PLATFORM_NAME[device];
    const available = useAppPlatforms();

    return device !== 'other' && name !== null && available.includes(name)
        ? device
        : null;
}
