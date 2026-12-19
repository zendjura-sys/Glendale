import { describe, expect, it } from 'vitest';
import { backgroundSvg, buildTemplate, cameraFrameSvg, contrastOn, exportTheme, parseTheme, plateSvg, styleOf } from '../src/renderer/src/studio/templates';

describe('шаблони сцен GameCon', () => {
    it('чотири сцени з графікою під розмір виходу', () => {
        const scenes = buildTemplate({ width: 1920, height: 1080 }, { theme: styleOf('neon'), title: 'RP-вечір', captureId: 'screen:0:0', cameraId: 'cam1' });
        expect(scenes.map((s) => s.name)).toEqual(['Скоро почнемо', 'Гра', 'Перерва', 'Кінець']);
        const game = scenes[1].sources;
        expect(game[0]).toMatchObject({ kind: 'screen', w: 1920, h: 1080, props: { captureId: 'screen:0:0' } });
        expect(game.find((s) => s.kind === 'camera')?.props.deviceId).toBe('cam1');
        expect(game.find((s) => s.name === 'Назва на плашці')?.props.text).toBe('RP-вечір');
        expect(scenes[0].sources.find((s) => s.kind === 'timer')?.props.duration).toBe(300);
        // Усі джерела в межах кадру, id різні.
        const all = scenes.flatMap((s) => s.sources);
        expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
        for (const s of all) expect(s.x >= 0 && s.y >= 0 && s.x + s.w <= 1920 && s.y + s.h <= 1080).toBe(true);
    });

    it('без екрана — підказка, без камери — без рамки, масштаб під 720p', () => {
        const scenes = buildTemplate({ width: 1280, height: 720 }, { theme: styleOf('graphite'), title: ' ', cameraId: null });
        expect(scenes[1].sources.some((s) => s.kind === 'camera' || s.name === 'Рамка камери')).toBe(false);
        expect(scenes[1].sources.some((s) => s.name === 'Підказка')).toBe(true);
        expect(scenes[0].sources.find((s) => s.name === 'Назва ефіру')?.props.text).toBe('Ефір на GameCon');
        expect(scenes[0].sources[0]).toMatchObject({ w: 1280, h: 720 });
    });

    it('SVG — коректні data:-посилання з кольором стилю', () => {
        for (const url of [backgroundSvg(styleOf('neon'), 1920, 1080), cameraFrameSvg(styleOf('neon'), 480, 270), plateSvg(styleOf('neon'), 760, 92)]) {
            expect(url.startsWith('data:image/svg+xml')).toBe(true);
            expect(decodeURIComponent(url.split(',')[1])).toContain('#22d3ee');
        }
        expect(styleOf('щось').id).toBe('graphite');
    });

    it('своя тема стримера: файл → тема → шаблон з її картинками й назад у файл', () => {
        const png = 'data:image/png;base64,iVBORw0KGgo=';
        const theme = parseTheme({ format: 'gamecon-theme', name: 'Кіберпанк', accent: '#FCEE0A', second: '#00F0FF', bg: ['#0a0a0a'], font: 'Rajdhani', images: { background: png, frame: '' } }, () => 'my1');
        expect(theme).toMatchObject({ id: 'my1', name: 'Кіберпанк', accent: '#fcee0a', bg: ['#0a0a0a', '#0a0a0a'], font: 'Rajdhani', images: { background: png }, custom: true });
        expect(contrastOn(theme.accent)).toBe('#111111');
        const scenes = buildTemplate({ width: 1920, height: 1080 }, { theme, title: 'Ніч', cameraId: 'c' });
        expect(scenes[0].sources[0].props.src).toBe(png);
        expect(scenes[0].sources.find((s) => s.name === 'Назва ефіру')?.props.font).toBe('Rajdhani');
        // Рамки своєї немає — малюємо свою з акцентом теми.
        expect(decodeURIComponent(String(scenes[1].sources.find((s) => s.name === 'Рамка камери')?.props.src))).toContain('#fcee0a');
        const again = parseTheme(JSON.parse(exportTheme(theme)), () => 'my2');
        expect({ ...again, id: 'my1' }).toEqual(theme);
        expect(styleOf('my1', [theme]).name).toBe('Кіберпанк');
    });

    it('погана тема — зрозуміла помилка', () => {
        const id = () => 'x';
        expect(() => parseTheme({ name: 'x' }, id)).toThrow('не файл теми');
        expect(() => parseTheme({ format: 'gamecon-theme', accent: 'red' }, id)).toThrow('accent');
        expect(() => parseTheme({ format: 'gamecon-theme', accent: '#ffffff', images: { plate: 'https://evil.example/x.png' } }, id)).toThrow('plate');
        expect(() => parseTheme({ format: 'gamecon-theme', accent: '#ffffff', font: '"; } body {' }, id)).not.toThrow();
        expect(parseTheme({ format: 'gamecon-theme', accent: '#ffffff', font: '"; }' }, id).font).toBeUndefined();
    });
});
