import { expect, test } from 'vite-plus/test';
import { updateNotice } from '@/lib/update-notice';

const at = 1_800_000_000;
const before = (seconds: number) => updateNotice(at, (at - seconds) * 1000);

test('оголошення видно від 15 хвилин до 1 хвилини перед оновленням', () => {
    expect(before(3600)).toEqual({ on: false, next: 2700 * 1000 });
    expect(before(901).on).toBe(false);
    expect(before(900)).toEqual({ on: true, next: 840 * 1000 });
    expect(before(61).on).toBe(true);
    expect(before(60)).toEqual({ on: false, next: null });
    expect(before(-5).on).toBe(false);
    expect(updateNotice(null, 0).on).toBe(false);
});
