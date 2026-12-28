import { describe, expect, it } from 'vitest';
import { freshRally, type OverlayRally, rallyLine } from '../src/main/pure';
import { rallyMinutes } from '../../resources/js/lib/rally';

const rally: OverlayRally = { id: 5, place: 'Порт', note: 'Троє на авто', author: 'Vito', family: { slug: 'crl', name: 'Corleone' }, expires_at: '2026-12-26T12:15:00Z' };
const now = Date.parse('2026-12-26T12:00:30Z');

describe('терміновий збір', () => {
    it('рядок поверх гри: хто, куди й чим відповісти; відповісти в чат на нього не можна', () => {
        const line = rallyLine(rally, 'Ctrl+Shift+Y');
        expect(line).toMatchObject({ id: -5, conversation_id: 0, author: 'Vito кличе на збір', title: 'Corleone' });
        expect(line.text).toBe('Порт — Троє на авто. Ctrl+Shift+Y: їду чи не можу');
        expect(rallyLine({ ...rally, note: null }, null).text).toBe('Порт');
    });

    it('сповіщення показуємо раз і лише свіже', () => {
        const note = { id: 'a', kind: 'family_rally', text: 'Збір', read: false, created_at: '2026-12-26T11:55:00Z' };
        expect(freshRally([{ id: 'x', kind: 'post_like' }, note], new Set(), now)?.id).toBe('a');
        expect(freshRally([note], new Set(['a']), now)).toBeNull();
        expect(freshRally([{ ...note, read: true }], new Set(), now)).toBeNull();
        expect(freshRally([{ ...note, created_at: '2026-12-26T11:40:00Z' }], new Set(), now)).toBeNull();
    });

    it('хвилини не бувають від’ємними', () => {
        expect(rallyMinutes(rally.expires_at, now)).toBe(15);
        expect(rallyMinutes(rally.expires_at, now + 3_600_000)).toBe(0);
    });
});
