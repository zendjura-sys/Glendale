import { describe, expect, it } from 'vitest';
import { placeList, reactionGlyph } from '../src/renderer/src/components/Reactors';

describe('хто поставив реакцію', () => {
    const view = { width: 1000, height: 700 };
    it('список над кнопкою, а згори — під нею', () => {
        expect(placeList({ left: 100, top: 500, bottom: 524 }, view)).toEqual({ left: 100, bottom: 206, maxHeight: 280 });
        expect(placeList({ left: 100, top: 40, bottom: 64 }, view)).toEqual({ left: 100, top: 70, maxHeight: 280 });
    });
    it('не виходить за край вікна', () => {
        expect(placeList({ left: 980, top: 500, bottom: 524 }, view).left).toBe(732);
        expect(placeList({ left: -20, top: 500, bottom: 524 }, view).left).toBe(8);
    });
    it('ключі записів стають емодзі, емодзі повідомлень — без змін', () => {
        expect([reactionGlyph('fire'), reactionGlyph('👍')]).toEqual(['🔥', '👍']);
    });
});
