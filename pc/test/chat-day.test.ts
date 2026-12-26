import { describe, expect, it } from 'vitest';
import { dayName, dayValue, newDay } from '@/pages/messages/ChatDay';

describe('дати в чаті', () => {
    const now = new Date(2026, 11, 26, 0, 30);
    it('назва дня — за місцевим часом', () => {
        expect(dayName(new Date(2026, 11, 26, 0, 1).toISOString(), now)).toBe('Сьогодні');
        expect(dayName(new Date(2026, 11, 25, 23, 59).toISOString(), now)).toBe('Вчора');
        expect(dayName(new Date(2026, 10, 16, 9).toISOString(), now)).toBe('16 листопада');
        expect(dayName(new Date(2025, 10, 16, 9).toISOString(), now)).toContain('2025');
    });
    it('мітка — перед першим повідомленням дня', () => {
        const at = (h: number, d = 1) => new Date(2026, 0, d, h).toISOString();
        expect(newDay(at(1))).toBe(true);
        expect(newDay(at(23), at(1))).toBe(false);
        expect(newDay(at(0, 2), at(23))).toBe(true);
        expect(dayValue(new Date(2026, 0, 5))).toBe('2026-01-05');
    });
});
