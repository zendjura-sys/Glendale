import { describe, expect, it, vi } from 'vite-plus/test';
import { timeAgo } from '@/lib/format';

describe('час із бази', () => {
    it('рядок без поясу читається як UTC сервера', () => {
        vi.useFakeTimers({ now: new Date('2026-12-25T06:55:00Z') });
        expect(timeAgo('2026-12-25 03:55:00')).toBe(
            timeAgo('2026-12-25T03:55:00Z'),
        );
        expect(timeAgo('2026-12-25 06:54:50')).toBe('щойно');
        vi.useRealTimers();
    });
});
