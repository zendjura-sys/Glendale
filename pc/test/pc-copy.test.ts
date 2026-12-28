import { describe, expect, it } from 'vitest';
import { defaultHotkeys } from '../src/main/hotkeys';
import { BASIC_SETTINGS, chatSettings } from '../src/main/pure';
import type { Settings } from '../src/preload';
import { isEmptyCopy, lookPatch, type Look, mergeStudio, pack, packStudio } from '../src/renderer/src/lib/pc-copy';
import type { StudioConfig } from '../src/renderer/src/studio/engine';

const settings = { ...BASIC_SETTINGS, replay: 'off', lite: false, profiles: {}, chat: chatSettings(null) } as unknown as Settings;
const source = (kind: string, name: string, props: object) => ({ id: name, kind, name, visible: true, locked: false, x: 0, y: 0, w: 10, h: 10, props });
const studio = (more: object = {}): StudioConfig =>
    ({
        scenes: [{ id: 's1', name: 'Гра', sources: [source('text', 'Напис', { text: 'Привіт' }), source('camera', 'Я', { deviceId: 'SECRET-cam' }), source('browser', 'Донати', { url: 'https://x/SECRET' }), source('image', 'Лого', { src: 'data:SECRET' }), source('media', 'Кліпи', { files: [{ key: 'SECRET', name: 'a.mp4' }] })] }],
        active: 's1',
        output: { width: 1920, height: 1080, fps: 60, bitrate: 6000 },
        mic: { gain: 0.7, muted: false, enabled: true, deviceId: 'SECRET-mic' },
        desktop: { gain: 1, muted: false, enabled: true },
        rtmp: { url: 'rtmp://x', key: 'SECRET' },
        restream: [{ id: 'd', platform: 'twitch', server: 'rtmp://t', key: 'SECRET', enabled: true, chat: '' }],
        recording: { format: 'mkv', tracks: true, splitMin: 0, folder: 'C:/SECRET' },
        encoder: { id: 'h264_nvenc', preset: 'p5' },
        transition: 300,
        ...more,
    }) as unknown as StudioConfig;

describe('копія налаштувань ПК', () => {
    it('ключі, посилання, файли й пристрої в копію не потрапляють', () => {
        const copy = packStudio(studio({ futureToken: 'SECRET' }));
        expect(JSON.stringify(copy)).not.toMatch(/SECRET|rtmp|nvenc/);
        expect(copy.collections[0].scenes[0].sources[0].props.text).toBe('Привіт');
        expect(copy.missing.map((m) => [m.name, m.why])).toEqual([['Я', 'device'], ['Донати', 'link'], ['Лого', 'file'], ['Кліпи', 'file']]);
    });

    it('програма «з коробки» нічого не надсилає, змінена — надсилає лише змінене', () => {
        expect(isEmptyCopy(pack('dark', settings, defaultHotkeys(), null))).toBe(true);
        expect(isEmptyCopy(pack('dark', settings, defaultHotkeys(), studio({ setup: false })))).toBe(true);
        expect(Object.keys(pack('light', settings, defaultHotkeys(), null))).toEqual(['look']);
        expect(Object.keys(pack('dark', settings, { ...defaultHotkeys(), shot: 'F9' }, null))).toEqual(['hotkeys']);
    });

    it('на новому ПК сцени стають робочими, а мікрофон і ключі — свої', () => {
        const fresh = studio({ setup: false, mic: { gain: 1, muted: false, enabled: true, deviceId: 'мій' } });
        const next = mergeStudio(null, fresh, packStudio(studio()), () => 'новий');
        expect([next.mic.deviceId, next.mic.gain, next.rtmp.key, next.recording?.folder]).toEqual(['мій', 0.7, 'SECRET', 'C:/SECRET']);
        expect([next.collection, next.active, next.scenes[0].name, next.setup]).toEqual(['новий', 's1', 'Гра', true]);
    });

    it('свої сцени не переписує: чужі стають поруч окремою колекцією', () => {
        const local = studio({ collections: [{ id: 'c1', name: 'Моя', scenes: [], active: '' }], collection: 'c1' });
        const next = mergeStudio(local, local, packStudio(studio()), () => 'x');
        expect(next.scenes).toBe(local.scenes);
        expect(next.collections?.map((c) => c.name)).toEqual(['Моя', 'Основна (з іншого ПК)']);
    });

    it('невідоме з копії відкидає', () => {
        expect(lookPatch({ theme: 'dark', overlay: 'boom', modules: 'x', launchAtLogin: true, lite: true } as unknown as Look)).toEqual({ lite: true });
    });
});
