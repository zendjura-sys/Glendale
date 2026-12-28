import { describe, expect, it } from 'vitest';
import { cropArea, dragArea } from '../src/main/pure';

describe('шматочок екрана', () => {
    it('масштаб 150 %: вікно 1280×720, знімок 1920×1080', () => {
        const area = dragArea({ x: 100, y: 50 }, { x: 300, y: 150 }, { width: 1280, height: 720 });
        expect(cropArea(area, { width: 1920, height: 1080 })).toEqual({ x: 150, y: 75, width: 300, height: 150 });
    });

    it('тягнути можна в будь-який бік і за край екрана', () => {
        const size = { width: 1000, height: 1000 };
        expect(cropArea(dragArea({ x: 300, y: 200 }, { x: 100, y: 100 }, size), size)).toEqual({ x: 100, y: 100, width: 200, height: 100 });
        expect(cropArea(dragArea({ x: 900, y: 900 }, { x: 1200, y: -50 }, size), size)).toEqual({ x: 900, y: 0, width: 100, height: 900 });
    });

    it('випадковий клік і зіпсовані числа — не знімок', () => {
        const size = { width: 1000, height: 1000 };
        expect(cropArea({ x: 0.5, y: 0.5, width: 0, height: 0 }, size)).toBeNull();
        expect(cropArea({ x: NaN, y: 0, width: 1, height: 1 }, size)).toBeNull();
    });
});
