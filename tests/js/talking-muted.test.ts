import { describe, expect, it } from 'vite-plus/test';
import { HINT_EVERY, isVoice, speechWatch } from '@/lib/talking-muted';

const RATE = 48_000;
const make = (f: (t: number, i: number) => number) =>
    Float32Array.from({ length: 2048 }, (_, i) => f(i / RATE, i));
/** Голосна: основний тон і кілька гармонік. */
const vowel = (hz: number, loud = 0.1) =>
    make((t) =>
        [1, 2, 3, 4].reduce(
            (s, k) => s + (loud / k) * Math.sin(2 * Math.PI * hz * k * t),
            0,
        ),
    );

describe('«Вас не чути»', () => {
    it('голос упізнає, а тишу, шум і клацання — ні', () => {
        let seed = 1;
        const noise = () =>
            ((seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647) * 2 - 1;
        expect(isVoice(vowel(110), RATE)).toBe(true);
        expect(isVoice(vowel(230), RATE)).toBe(true);
        expect(isVoice(vowel(120, 0.002), RATE)).toBe(false);
        expect(
            isVoice(
                make(() => noise() * 0.2),
                RATE,
            ),
        ).toBe(false);
        expect(
            isVoice(
                make((_, i) =>
                    i > 900 ? noise() * Math.exp((900 - i) / 150) : 0,
                ),
                RATE,
            ),
        ).toBe(false);
    });

    it('підказує після секунди мови й не частіше разу на хвилину', () => {
        const push = speechWatch();
        const talk = (from: number, frames: number) =>
            Array.from({ length: frames }, (_, i) =>
                push(i % 4 !== 3, from + i * 100),
            ).indexOf(true);
        const first = talk(0, 30);
        expect(first).toBeGreaterThanOrEqual(10);
        expect(talk(5_000, 100)).toBe(-1);
        expect(talk(HINT_EVERY + 5_000, 30)).toBeGreaterThanOrEqual(0);
    });

    it('поодинокі клацання не рахуються', () => {
        const push = speechWatch();
        expect(
            Array.from({ length: 200 }, (_, i) =>
                push(i % 3 === 0, i * 100),
            ).includes(true),
        ).toBe(false);
    });
});
