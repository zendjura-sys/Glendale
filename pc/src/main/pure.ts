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

/** Типові порти клієнтів, якщо в адресі сервера порту немає. */
const DEFAULT_PORTS: Record<string, number> = { ragemp: 22005, fivem: 30120, altv: 7788 };

/**
 * Адреса RP-сервера для заміру пінгу: «host:port», «host» або «fivem://connect/host:port».
 * Лише публічні імена й IPv4 — без localhost і приватних мереж (програма не сканує локальну мережу).
 */
export function pingTarget(connect: unknown, multiplayer?: string): { host: string; port: number } | null {
    if (typeof connect !== 'string') return null;
    const raw = connect.trim().replace(/^[a-z]+:\/\/(connect\/)?/i, '').split(/[/?#\s]/)[0];
    const m = raw.match(/^([a-z0-9.-]+)(?::(\d{1,5}))?$/i);
    if (!m) return null;
    const host = m[1].toLowerCase();
    const port = m[2] ? Number(m[2]) : (DEFAULT_PORTS[multiplayer ?? ''] ?? 0);
    if (port < 1 || port > 65535 || !host.includes('.') || host === 'localhost') return null;
    const ip = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
    if (ip) {
        const [a, b] = [Number(ip[1]), Number(ip[2])];
        if (a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) return null;
    }
    return { host, port };
}

/** Підсумок серії замірів: медіана успішних і відсоток втрат. */
export function pingResult(samples: (number | null)[]): { ping_ms: number; loss_pct: number } | null {
    const ok = samples.filter((s): s is number => s !== null).sort((a, b) => a - b);
    if (ok.length === 0) return null;
    return { ping_ms: Math.max(1, Math.round(ok[Math.floor((ok.length - 1) / 2)])), loss_pct: Math.round((100 * (samples.length - ok.length)) / samples.length) };
}
