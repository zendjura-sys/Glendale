import type { Scene, Source, SourceKind } from './engine';

/**
 * Імпорт колекції сцен OBS (Сцени → Експорт, JSON). Переносимо сцени, порядок, розташування й
 * видимість; текст, колір і браузер — повністю; екран, вікно, камеру й медіа — як заготовки
 * (пристрій чи файл людина обирає вже в GameCon, бо шляхи й ID з іншого ПК не підходять).
 */
type ObsItem = { name: string; visible?: boolean; locked?: boolean; pos?: { x: number; y: number }; scale?: { x: number; y: number }; bounds?: { x: number; y: number }; bounds_type?: number };
type ObsSource = { id: string; versioned_id?: string; name: string; settings?: Record<string, unknown> };
export type ObsCollection = { name?: string; current_scene?: string; scene_order?: { name: string }[]; sources?: ObsSource[] };

const KIND: Record<string, SourceKind> = {
    monitor_capture: 'screen',
    xshm_input: 'screen',
    display_capture: 'screen',
    window_capture: 'window',
    game_capture: 'window',
    xcomposite_input: 'window',
    dshow_input: 'camera',
    av_capture_input: 'camera',
    v4l2_input: 'camera',
    image_source: 'image',
    color_source: 'color',
    color_source_v3: 'color',
    text_gdiplus: 'text',
    text_gdiplus_v2: 'text',
    text_gdiplus_v3: 'text',
    text_ft2_source: 'text',
    text_ft2_source_v2: 'text',
    browser_source: 'browser',
    ffmpeg_source: 'media',
    vlc_source: 'media',
};

/** OBS зберігає колір як ABGR у цілому числі. */
export function obsColor(value: unknown, fallback = '#ffffff'): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    const n = value >>> 0;
    const r = n & 0xff;
    const g = (n >>> 8) & 0xff;
    const b = (n >>> 16) & 0xff;
    return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

export type ObsImport = { scenes: Scene[]; active: string; skipped: string[] };

export function importObs(json: ObsCollection, output: { width: number; height: number }, makeId: () => string): ObsImport {
    const sources = json.sources ?? [];
    const byName = new Map(sources.map((s) => [s.name, s]));
    const order = json.scene_order?.map((s) => s.name) ?? sources.filter((s) => s.id === 'scene').map((s) => s.name);
    const skipped = new Set<string>();
    const scenes: Scene[] = [];
    for (const name of order) {
        const obs = byName.get(name);
        if (!obs || obs.id !== 'scene') continue;
        const items = ((obs.settings?.items as ObsItem[] | undefined) ?? []).slice();
        const out: Source[] = [];
        for (const item of items) {
            const src = byName.get(item.name);
            const kind = src ? KIND[src.versioned_id ?? src.id] ?? KIND[src.id] : undefined;
            if (!src || !kind) {
                skipped.add(src ? `${item.name} (${src.id})` : item.name);
                continue;
            }
            const st = src.settings ?? {};
            const full = kind === 'screen' || kind === 'window' || kind === 'color' || kind === 'media';
            const nativeW = kind === 'browser' ? Number(st.width) || 800 : kind === 'color' ? Number(st.width) || output.width : full ? output.width : kind === 'camera' ? 1280 : 600;
            const nativeH = kind === 'browser' ? Number(st.height) || 600 : kind === 'color' ? Number(st.height) || output.height : full ? output.height : kind === 'camera' ? 720 : 160;
            const bounded = (item.bounds_type ?? 0) > 0 && item.bounds && item.bounds.x > 0 && item.bounds.y > 0;
            const w = Math.round(bounded ? item.bounds!.x : nativeW * Math.abs(item.scale?.x ?? 1));
            const h = Math.round(bounded ? item.bounds!.y : nativeH * Math.abs(item.scale?.y ?? 1));
            const props: Source['props'] = {};
            if (kind === 'text') {
                const font = st.font as { face?: string; size?: number; flags?: number } | undefined;
                Object.assign(props, { text: String(st.text ?? ''), color: obsColor(st.color ?? st.color1), size: font?.size ?? 64, font: font?.face, bold: ((font?.flags ?? 0) & 1) === 1 });
            } else if (kind === 'color') props.color = obsColor(st.color, '#000000');
            else if (kind === 'browser') Object.assign(props, { url: String(st.url ?? ''), pw: nativeW, ph: nativeH, css: String(st.css ?? '') });
            else if (kind === 'media') Object.assign(props, { files: [], loop: st.looping === true, volume: 1 });
            out.push({ id: makeId(), kind, name: item.name, visible: item.visible !== false, locked: item.locked === true, x: Math.round(item.pos?.x ?? 0), y: Math.round(item.pos?.y ?? 0), w: Math.max(20, w), h: Math.max(20, h), props });
        }
        // В OBS перший елемент — нижній, у нас так само: малюються по черзі.
        scenes.push({ id: makeId(), name, sources: out });
    }
    const active = scenes.find((s) => s.name === json.current_scene)?.id ?? scenes[0]?.id ?? '';
    return { scenes, active, skipped: [...skipped] };
}
