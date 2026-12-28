import { describe, expect, it } from 'vitest';
import { stepSlide } from '@/lib/slideshow';

describe('показ альбому', () => {
    it('по колу повертається на початок', () => {
        expect(stepSlide(2, 3, 1, true)).toBe(0);
        expect(stepSlide(0, 3, -1, true)).toBe(2);
    });

    it('без кола спиняється на краях', () => {
        expect(stepSlide(2, 3, 1, false)).toBeNull();
        expect(stepSlide(0, 3, -1, false)).toBeNull();
        expect(stepSlide(0, 3, 1, false)).toBe(1);
    });

    it('порожній альбом нікуди не веде', () => {
        expect(stepSlide(0, 0, 1, true)).toBeNull();
    });
});
