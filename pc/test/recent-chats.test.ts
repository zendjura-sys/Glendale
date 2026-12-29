import { describe, expect, it } from 'vitest';
import { chatDraft, keepDraft, orderRecent, stepIn } from '../src/renderer/src/lib/recent-chats';

describe('Ctrl+Tab між чатами', () => {
    it('спершу відкриті нещодавно, далі решта; зниклих немає; не більше восьми', () => {
        const list = Array.from({ length: 12 }, (_, i) => ({ id: i + 1 }));
        expect(orderRecent(list, [5, 99, 3]).map((c) => c.id)).toEqual([5, 3, 1, 2, 4, 6, 7, 8]);
    });

    it('гортає по колу в обидва боки', () => {
        expect([stepIn(3, 2, false), stepIn(3, 0, true), stepIn(1, 0, false), stepIn(0, 0, false)]).toEqual([0, 2, 0, 0]);
    });

    it('чернетка чекає в чаті, порожня зникає', () => {
        keepDraft(7, { text: 'привіт', files: [], reply: null });
        expect(chatDraft(7)?.text).toBe('привіт');
        expect(chatDraft(8)).toBeUndefined();
        keepDraft(7, { text: ' ', files: [], reply: null });
        expect(chatDraft(7)).toBeUndefined();
    });
});
