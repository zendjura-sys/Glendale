import { describe, expect, it } from 'vite-plus/test';
import { pathPeriod } from '@/lib/player-path';
import { countdown } from '@/lib/server-schedule';

const now = Date.parse('2026-12-26T10:00:00Z');
const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();

describe('відлік до рестарту чи вайпу', () => {
    it('показує дні, години або секунди — залежно від того, скільки лишилося', () => {
        expect(countdown(at(3 * 86_400 + 5 * 3600), now)).toBe('3 дн 5 год');
        expect(countdown(at(26 * 3600 + 7 * 60), now)).toBe('26 год 07 хв');
        expect(countdown(at(9 * 60 + 41), now)).toBe('09:41');
        expect(countdown(at(0), now)).toBeNull();
    });
});

describe('період у «Шляху гравця»', () => {
    const p = (from: string | null, to: string | null) =>
        pathPeriod({ from, to });
    it('не повторює місяць і витримує пропуски', () => {
        const march = '2026-03-10T12:00:00Z';
        expect(p(march, null)).toMatch(/^з бер/);
        expect(p(march, '2026-03-20T12:00:00Z')).not.toContain('—');
        expect(p(march, '2026-05-20T12:00:00Z')).toContain('—');
        expect(p(null, null)).toBe('');
    });
});
