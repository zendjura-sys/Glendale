import { expect, test } from 'vite-plus/test';
import { clampView, fit, toShare, zoomAt } from '@/lib/map-view';

const stage = { w: 400, h: 300 };
const content = fit({ w: 2000, h: 1000 }, stage);

test('мапа вміщується у вікно й стоїть по центру', () => {
    expect(content).toEqual({ w: 400, h: 200 });
    expect(clampView({ x: 90, y: -40, z: 1 }, content, stage)).toEqual({
        x: 0,
        y: 50,
        z: 1,
    });
});

test('збільшення тримає місце під пальцями', () => {
    const start = clampView({ x: 0, y: 0, z: 1 }, content, stage);
    const at = { x: 100, y: 120 };
    const before = toShare(at, start, content);
    const after = toShare(at, zoomAt(start, 3, at), content);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
});

test('край мапи не відходить від краю вікна, збільшення обмежене', () => {
    const far = clampView({ x: 500, y: -9000, z: 50 }, content, stage);
    expect(far.z).toBe(6);
    expect(far.x).toBe(0);
    expect(far.y).toBe(300 - 200 * 6);
});
