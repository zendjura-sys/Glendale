/**
 * Чиста логіка головного процесу без Electron — щоб її можна було перевірити тестами (npm test).
 */

/** 1.2611.10 > 1.2611.9: порівняння версій по числах (бракує частини — вважаємо її нулем). */
export function newer(a: string, b: string): boolean {
    const x = a.split('.').map(Number);
    const y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
    return false;
}

/** Пікселі червоної крапки непрочитаного (BGRA, #ED4545) зі згладженим краєм: size×size×4 байти. */
export function dotPixels(size = 16): Buffer {
    const px = Buffer.alloc(size * size * 4);
    const c = (size - 1) / 2;
    const r = size / 2 - 1;
    for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
            const d = Math.hypot(x - c, y - c);
            const a = d <= r ? 255 : d <= r + 1 ? Math.round(255 * (r + 1 - d)) : 0;
            px.set([0x45, 0x45, 0xed, a], (y * size + x) * 4);
        }
    return px;
}

/** Запит з вікна до API йде лише на /api/… сайту — без «..» (не вийти за межі API з токеном). */
export const isApiPath = (path: unknown): path is string => typeof path === 'string' && path.startsWith('/api/') && !path.split(/[?#]/)[0].split('/').includes('..');

/** Сторінка програми: відносний шлях «/…», не «//host» (адреса іншого сайту). */
export const isAppPath = (path: unknown): path is string => typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');

/** --open=/families/<slug> з аргументів запуску (ярлики, сповіщення). */
export const deepLink = (argv: string[]): string | null => {
    const path = argv.find((a) => a.startsWith('--open='))?.slice(7);
    return isAppPath(path) ? path : null;
};
