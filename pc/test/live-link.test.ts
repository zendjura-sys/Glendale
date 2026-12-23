import { DisconnectReason } from 'livekit-client';
import { describe, expect, it } from 'vitest';
import { comeBack, isFinal, RETURN_DELAYS, spareLayers } from '../src/renderer/src/lib/live-link';

const now = () => Promise.resolve();

describe('повернення в ефір', () => {
    it('пробує, доки мережа не з’явиться', async () => {
        let n = 0;
        const res = await comeBack(async () => { if (++n < 4) throw new Error('offline'); return 'done'; }, () => true, RETURN_DELAYS, now);
        expect([res, n]).toEqual(['done', 4]);
    });
    it('ефір завершено, людина передумала чи спроби скінчились', async () => {
        expect(await comeBack(async () => 'ended', () => true, RETURN_DELAYS, now)).toBe('ended');
        expect(await comeBack(async () => 'done', () => false, RETURN_DELAYS, now)).toBe('dropped');
        expect(await comeBack(() => Promise.reject(new Error('x')), () => true, [1, 2], now)).toBe('failed');
    });
    it('навмисне завершення не вважаємо обривом', () => {
        expect(isFinal(DisconnectReason.ROOM_DELETED)).toBe(true);
        expect(isFinal(DisconnectReason.STATE_MISMATCH)).toBe(false);
        expect(isFinal(undefined)).toBe(false);
    });
    it('запасні шари лише менші за сам ефір', () => {
        expect(spareLayers(1080, 6000).map((l) => l.height)).toEqual([360, 720]);
        expect(spareLayers(720, 3000).map((l) => l.height)).toEqual([360]);
        expect(spareLayers(1080, 1500).map((l) => l.height)).toEqual([360]);
    });
});
