import { describe, expect, it } from 'vitest';
import { autoVertical, chromaKey, cropRect, cssFilter, hasFilters, hexRgb } from '../src/renderer/src/studio/pure';

describe('фільтри відео', () => {
    it('без змін — без фільтра', () => {
        expect(cssFilter(undefined)).toBe('none');
        expect(cssFilter({ brightness: 100, contrast: 100 })).toBe('none');
        expect(hasFilters({})).toBe(false);
    });
    it('збирає рядок ctx.filter і обмежує значення', () => {
        expect(cssFilter({ brightness: 120, saturate: 0, blur: 999 })).toBe('brightness(120%) saturate(0%) blur(50px)');
        expect(cssFilter({ hue: 45 })).toBe('hue-rotate(45deg)');
    });
    it('обрізка країв', () => {
        expect(cropRect(1000, 500, { l: 0.1, t: 0.2, r: 0.1, b: 0 })).toEqual({ sx: 100, sy: 100, sw: 800, sh: 400 });
        // Більше 45 % з краю не можна — кадр не зникає.
        expect(cropRect(100, 100, { l: 1, t: 0, r: 1, b: 0 }).sw).toBeGreaterThan(0);
    });
    it('колір з hex', () => {
        expect(hexRgb('#00ff00')).toEqual([0, 255, 0]);
        expect(hexRgb('bad')).toEqual([0, 255, 0]);
    });
    it('хромакей прибирає зелене тло й лишає людину', () => {
        const px = new Uint8ClampedArray([0, 255, 0, 255, 20, 200, 30, 255, 220, 170, 140, 255]);
        chromaKey(px, [0, 255, 0], 0.4, 0.08);
        expect(px[3]).toBe(0); // чистий зелений
        expect(px[7]).toBe(0); // темніший зелений (тінь) — теж тло
        expect(px[11]).toBe(255); // шкіра лишається
        expect(hasFilters({ chroma: { on: true, color: '#00ff00', similarity: 0.4, smoothness: 0.08 } })).toBe(true);
    });
});

describe('вертикальний вихід 9:16', () => {
    const out = { width: 1920, height: 1080 };
    const vert = { width: 1080, height: 1920 };
    it('повнокадрове джерело — на всю висоту з кропом по центру', () => {
        const r = autoVertical({ x: 0, y: 0, w: 1920, h: 1080 }, out, vert);
        expect(r.h).toBe(1920);
        expect(r.y).toBe(0);
        expect(Math.abs(r.x + r.w / 2 - 540)).toBeLessThanOrEqual(1);
    });
    it('центр кадру лишається в центрі', () => {
        const r = autoVertical({ x: 860, y: 440, w: 200, h: 200 }, out, vert);
        expect(Math.abs(r.x + r.w / 2 - 540)).toBeLessThanOrEqual(1);
        expect(Math.abs(r.y + r.h / 2 - 960)).toBeLessThanOrEqual(1);
    });
});
