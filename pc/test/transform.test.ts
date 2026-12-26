import { describe, expect, it } from 'vitest';
import { canNest, cropByDrag, nestedScenes, normAngle, snapMove } from '../src/renderer/src/studio/pure';

const canvas = { width: 1920, height: 1080 };

describe('прилипання й напрямні', () => {
    it('центр джерела прилипає до центру полотна', () => {
        const r = snapMove({ x: 755, y: 437, w: 400, h: 200 }, [], canvas);
        expect(r.x).toBe(760);
        expect(r.y).toBe(440);
        expect(r.guides).toEqual([
            { axis: 'x', at: 960 },
            { axis: 'y', at: 540 },
        ]);
    });
    it('край прилипає до краю іншого джерела', () => {
        const r = snapMove({ x: 1306, y: 100, w: 200, h: 100 }, [{ x: 1000, y: 600, w: 300, h: 200 }], canvas);
        expect(r.x).toBe(1300);
        expect(r.guides).toContainEqual({ axis: 'x', at: 1300 });
    });
    it('далеко від ліній — без змін', () => {
        const r = snapMove({ x: 333, y: 222, w: 100, h: 100 }, [], canvas);
        expect(r).toEqual({ x: 333, y: 222, guides: [] });
    });
});

describe('поворот і обрізка', () => {
    it('нормалізує кут', () => {
        expect(normAngle(370)).toBe(10);
        expect(normAngle(-190)).toBe(170);
        expect(normAngle(180)).toBe(-180);
        expect(normAngle(Number.NaN)).toBe(0);
    });
    it('Alt + перетягування обрізає праворуч і знизу', () => {
        expect(cropByDrag(undefined, -100, -50, 1000, 500)).toEqual({ l: 0, t: 0, r: 0.1, b: 0.1 });
        expect(cropByDrag({ l: 0, t: 0, r: 0.1, b: 0 }, 500, 0, 1000, 500).r).toBe(0);
        expect(cropByDrag(undefined, -900, 0, 1000, 500).r).toBe(0.45);
    });
});

describe('вкладені сцени', () => {
    const sc = (id: string, nested: string[] = []) => ({ id, sources: nested.map((n) => ({ kind: 'scene', props: { scene: n } })) });
    it('бачить вкладення через кілька рівнів', () => {
        const scenes = [sc('a', ['b']), sc('b', ['c']), sc('c')];
        expect([...nestedScenes(scenes, 'a')].sort()).toEqual(['a', 'b', 'c']);
    });
    it('не дає замкнути коло', () => {
        const scenes = [sc('a', ['b']), sc('b'), sc('c')];
        expect(canNest(scenes, 'b', 'a')).toBe(false);
        expect(canNest(scenes, 'a', 'a')).toBe(false);
        expect(canNest(scenes, 'c', 'a')).toBe(true);
    });
});
