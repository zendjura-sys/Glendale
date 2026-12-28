import { describe, expect, it } from 'vitest';
import { fxParams, gateStep, rmsDb } from '../src/renderer/src/studio/pure';

describe('фільтри звуку', () => {
    it('без фільтрів — нейтральні вузли', () => {
        const p = fxParams(undefined);
        expect(p).toEqual({ delay: 0, eq: [0, 0, 0], comp: { threshold: 0, ratio: 1 }, limiter: { threshold: 0, ratio: 1 }, gate: { on: false, threshold: -45 } });
    });
    it('обмежує значення', () => {
        const p = fxParams({ delay: 5000, eq: { low: 40, mid: -40, high: 3 }, comp: { on: true, threshold: -100, ratio: 99 }, limiter: true });
        expect(p.delay).toBe(1);
        expect(p.eq).toEqual([12, -12, 3]);
        expect(p.comp).toEqual({ threshold: -60, ratio: 20 });
        expect(p.limiter).toEqual({ threshold: -1, ratio: 20 });
    });
    it('гучність у дБ', () => {
        expect(rmsDb(new Float32Array([0, 0]))).toBe(-100);
        expect(rmsDb(new Float32Array([1, -1]))).toBeCloseTo(0);
        expect(rmsDb(new Float32Array([0.1, -0.1]))).toBeCloseTo(-20);
    });
    it('noise gate тримає відкритим після голосу й закривається в тиші', () => {
        let s = { open: false, loudAt: 0 };
        s = gateStep(s, -20, -45, 1000);
        expect(s.open).toBe(true);
        s = gateStep(s, -70, -45, 1100);
        expect(s.open).toBe(true);
        s = gateStep(s, -70, -45, 1300);
        expect(s.open).toBe(false);
    });
});
