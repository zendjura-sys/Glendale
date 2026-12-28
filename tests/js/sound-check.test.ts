import { describe, expect, it } from 'vite-plus/test';
import {
    barOf,
    peakOf,
    problemOf,
    silenceWatch,
    SILENT_MS,
} from '@/lib/sound-check';

describe('«Вас не чутно»', () => {
    it('каже один раз, коли звуку не було 10 секунд', () => {
        const push = silenceWatch();
        expect(push(0, 0)).toBe(false);
        expect(push(0, SILENT_MS - 1)).toBe(false);
        expect(push(0, SILENT_MS)).toBe(true);
        expect(push(0, SILENT_MS * 3)).toBe(false);
    });

    it('мовчить, якщо хоч раз щось почули: людина просто слухає', () => {
        const push = silenceWatch();
        push(0, 0);
        push(0.02, 3_000);
        expect(push(0, 60_000)).toBe(false);
    });
});

describe('перевірка звуку', () => {
    it('смужка: тиша — 0, голос посередині, крик — уся', () => {
        expect(barOf(0)).toBe(0);
        expect(barOf(0.05)).toBeGreaterThan(0.4);
        expect(barOf(0.05)).toBeLessThan(0.8);
        expect(barOf(1)).toBe(1);
        expect(peakOf([0.1, -0.7, 0.3])).toBeCloseTo(0.7);
    });

    it('розрізняє заборону, відсутній і зайнятий мікрофон', () => {
        expect(problemOf({ name: 'NotAllowedError' })).toBe('denied');
        expect(problemOf({ name: 'NotFoundError' })).toBe('missing');
        expect(problemOf({ name: 'NotReadableError' })).toBe('busy');
    });
});
