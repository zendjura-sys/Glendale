import { describe, expect, it } from 'vitest';
import { importObs, obsColor } from '../src/renderer/src/studio/obs-import';

const sample = {
    name: 'Стрім',
    current_scene: 'Перерва',
    scene_order: [{ name: 'Гра' }, { name: 'Перерва' }],
    sources: [
        { id: 'scene', name: 'Гра', settings: { items: [
            { name: 'Монітор', visible: true, pos: { x: 0, y: 0 }, scale: { x: 1, y: 1 } },
            { name: 'Камера', visible: true, pos: { x: 1400, y: 760 }, scale: { x: 0.375, y: 0.375 } },
            { name: 'Алерти', visible: false, pos: { x: 560, y: 40 }, scale: { x: 1, y: 1 } },
            { name: 'Фільтр-плагін', pos: { x: 0, y: 0 } },
        ] } },
        { id: 'scene', name: 'Перерва', settings: { items: [
            { name: 'Тло', pos: { x: 0, y: 0 }, scale: { x: 1, y: 1 } },
            { name: 'Напис', pos: { x: 300, y: 480 }, bounds_type: 2, bounds: { x: 1320, y: 120 } },
        ] } },
        { id: 'monitor_capture', name: 'Монітор', settings: { monitor: 0 } },
        { id: 'dshow_input', name: 'Камера', settings: {} },
        { id: 'browser_source', name: 'Алерти', settings: { url: 'https://streamelements.com/overlay/x', width: 800, height: 600, css: 'body{}' } },
        { id: 'some_plugin_source', name: 'Фільтр-плагін', settings: {} },
        { id: 'color_source_v3', name: 'Тло', settings: { color: 4281479730, width: 1920, height: 1080 } },
        { id: 'text_gdiplus_v2', name: 'Напис', settings: { text: 'Скоро повернемось', color: 4294967295, font: { face: 'Arial', size: 96, flags: 1 } } },
    ],
};

describe('імпорт сцен з OBS', () => {
    let n = 0;
    const id = (): string => `id${++n}`;
    const res = importObs(sample, { width: 1920, height: 1080 }, id);

    it('сцени в порядку OBS, активна — поточна', () => {
        expect(res.scenes.map((s) => s.name)).toEqual(['Гра', 'Перерва']);
        expect(res.active).toBe(res.scenes[1].id);
    });

    it('джерела з видами, розташуванням і масштабом', () => {
        const [screen, cam, alerts] = res.scenes[0].sources;
        expect(screen).toMatchObject({ kind: 'screen', x: 0, y: 0, w: 1920, h: 1080 });
        expect(cam).toMatchObject({ kind: 'camera', x: 1400, y: 760, w: 480, h: 270 });
        expect(alerts).toMatchObject({ kind: 'browser', visible: false, props: { url: 'https://streamelements.com/overlay/x', pw: 800, ph: 600 } });
    });

    it('текст і колір; невідомі плагіни — у пропущених', () => {
        const [bg, text] = res.scenes[1].sources;
        expect(bg.props.color).toBe('#323232');
        expect(text).toMatchObject({ kind: 'text', w: 1320, h: 120, props: { text: 'Скоро повернемось', color: '#ffffff', size: 96, bold: true, font: 'Arial' } });
        expect(res.skipped).toEqual(['Фільтр-плагін (some_plugin_source)']);
    });

    it('колір ABGR', () => {
        expect(obsColor(0xff0000ff)).toBe('#ff0000');
        expect(obsColor(0xffff0000)).toBe('#0000ff');
        expect(obsColor(undefined, '#000000')).toBe('#000000');
    });
});

import { addCollection, captureProfile, ensureCollections, removeCollection, switchCollection } from '../src/renderer/src/studio/collections';

describe('колекції сцен', () => {
    const scene = (id: string) => ({ id, name: id, sources: [] });
    let n = 0;
    const id = (): string => `c${++n}`;

    it('перемикання зберігає й відновлює сцени', () => {
        const config: Parameters<typeof switchCollection>[0] = { scenes: [scene('a')], active: 'a' };
        ensureCollections(config, id);
        const first = config.collection!;
        addCollection(config, 'CS2', [scene('b'), scene('c')], 'c', id);
        expect(config.scenes.map((s) => s.id)).toEqual(['b', 'c']);
        expect(config.active).toBe('c');
        switchCollection(config, first);
        expect(config.scenes.map((s) => s.id)).toEqual(['a']);
        expect(config.active).toBe('a');
    });

    it('останню колекцію не видалити', () => {
        const config: Parameters<typeof switchCollection>[0] = { scenes: [scene('a')], active: 'a' };
        ensureCollections(config, id);
        expect(removeCollection(config)).toBe(false);
        addCollection(config, 'Друга', [scene('x')], 'x', id);
        expect(removeCollection(config)).toBe(true);
        expect(config.scenes.map((s) => s.id)).toEqual(['a']);
        expect(config.collections).toHaveLength(1);
    });
});

describe('профіль виводу колекції', () => {
    it('колекція зі своїм профілем перемикає якість, без профілю — лишає як є', () => {
        let n = 0;
        const config: Parameters<typeof switchCollection>[0] = { scenes: [], active: '', output: { width: 1920, height: 1080, fps: 60, bitrate: 6000 }, encoder: { id: 'nvenc', preset: 'quality' } };
        ensureCollections(config, () => `c${++n}`);
        const rp = addCollection(config, 'RP', [], '', () => `c${++n}`);
        // Як в інтерфейсі: на відкритій колекції змінили якість і ввімкнули «свій профіль».
        const main = { ...config.output! };
        config.output = { width: 1280, height: 720, fps: 30, bitrate: 3000 };
        config.encoder = { id: 'x264', preset: 'speed' };
        rp.profile = captureProfile(config);
        switchCollection(config, 'c1');
        expect(config.output).toEqual(main);
        expect(config.encoder?.id).toBe('nvenc');
        switchCollection(config, rp.id);
        expect(config.output).toEqual({ width: 1280, height: 720, fps: 30, bitrate: 3000 });
        expect(config.encoder?.id).toBe('x264');
        config.output!.bitrate = 3500;
        switchCollection(config, 'c1');
        expect(rp.profile?.output.bitrate).toBe(3500);
        expect(config.output?.width).toBe(1920);
    });
});
