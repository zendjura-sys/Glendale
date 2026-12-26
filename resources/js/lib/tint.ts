import type { CSSProperties } from 'react';

/**
 * Колірна пляма фото (App\Services\Media\ImageTint): 8 символів — кольори чотирьох чвертей.
 * Робимо з них картинку 2×2, а браузер сам плавно розтягує її на все місце фото.
 */
const cache = new Map<string, CSSProperties | undefined>();

export function tintColors(tint: string): string[] | null {
    if (!/^[\w-]{8}$/.test(tint)) return null;
    const bytes = atob(tint.replaceAll('-', '+').replaceAll('_', '/'));
    const hex = Array.from(bytes, (c) =>
        c.charCodeAt(0).toString(16).padStart(2, '0'),
    ).join('');

    return [0, 3, 6, 9].map((at) => hex.slice(at, at + 3));
}

function bitmap(colors: string[]): string {
    const pixel = (color: string) =>
        [2, 1, 0].map((i) => parseInt(color[i], 16) * 17);
    // BMP: заголовок 54 байти, рядки знизу вгору, кожен доповнено до 4 байтів.
    const header =
        '424d460000000000000036000000280000000200000002000000010018000000000010';
    const bytes = [
        ...(header.padEnd(108, '0').match(/../g) ?? []).map((h) =>
            parseInt(h, 16),
        ),
        ...pixel(colors[2]),
        ...pixel(colors[3]),
        0,
        0,
        ...pixel(colors[0]),
        ...pixel(colors[1]),
        0,
        0,
    ];

    return btoa(String.fromCharCode(...bytes));
}

export function tintStyle(
    tint: string | null | undefined,
): CSSProperties | undefined {
    if (!tint) return undefined;
    if (!cache.has(tint)) {
        const colors = tintColors(tint);
        cache.set(
            tint,
            colors
                ? {
                      background: `url(data:image/bmp;base64,${bitmap(colors)}) 0 0 / 100% 100%`,
                  }
                : undefined,
        );
    }

    return cache.get(tint);
}
