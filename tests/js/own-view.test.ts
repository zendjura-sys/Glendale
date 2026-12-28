import { describe, expect, it } from 'vite-plus/test';
import {
    neededBy,
    ownKeys,
    toggleGoal,
    toggleOwn,
} from '../../resources/js/lib/own-view';

const goals = [
    { id: 'family', modules: ['families', 'servers'], features: ['playing'] },
    { id: 'music', modules: ['music'], features: [] },
];
const empty = { mode: 'custom', goals: [], extra: [], hidden: [] };

describe('own view', () => {
    it('shows what goals and the person picked, with what they need', () => {
        const value = toggleOwn(
            'photos',
            true,
            toggleGoal('family', empty, goals),
            goals,
        );
        expect(ownKeys(value, goals).sort()).toEqual([
            'events',
            'families',
            'feature:playing',
            'messages',
            'photos',
            'servers',
        ]);
        expect(neededBy('messages', value, goals)).toEqual(['families']);
        expect(neededBy('photos', value, goals)).toEqual([]);
    });

    it('hides a section of a goal and brings it back', () => {
        const value = toggleGoal('family', empty, goals);
        const off = toggleOwn('servers', false, value, goals);
        expect(off.hidden).toEqual(['servers']);
        expect(ownKeys(off, goals)).not.toContain('servers');
        expect(toggleOwn('servers', true, off, goals)).toEqual(value);
        // Ціль, увімкнена знову, показує все своє.
        const again = toggleGoal(
            'family',
            toggleGoal('family', off, goals),
            goals,
        );
        expect(ownKeys(again, goals)).toContain('servers');
    });

    it('keeps small features on until they are hidden', () => {
        const off = toggleOwn('plugin:streaks', false, empty, goals);
        expect(off.hidden).toEqual(['plugin:streaks']);
        expect(off.extra).toEqual([]);
        expect(toggleOwn('plugin:streaks', true, off, goals).hidden).toEqual(
            [],
        );
    });
});
