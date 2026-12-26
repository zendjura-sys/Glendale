import { BASIC_SETTINGS, chatSettings } from '../../../main/pure';
import { defaultHotkeys, type HotkeyMap } from '../../../main/hotkeys';
import type { Settings } from '../../../preload';
import type { Scene, Source, StudioConfig } from '@/studio/engine';
import type { Collection } from '@/studio/collections';
import type { Theme } from './theme';

/** Версія вмісту копії. Новішу стара програма не чіпає, а просить оновитися. */
export const COPY_FORMAT = 1;

type LookKey = 'overlay' | 'modules' | 'sizes' | 'replay' | 'lite' | 'saver' | 'profiles' | 'chat';
export type Look = { theme: Theme } & Partial<Pick<Settings, LookKey>>;
type StudioLook = Pick<StudioConfig, 'output' | 'transition' | 'transitionKind' | 'studioMode' | 'hotkeys' | 'vertical' | 'replay'> & { mic: SafeChannel; desktop: SafeChannel; themes?: { id: string; name: string; accent: string; second: string; bg: [string, string]; onAccent?: string; font?: string }[]; record?: { format: string; tracks: boolean; splitMin: number } };
type SafeChannel = Omit<StudioConfig['mic'], 'deviceId'>;
export type StudioCopy = StudioLook & { collections: { id: string; name: string; active: string; scenes: Scene[] }[]; collection: string; missing: Missing[] };
export type CopyData = { look?: Look; hotkeys?: HotkeyMap; studio?: StudioCopy };
export type PcCopy = { device: string; platform: 'windows' | 'mac' | 'linux'; format: number; data: CopyData; updated_at: string | null };
/** Чого немає в копії: файл, посилання чи пристрій лишилися на тому комп’ютері. */
export type Missing = { scene: string; name: string; why: 'file' | 'link' | 'device' };

const LOOK: LookKey[] = ['overlay', 'modules', 'sizes', 'replay', 'lite', 'saver', 'profiles', 'chat'];
/** Властивості джерел, які можна копіювати. Усе інше (посилання, файли, пристрої) лишається тут. */
const PROPS = ['text', 'color', 'size', 'font', 'bold', 'fit', 'mirror', 'background', 'mode', 'duration', 'value', 'loop', 'volume', 'pw', 'ph', 'scene'] as const;
const FILTERS = ['crop', 'brightness', 'contrast', 'saturate', 'hue', 'blur', 'opacity', 'chroma', 'mask', 'bg'] as const;

const only = <T extends object, K extends keyof T>(from: T, keys: readonly K[]): Pick<T, K> => Object.fromEntries(keys.filter((k) => from[k] !== undefined).map((k) => [k, from[k]])) as Pick<T, K>;

function packSource(s: Source): Source {
    const filters = s.filters && only(s.filters as Record<string, unknown>, FILTERS);
    return {
        ...only(s, ['id', 'kind', 'name', 'visible', 'locked', 'x', 'y', 'w', 'h', 'rotation', 'v']),
        ...(filters && Object.keys(filters).length ? { filters: filters as Source['filters'] } : {}),
        props: only(s.props, PROPS),
    } as Source;
}

const packScene = (s: Scene): Scene => ({ ...only(s, ['id', 'name', 'transitionKind', 'transitionMs']), sources: s.sources.map(packSource) }) as Scene;

function missingIn(scenes: Scene[]): Missing[] {
    return scenes.flatMap((scene) =>
        scene.sources.flatMap((s): Missing[] => {
            const row = (why: Missing['why']): Missing => ({ scene: scene.name, name: s.name, why });
            if (s.kind === 'screen' || s.kind === 'window' || s.kind === 'camera') return [row('device')];
            if (s.kind === 'browser') return [row('link')];
            if ((s.kind === 'image' && s.props.src) || (s.kind === 'media' && s.props.files?.length) || (s.filters as { lut?: unknown } | undefined)?.lut) return [row('file')];
            return [];
        }),
    );
}

const channel = (c: StudioConfig['mic']): SafeChannel => only(c, ['gain', 'muted', 'enabled', 'fx', 'monitor']) as SafeChannel;

/** Перелік дозволеного, а не забороненого: нове поле з ключем чи паролем не потрапить у копію саме. */
export function packStudio(c: StudioConfig): StudioCopy {
    const current = c.collection ?? 'main';
    const all: Collection[] = c.collections?.length ? c.collections : [{ id: current, name: 'Основна', scenes: [], active: '' }];
    const collections = all.map((x) => {
        const open = x.id === current;
        const scenes = open ? c.scenes : x.scenes;
        return { id: x.id, name: x.name, active: open ? c.active : x.active, raw: scenes };
    });
    return {
        ...only(c, ['output', 'transition', 'transitionKind', 'studioMode', 'hotkeys', 'vertical', 'replay']),
        mic: channel(c.mic),
        desktop: channel(c.desktop),
        ...(c.themes?.length ? { themes: c.themes.map((t) => only(t, ['id', 'name', 'accent', 'second', 'bg', 'onAccent', 'font'])) } : {}),
        ...(c.recording ? { record: only(c.recording, ['format', 'tracks', 'splitMin']) } : {}),
        collection: current,
        collections: collections.map(({ raw, ...x }) => ({ ...x, scenes: raw.map(packScene) })),
        missing: collections.flatMap((x) => missingIn(x.raw)).slice(0, 60),
    } as StudioCopy;
}

/** Програма ще «з коробки»: копіювати нічого, а запропонувати чужу копію доречно. */
export function pack(theme: Theme, settings: Settings, hotkeys: HotkeyMap, studio: StudioConfig | null): CopyData {
    const look = { theme, ...only(settings, LOOK) };
    const basic = { theme: 'dark', ...({ ...BASIC_SETTINGS, sizes: {}, replay: 'off', lite: false, profiles: {}, chat: chatSettings(null) } as object) } as Look;
    // Порядок полів у збереженому може бути будь-який.
    const row = (l: Look): unknown[] => [l.theme, ...LOOK.map((k) => l[k] ?? {})];
    const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
    return {
        ...(same(row(look), row(basic)) ? {} : { look }),
        ...(same(hotkeys, defaultHotkeys()) ? {} : { hotkeys }),
        ...(studio?.scenes?.length && studio.setup !== false ? { studio: packStudio(studio) } : {}),
    };
}

export const isEmptyCopy = (d: CopyData): boolean => !d.look && !d.hotkeys && !d.studio;

/** Копія прийшла із сервера: беремо лише відоме, решта лишається місцевою. */
export function lookPatch(look: Look): Partial<Settings> {
    const patch: Partial<Settings> = only(look as Partial<Settings>, LOOK);
    if (!['auto', 'always', 'off'].includes(patch.overlay ?? '')) delete patch.overlay;
    if (!['off', 'game', 'always'].includes(patch.replay ?? '')) delete patch.replay;
    if (!['auto', 'always', 'never'].includes(patch.saver ?? '')) delete patch.saver;
    if (!Array.isArray(patch.modules)) delete patch.modules;
    if (patch.chat) patch.chat = chatSettings(patch.chat);
    return patch;
}

/**
 * Сцени з копії. Своїх ще немає — стають робочими; є — додаються окремими колекціями поруч, нічого не замінюючи.
 * Ключі трансляцій, мікрофон, камера, папка й кодувальник цього комп’ютера лишаються, як були.
 */
export function mergeStudio(local: StudioConfig | null, base: StudioConfig, copy: StudioCopy, id: () => string): StudioConfig {
    const incoming = copy.collections.filter((c) => c.scenes.length).map((c) => ({ ...c, id: id() }));
    if (!incoming.length) return local ?? base;
    if (local?.scenes?.length && local.setup !== false) {
        const current = local.collection ?? id();
        const own: Collection[] = local.collections?.length ? local.collections : [{ id: current, name: 'Основна', scenes: [], active: '' }];
        return { ...local, collection: current, collections: [...own, ...incoming.map((c) => ({ ...c, name: `${c.name} (з іншого ПК)` }))] };
    }
    const at = Math.max(0, copy.collections.filter((c) => c.scenes.length).findIndex((c) => c.id === copy.collection));
    const { mic, desktop, record, missing: _missing, collections: _collections, collection: _collection, ...rest } = copy;
    const start = local ?? base;
    return {
        ...start,
        ...only(rest, ['output', 'transition', 'transitionKind', 'studioMode', 'hotkeys', 'vertical', 'replay', 'themes']),
        mic: { ...start.mic, ...mic, deviceId: start.mic.deviceId },
        desktop: { ...start.desktop, ...desktop, deviceId: start.desktop.deviceId },
        ...(record ? { recording: { ...start.recording, ...record } as StudioConfig['recording'] } : {}),
        scenes: incoming[at].scenes,
        active: incoming[at].active,
        collections: incoming,
        collection: incoming[at].id,
        setup: true,
    };
}
