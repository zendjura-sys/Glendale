import { expect, it } from 'vitest';
import { noticeOn } from '../src/renderer/src/components/UpdateNotice';

it('оголошення про оновлення видно від 15 хвилин до 1 хвилини перед ним', () => {
    const at = 1_800_000_000;
    const before = (seconds: number): boolean => noticeOn(at, (at - seconds) * 1000);
    expect([901, 900, 61, 60, -5].map(before)).toEqual([false, true, true, false, false]);
    expect(noticeOn(null)).toBe(false);
});
