import { describe, expect, it, vi } from 'vitest';
import { savesPower } from '../src/main/pure';
import { pace, savesHere, startPower } from '../src/renderer/src/lib/power';

describe('економія батареї', () => {
    it('сама вмикається лише без зарядки, а вибір людини головніший', () => {
        expect([savesPower('auto', true), savesPower('auto', false)]).toEqual([true, false]);
        expect([savesPower('always', false), savesPower('never', true)]).toEqual([true, false]);
    });

    it('не торкається дзвінка, ефіру, повтору й показників', () => {
        for (const route of ['/call', '/studio', '/replay', '/hud']) expect(savesHere(true, route)).toBe(false);
        expect(savesHere(true, '/')).toBe(true);
        expect([pace(4000, true), pace(4000, false)]).toEqual([12_000, 4000]);
    });

    it('зарядку вийняли й повернули — вікно вмикає й вимикає економію', async () => {
        let push: (on: boolean) => void = () => undefined;
        const root = { attrs: new Set<string>(), toggleAttribute: (name: string, on: boolean) => void (on ? root.attrs.add(name) : root.attrs.delete(name)) };
        vi.stubGlobal('document', { documentElement: root });
        vi.stubGlobal('window', { location: { hash: '#/' }, gamecon: { power: { saving: () => Promise.resolve(false), onChange: (l: (on: boolean) => void) => (push = l) } } });
        startPower();
        await Promise.resolve();
        push(true);
        expect(root.attrs.has('data-saver')).toBe(true);
        push(false);
        expect(root.attrs.has('data-saver')).toBe(false);
        vi.unstubAllGlobals();
    });
});
