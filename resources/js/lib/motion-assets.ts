/**
 * Реєстр і передзавантаження файлів анімацій (.riv, .lottie) — docs/MOTION_ZERO_LOADING_SPEC.md, §4.
 * Жоден файл не читається в момент відкриття екрана: часті анімації прогріваються після першого
 * кадру (requestIdleCallback) і лежать у пам'яті як ArrayBuffer. Кольори — з CSS-токенів теми.
 */

export type MotionAsset = {
    /** Шлях від кореня сайту, напр. /motion/rive/ready-toggle.riv */
    src: string;
    kind: 'rive' | 'lottie';
    /** Прогріти одразу після старту (часті екрани) чи лише на вимогу. */
    warm?: boolean;
};

/** Реєстр ассетів руху. Нові файли кладемо в public/motion/{rive,lottie}/ і додаємо сюди. */
export const MOTION_ASSETS: Record<string, MotionAsset> = {};

const cache = new Map<string, Promise<ArrayBuffer>>();

/** Буфер ассета: з пам'яті або одне завантаження на всіх (дедуплікація). */
export function loadMotionAsset(key: string): Promise<ArrayBuffer> | null {
    const asset = MOTION_ASSETS[key];
    if (!asset) return null;
    let pending = cache.get(asset.src);
    if (!pending) {
        pending = fetch(asset.src, { credentials: 'same-origin' }).then((r) => {
            if (!r.ok) throw new Error(`motion asset ${r.status}`);
            return r.arrayBuffer();
        });
        // Збій не залишаємо в кеші — наступна спроба завантажить знову.
        pending.catch(() => cache.delete(asset.src));
        cache.set(asset.src, pending);
    }
    return pending;
}

/** Прогрів після першого кадру: лише ассети з warm і не в режимі економії трафіку. */
export function warmMotionAssets(saveData = false): void {
    if (saveData || typeof window === 'undefined') return;
    const run = () => {
        for (const [key, asset] of Object.entries(MOTION_ASSETS)) {
            if (asset.warm) void loadMotionAsset(key)?.catch(() => undefined);
        }
    };
    const idle = (
        window as Window & {
            requestIdleCallback?: (cb: () => void) => number;
        }
    ).requestIdleCallback;
    if (idle) idle(run);
    else window.setTimeout(run, 300);
}
