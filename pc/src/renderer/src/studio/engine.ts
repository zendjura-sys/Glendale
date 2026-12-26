import { AppMixer } from './app-mixer';
import { ConnectionQuality, Room, RoomEvent, Track, VideoPreset } from 'livekit-client';
import { api } from '@/lib/api';
import { comeBack, isFinal, spareLayers } from '@/lib/live-link';
import { type Destination, rtmpTarget, splitTargets } from '../../../main/restream-pure';
import { type RecordingConfig, recordingOf, splitDue, TRACKS, type TrackId } from '../../../main/record-pure';
import type { Collection } from './collections';
import type { Theme } from './templates';
import { mediaStore } from './media-store';
import { personMask } from './segment';
import { loadRnnoise, RnnoiseWorkletNode } from '@sapphi-red/web-noise-suppressor';
import rnnoiseWasmPath from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasmPath from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import rnnoiseWorkletPath from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import { type AutoSwitch, bgraToRgba, counterText, nextIndex, REPLAY_SEGMENT_MS, replayKeep, resolveTransition, type TimerMode, timerText, type TransitionKind, transitionFrame, chromaKey, cropRect, cssFilter, hexRgb, applyLut, bakeLut, maskPath, parseCube, type VideoFilters, type AudioFx, autoVertical, type Rect, fxParams, gateStep, rmsDb } from './pure';

export type SourceKind = 'screen' | 'window' | 'camera' | 'image' | 'media' | 'browser' | 'text' | 'color' | 'goals' | 'poll' | 'timer' | 'counter' | 'scene';
/** Дані ефіру для живих джерел «Цілі ефіру» й «Ставка ефіру». */
export type LiveOverlay = {
    goals: { label: string; value: number; target: number; done: boolean }[];
    poll: { question: string; options: { label: string; votes: number }[]; total: number; open: boolean; winner: string | null } | null;
};
export type Source = {
    id: string;
    kind: SourceKind;
    name: string;
    visible: boolean;
    locked: boolean;
    /** Положення й розмір у пікселях полотна виходу. */
    x: number;
    y: number;
    w: number;
    h: number;
    /** Фільтри відео (обрізка, колір, розмиття, прозорість, хромакей). */
    filters?: VideoFilters;
    /** Поворот навколо центру, градуси (−180…180). */
    rotation?: number;
    /** Своє місце у вертикальному виході 9:16 (типово — центральний кроп) і чи показувати там. */
    v?: Rect & { hidden?: boolean };
    props: { captureId?: string; deviceId?: string; src?: string; text?: string; color?: string; size?: number; font?: string; bold?: boolean; fit?: 'contain' | 'cover'; mirror?: boolean; background?: string;
        /** Таймер: режим, тривалість (с), коли запущено й де зупинено (мс). Лічильник: значення. */
        mode?: TimerMode; duration?: number; startedAt?: number | null; pausedAt?: number | null; value?: number;
        /** Медіа: файли плейлиста (самі файли — в IndexedDB за key), повтор і гучність. */
        files?: { key: string; name: string }[]; loop?: boolean; volume?: number;
        /** Браузер: посилання і свій CSS. */
        url?: string; css?: string; pw?: number; ph?: number;
        /** Вкладена сцена: id сцени, що малюється в рамці джерела. */
        scene?: string };
};
export type Scene = { id: string; name: string; sources: Source[];
    /** Свій перехід, коли ця сцена виходить в ефір (замість загального). */
    transitionKind?: TransitionKind;
    transitionMs?: number };
/** Стінгер: відео з файлу (саме відео — в IndexedDB, тут лише назва) і момент зрізу сцени, мс. */
export type Stinger = { name: string; cutAt: number };
export type Output = { width: number; height: number; fps: number; bitrate: number };
/** monitor — чути канал у навушниках (вихід звуку системи за замовчуванням). */
export type Channel = { deviceId?: string; gain: number; muted: boolean; enabled: boolean; fx?: AudioFx; monitor?: boolean };
export type StudioConfig = { scenes: Scene[]; active: string; output: Output; mic: Channel; desktop: Channel; rtmp: { url: string; key: string }; restream: Destination[]; transition: number;
    /** Вид переходу між сценами. */
    transitionKind?: TransitionKind;
    /** Режим студії: правиш «Попередній перегляд», глядачі бачать «Ефір» до кнопки «Перехід». */
    studioMode?: boolean;
    /** Глобальні гарячі клавіші Ctrl+Alt+… (типово увімкнені). */
    hotkeys?: boolean;
    /** Автоперемикач сцен за грою у фокусі. */
    autoSwitch?: AutoSwitch;
    stinger?: Stinger;
    /** Колекції сцен (поточна — у scenes/active). */
    collections?: Collection[];
    collection?: string;
    /** Вертикальний вихід 9:16 паралельно з основним (своє розташування джерел). */
    vertical?: { on: boolean };
    /** Свої теми оформлення стримера (для шаблонів сцен). */
    themes?: Theme[];
    /** false — ще не пройдено майстер першого запуску. */
    setup?: boolean;
    /** Кодувальник трансляції по RTMP (процесор або відеокарта) і пресет. */
    encoder?: { id: string; preset: string };
    /** Запис у файл: формат, окремі доріжки звуку, нарізка на частини, папка. */
    recording?: RecordingConfig;
    /** Буфер повтору ефіру: останні seconds секунд за Ctrl+Alt+B. */
    replay?: { on: boolean; seconds: number };
    preview?: string };

export const uid = (): string => Math.random().toString(36).slice(2, 10);

export function defaultConfig(): StudioConfig {
    const scene: Scene = { id: uid(), name: 'Гра', sources: [] };
    return {
        scenes: [scene, { id: uid(), name: 'Перерва', sources: [{ id: uid(), kind: 'text', name: 'Напис', visible: true, locked: false, x: 160, y: 460, w: 1600, h: 160, props: { text: 'Скоро повернемось', color: '#ffffff', size: 96, bold: true, font: 'Segoe UI' } }] }],
        active: scene.id,
        output: { width: 1920, height: 1080, fps: 60, bitrate: 6000 },
        mic: { gain: 1, muted: false, enabled: true },
        desktop: { gain: 1, muted: false, enabled: true },
        rtmp: { url: '', key: '' },
        restream: [],
        transition: 300,
    };
}

/** Старий один RTMP (url + key) → список адрес рестріму. */
export function migrateRestream(config: StudioConfig): StudioConfig {
    if (!Array.isArray(config.restream)) config.restream = [];
    if (config.restream.length === 0 && config.rtmp?.url) {
        const platform = /twitch/.test(config.rtmp.url) ? 'twitch' : /youtube/.test(config.rtmp.url) ? 'youtube' : 'custom';
        config.restream.push({ id: uid(), platform, server: config.rtmp.url, key: config.rtmp.key, enabled: true, chat: '' });
    }
    return config;
}

/** Частина запису: id на диску, рекордери (0 — відео з міксом, далі доріжки) і черга шматків. */
type RecPart = { id: string; titles: string[]; recorders: MediaRecorder[]; chain: Promise<void>; startedAt: number; no: number };

type Media = { el: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement; stream?: MediaStream; key: string; gain?: GainNode; stop?: () => void };
type ReplayPart = { start: number; end: number; blob: Blob };
/** Ланцюжок фільтрів каналу: затримка → EQ (3 смуги) → компресор → лімітер → gate → гучність каналу. */
type FxChain = { input: GainNode; delay: DelayNode; eq: BiquadFilterNode[]; comp: DynamicsCompressorNode; limiter: DynamicsCompressorNode; gate: GainNode; sense: AnalyserNode; buf: Float32Array<ArrayBuffer>; state: { open: boolean; loudAt: number } };
type Meter = { analyser: AnalyserNode; data: Uint8Array<ArrayBuffer> };

/**
 * Рушій студії LiveCast (як OBS): компонує активну сцену на полотні (requestAnimationFrame) з
 * плавним переходом між сценами, мікшує звук (мікрофон + звук системи) через Web Audio й віддає
 * готовий потік у три виходи: ефір LiveCast (LiveKit), RTMP (через ffmpeg у Main) і запис у файл.
 */
export class StudioEngine {
    readonly canvas = document.createElement('canvas');
    private ctx = this.canvas.getContext('2d', { alpha: false })!;
    /** Полотно «Попереднього перегляду» в режимі студії (у вихід не йде). */
    readonly previewCanvas = document.createElement('canvas');
    private previewCtx = this.previewCanvas.getContext('2d', { alpha: false })!;
    /** Вертикальний вихід 9:16 (Shorts, TikTok, Reels). */
    readonly verticalCanvas = document.createElement('canvas');
    private verticalCtx = this.verticalCanvas.getContext('2d', { alpha: false })!;
    private vRecorder: MediaRecorder | null = null;
    private vChunks: Blob[] = [];
    private media = new Map<string, Media>();
    /** Робочі полотна хромакею (по одному на джерело). */
    private keyCanvases = new Map<string, HTMLCanvasElement>();
    private frame = 0;
    private previous: Scene | null = null;
    private transitionAt = 0;
    private running: { kind: TransitionKind; duration: number; cut: number } = { kind: 'fade', duration: 0, cut: 0.5 };
    private stingerVideo: HTMLVideoElement | null = null;
    config: StudioConfig;
    // Звук.
    private audio = new AudioContext({ sampleRate: 48000 });
    private mix = this.audio.createMediaStreamDestination();
    readonly programs = new AppMixer(this.audio, this.mix, () => this.tracksLocked, () => {
        this.applyAudio();
        this.onChange();
    });

    get tracksLocked(): boolean {
        return this.recording || this.recBusy;
    }

    private micGain = this.audio.createGain();
    private deskGain = this.audio.createGain();
    /** Окремі доріжки для запису (мікрофон, звук ПК, медіа) — поруч із загальним міксом. */
    private trackDest: Record<TrackId, MediaStreamAudioDestinationNode> = {
        mic: this.audio.createMediaStreamDestination(),
        desktop: this.audio.createMediaStreamDestination(),
        media: this.audio.createMediaStreamDestination(),
    };
    /** Моніторинг у навушниках (типово вимкнено — гучність 0). */
    private monitor = { mic: this.audio.createGain(), desktop: this.audio.createGain() };
    meters: { mic: Meter; desktop: Meter };
    private fx: { mic: FxChain; desktop: FxChain };
    private micStream: MediaStream | null = null;
    private deskStream: MediaStream | null = null;
    // Виходи.
    private room: Room | null = null;
    broadcastId: number | null = null;
    /** Спільний ефір: id ефіру друга, куди студія транслює як співведучий. */
    cohostOf: number | null = null;
    /** Живі дані ефіру для джерел «Цілі» й «Ставка» (оновлюються кожні 5 с під час ефіру). */
    overlay: LiveOverlay = { goals: [], poll: null };
    private liveTimer = 0;
    private recSession: RecPart | null = null;
    private recStarted = 0;
    private recPart = 0;
    private recTimer = 0;
    private recBusy = false;
    /** Підсумок останнього збереження запису (показуємо під кнопкою). */
    recordNote: string | null = null;
    private rtmpRecorder: MediaRecorder | null = null;
    private rtmpVertical: MediaRecorder | null = null;
    private replayBuf: { recorder: MediaRecorder | null; parts: ReplayPart[]; current: { start: number; chunks: Blob[] } | null; timer: number } | null = null;
    // Статистика.
    stats = { fps: 0, frames: 0, startedAt: 0, lagFrames: 0, sendKbps: null as number | null };
    private lastFrameAt = 0;
    private sentBytes = 0;
    private sentWindowAt = 0;
    private fpsWindow: number[] = [];
    onChange: () => void = () => undefined;

    constructor(config: StudioConfig) {
        this.config = config;
        this.resize();
        const meter = (gain: GainNode): Meter => {
            const analyser = this.audio.createAnalyser();
            analyser.fftSize = 512;
            gain.connect(analyser);
            return { analyser, data: new Uint8Array(new ArrayBuffer(analyser.fftSize)) };
        };
        this.micGain.connect(this.mix);
        this.deskGain.connect(this.mix);
        // Без медіаджерела MediaRecorder інакше поверне порожній файл і зірве збирання MKV.
        const silence = this.audio.createConstantSource();
        silence.offset.value = 0;
        silence.connect(this.trackDest.media);
        silence.start();
        this.micGain.connect(this.trackDest.mic);
        this.deskGain.connect(this.trackDest.desktop);
        this.micGain.connect(this.monitor.mic).connect(this.audio.destination);
        this.deskGain.connect(this.monitor.desktop).connect(this.audio.destination);
        this.fx = { mic: this.fxChain(this.micGain), desktop: this.fxChain(this.deskGain) };
        this.meters = { mic: meter(this.micGain), desktop: meter(this.deskGain) };
        this.applyAudio();
        void this.startAudio();
        this.loop = this.loop.bind(this);
        this.liveTimer = window.setInterval(() => void this.pullLive(), 5000);
        this.frame = requestAnimationFrame(this.loop);
    }

    private async pullLive(): Promise<void> {
        const id = this.broadcastId;
        const wanted = this.config.scenes.some((sc) => sc.sources.some((x) => x.kind === 'goals' || x.kind === 'poll'));
        if (!id || !wanted) return;
        const st = await api<Partial<LiveOverlay>>('GET', `/api/v1/site/livecast/${id}/state`).catch(() => null);
        if (st) this.overlay = { goals: st.goals ?? [], poll: st.poll ?? null };
    }

    get scene(): Scene {
        return this.config.scenes.find((s) => s.id === this.config.active) ?? this.config.scenes[0];
    }

    /** Сцена «Попереднього перегляду» (у режимі студії), інакше — та, що в ефірі. */
    get previewScene(): Scene {
        if (!this.config.studioMode) return this.scene;
        return this.config.scenes.find((s) => s.id === this.config.preview) ?? this.scene;
    }

    /** Сцена, яку зараз правлять: у режимі студії — попередній перегляд. */
    get editScene(): Scene {
        return this.previewScene;
    }

    resize(): void {
        for (const c of [this.canvas, this.previewCanvas]) {
            c.width = this.config.output.width;
            c.height = this.config.output.height;
        }
        // 9:16 тієї ж якості: ширина вертикалі = висота основного виходу (1080p → 1080×1920, як для Shorts).
        this.verticalCanvas.width = this.config.output.height;
        this.verticalCanvas.height = Math.round((this.config.output.height * 16) / 9 / 2) * 2;
    }

    /** Розмір вертикального виходу. */
    get verticalSize(): { width: number; height: number } {
        return { width: this.verticalCanvas.width, height: this.verticalCanvas.height };
    }

    /** Місце джерела у вертикалі: своє або центральний кроп від основного. */
    vrect(s: Source): Rect {
        return s.v ? { x: s.v.x, y: s.v.y, w: s.v.w, h: s.v.h } : autoVertical(s, this.config.output, this.verticalSize);
    }

    /** Перемкнути сцену в ефірі з переходом (затемнення, зсув, виїзд чи зріз). */
    switchScene(id: string): void {
        if (id === this.config.active) return;
        const video = this.stingerVideo;
        const ready = !!video && video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0;
        const target = this.config.scenes.find((s) => s.id === id);
        const { kind, duration } = resolveTransition({ kind: this.config.transitionKind, duration: this.config.transition }, target, ready);
        if (kind === 'stinger' && video) {
            const length = video.duration * 1000;
            this.running = { kind, duration: length, cut: Math.min(1, Math.max(0, (this.config.stinger?.cutAt ?? length / 2) / length)) };
            video.currentTime = 0;
            void video.play().catch(() => undefined);
        } else this.running = { kind, duration, cut: 0.5 };
        this.previous = kind === 'cut' || duration <= 0 ? null : this.scene;
        this.transitionAt = performance.now();
        this.config.active = id;
        this.syncMedia();
        this.onChange();
    }

    /** Клік по сцені: у режимі студії — у попередній перегляд, інакше — одразу в ефір. */
    pickScene(id: string): void {
        if (this.config.studioMode) {
            this.config.preview = id;
            this.syncMedia();
            this.onChange();
        } else this.switchScene(id);
    }

    /** «Перехід»: попередній перегляд іде в ефір, а те, що було в ефірі, — у перегляд (як в OBS). */
    transition(): void {
        if (!this.config.studioMode) return;
        const live = this.config.active;
        const next = this.previewScene.id;
        if (next === live) return;
        this.switchScene(next);
        this.config.preview = live;
        this.onChange();
    }

    /** Після зміни колекції сцен: без переходу, медіа — під нові сцени. */
    reloadScenes(): void {
        this.previous = null;
        this.syncMedia();
        this.onChange();
    }

    setStudioMode(on: boolean): void {
        this.config.studioMode = on;
        if (on) this.config.preview = this.config.active;
        this.syncMedia();
        this.onChange();
    }

    // ───────── Джерела ─────────

    private mediaKey(s: Source): string {
        if (s.kind === 'browser') return `browser:${s.props.url ?? ''}:${s.props.pw ?? 800}x${s.props.ph ?? 600}:${s.props.css ?? ''}`;
        if (s.kind === 'media') return `media:${(s.props.files ?? []).map((f) => f.key).join(',')}:${s.props.loop ? 1 : 0}`;
        return `${s.kind}:${s.props.captureId ?? s.props.deviceId ?? s.props.src ?? ''}`;
    }

    /** Запустити потрібні медіа для активної й попередньої сцени, зупинити зайві. */
    syncMedia(): void {
        const needed = new Map<string, Source>();
        // Разом із джерелами вкладених сцен.
        const visit = (scene: Scene | null, depth: number): void => {
            if (!scene || depth > 4) return;
            for (const s of scene.sources) {
                if (!s.visible) continue;
                if (['screen', 'window', 'camera', 'image', 'media', 'browser'].includes(s.kind)) needed.set(s.id, s);
                else if (s.kind === 'scene') visit(this.config.scenes.find((x) => x.id === s.props.scene) ?? null, depth + 1);
            }
        };
        for (const scene of [this.scene, this.previous, this.config.studioMode ? this.previewScene : null]) visit(scene, 0);
        for (const [id, m] of this.media) {
            const s = needed.get(id);
            if (!s || this.mediaKey(s) !== m.key) {
                m.stream?.getTracks().forEach((t) => t.stop());
                m.stop?.();
                this.media.delete(id);
                this.keyCanvases.delete(id);
                this.processedAt.delete(id);
            }
        }
        for (const [id, s] of needed) if (!this.media.has(id)) void this.acquire(id, s);
    }

    private async acquire(id: string, s: Source): Promise<void> {
        const key = this.mediaKey(s);
        this.media.set(id, { el: document.createElement('video'), key }); // заглушка, щоб не запускати двічі
        try {
            if (s.kind === 'media') {
                await this.acquireMedia(id, s, key);
                return;
            }
            if (s.kind === 'browser') {
                await this.acquireBrowser(id, s, key);
                return;
            }
            if (s.kind === 'image' && s.props.src) {
                const img = new Image();
                img.src = s.props.src;
                await img.decode();
                this.media.set(id, { el: img, key });
                return;
            }
            let stream: MediaStream;
            if (s.kind === 'camera') {
                stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: s.props.deviceId ? { exact: s.props.deviceId } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: this.config.output.fps } }, audio: false });
                if (stream.getVideoTracks().some((track) => track.label.startsWith('GameCon LiveCast'))) {
                    stream.getTracks().forEach((track) => track.stop());
                    throw new Error('Не можна захопити власний вихід студії.');
                }
            } else {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: s.props.captureId, maxWidth: 3840, maxHeight: 2160, maxFrameRate: this.config.output.fps } } as unknown as MediaTrackConstraints,
                });
            }
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            video.srcObject = stream;
            await video.play();
            this.media.set(id, { el: video, stream, key });
        } catch {
            this.media.delete(id);
        }
    }

    /** «Медіа»: відео чи аудіо з файлів по черзі; щоразу, як сцена виходить в ефір, — з початку. Звук — в ефір. */
    private async acquireMedia(id: string, s: Source, key: string): Promise<void> {
        const files = s.props.files ?? [];
        if (!files.length) {
            this.media.delete(id);
            return;
        }
        const video = document.createElement('video');
        video.playsInline = true;
        let gain: GainNode | undefined;
        try {
            gain = this.audio.createGain();
            gain.gain.value = s.props.volume ?? 1;
            this.audio.createMediaElementSource(video).connect(gain);
            gain.connect(this.mix);
            gain.connect(this.trackDest.media);
        } catch {
            video.muted = true;
        }
        let index = 0;
        let stopped = false;
        const playAt = async (i: number): Promise<void> => {
            const blob = await mediaStore.get(files[i].key);
            if (stopped || !blob) return;
            if (video.src) URL.revokeObjectURL(video.src);
            video.src = URL.createObjectURL(blob);
            await video.play().catch(() => undefined);
        };
        video.onended = () => {
            const next = nextIndex(index, files.length, !!s.props.loop);
            if (next === null) return;
            index = next;
            void playAt(index);
        };
        const stop = (): void => {
            stopped = true;
            video.pause();
            if (video.src) URL.revokeObjectURL(video.src);
            video.removeAttribute('src');
            gain?.disconnect();
        };
        this.media.set(id, { el: video, key, gain, stop });
        await playAt(0);
    }

    /** «Браузер»: кадри зі сторінки поза екраном (BGRA) — у свій canvas, далі як звичайне зображення. */
    private async acquireBrowser(id: string, s: Source, key: string): Promise<void> {
        const api = window.gamecon.studio;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        const off = api.onBrowserFrame((f) => {
            if (f.id !== id) return;
            if (canvas.width !== f.width || canvas.height !== f.height) {
                canvas.width = f.width;
                canvas.height = f.height;
            }
            const img = ctx.createImageData(f.width, f.height);
            bgraToRgba(f.data, img.data);
            ctx.putImageData(img, 0, 0);
        });
        const stop = (): void => {
            off();
            void api.browserClose(id);
        };
        this.media.set(id, { el: canvas, key, stop });
        const ok = await api.browserOpen(id, s.props.url ?? '', s.props.pw ?? 800, s.props.ph ?? 600, s.props.css ?? '');
        if (!ok) {
            stop();
            this.media.delete(id);
        }
    }

    /** Реальний бітрейт відправлення в RTMP (кбіт/с), рахується по шматках MediaRecorder. */
    private countSent(bytes: number): void {
        const now = performance.now();
        if (!this.sentWindowAt) this.sentWindowAt = now;
        this.sentBytes += bytes;
        const span = now - this.sentWindowAt;
        if (span >= 2000) {
            this.stats.sendKbps = Math.round((this.sentBytes * 8) / span);
            this.sentBytes = 0;
            this.sentWindowAt = now;
        }
    }

    /** Гучність джерела «Медіа» без перезапуску. */
    setMediaVolume(s: Source): void {
        const g = this.media.get(s.id)?.gain;
        if (g) g.gain.value = s.props.volume ?? 1;
    }

    // ───────── Компонування ─────────

    private loop(now: number): void {
        this.frameNo++;
        this.updateGates(now);
        const { width, height } = this.canvas;
        const ctx = this.ctx;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, width, height);
        const t = this.previous ? Math.min(1, (now - this.transitionAt) / Math.max(1, this.running.duration)) : 1;
        if (this.previous && t < 1) {
            const f = transitionFrame(this.running.kind, t, width, this.running.cut);
            for (const [scene, part] of [[this.previous, f.from], [this.scene, f.to]] as const) {
                if (part.alpha <= 0) continue;
                ctx.save();
                ctx.globalAlpha = part.alpha;
                ctx.translate(part.x, 0);
                this.draw(scene, ctx);
                ctx.restore();
            }
            if (this.running.kind === 'stinger' && this.stingerVideo) ctx.drawImage(this.stingerVideo, 0, 0, width, height);
        } else {
            if (this.previous) {
                this.previous = null;
                this.syncMedia();
            }
            this.draw(this.scene, ctx);
        }
        if (this.config.studioMode) {
            const p = this.previewCtx;
            p.fillStyle = '#000';
            p.fillRect(0, 0, width, height);
            this.draw(this.previewScene, p);
        }
        if (this.config.vertical?.on) {
            const v = this.verticalCtx;
            v.fillStyle = '#000';
            v.fillRect(0, 0, this.verticalCanvas.width, this.verticalCanvas.height);
            this.draw(this.scene, v, true);
        }
        // Кадри, що загаялися понад 50 мс (ривок картинки у глядачів).
        if (this.lastFrameAt && now - this.lastFrameAt > 50) this.stats.lagFrames++;
        this.lastFrameAt = now;
        // FPS за останню секунду.
        this.fpsWindow.push(now);
        while (this.fpsWindow.length && now - this.fpsWindow[0] > 1000) this.fpsWindow.shift();
        this.stats.fps = this.fpsWindow.length;
        this.stats.frames++;
        this.frame = requestAnimationFrame(this.loop);
    }

    private panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
        ctx.fillStyle = 'rgba(18,20,26,0.82)';
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
    }

    /** Живі джерела: прогрес цілей і «Ставка ефіру» (без ефіру — підказка). */
    private drawLive(s: Source, ctx: CanvasRenderingContext2D): void {
        const font = s.props.font ?? 'Segoe UI';
        const accent = s.props.color ?? '#8fa6ff';
        const rows =
            s.kind === 'goals'
                ? this.overlay.goals.map((g) => ({ label: g.label, right: `${g.value} / ${g.target}`, pct: Math.min(1, g.value / Math.max(1, g.target)), done: g.done }))
                : (this.overlay.poll?.options ?? []).map((o) => {
                      const total = this.overlay.poll?.total ?? 0;
                      const pct = total ? o.votes / total : 0;
                      return { label: o.label, right: `${Math.round(pct * 100)}%`, pct, done: !this.overlay.poll?.open && this.overlay.poll?.winner === o.label };
                  });
        const title = s.kind === 'poll' ? this.overlay.poll?.question : null;
        ctx.save();
        ctx.textBaseline = 'middle';
        if (!rows.length) {
            if (!this.broadcastId) {
                // У превʼю до ефіру — рамка-підказка, у самому ефірі порожнє джерело не видно.
                this.panel(ctx, s.x, s.y, s.w, Math.min(s.h, 90), 18);
                ctx.fillStyle = 'rgba(255,255,255,0.6)';
                ctx.font = `500 26px "${font}", sans-serif`;
                ctx.textAlign = 'center';
                ctx.fillText(s.kind === 'goals' ? 'Цілі ефіру з’являться тут' : '«Ставка ефіру» з’явиться тут', s.x + s.w / 2, s.y + Math.min(s.h, 90) / 2, s.w - 24);
            }
            ctx.restore();
            return;
        }
        const head = title ? 56 : 0;
        const gap = 12;
        const rowH = Math.max(48, Math.min(96, (s.h - head - gap * (rows.length - 1)) / rows.length));
        const size = Math.round(rowH * 0.32);
        if (title) {
            this.panel(ctx, s.x, s.y, s.w, head - 8, 14);
            ctx.fillStyle = '#fff';
            ctx.font = `700 ${Math.round(head * 0.42)}px "${font}", sans-serif`;
            ctx.textAlign = 'left';
            ctx.fillText(title, s.x + 16, s.y + (head - 8) / 2, s.w - 32);
        }
        rows.forEach((r, i) => {
            const y = s.y + head + i * (rowH + gap);
            this.panel(ctx, s.x, y, s.w, rowH, 16);
            ctx.font = `600 ${size}px "${font}", sans-serif`;
            ctx.textAlign = 'left';
            ctx.fillStyle = '#fff';
            ctx.fillText(r.label, s.x + 18, y + rowH * 0.36, s.w * 0.6);
            ctx.textAlign = 'right';
            ctx.fillStyle = r.done ? '#4cc38a' : accent;
            ctx.fillText(r.right, s.x + s.w - 18, y + rowH * 0.36);
            const bx = s.x + 18;
            const bw = s.w - 36;
            const by = y + rowH * 0.66;
            const bh = Math.max(6, rowH * 0.12);
            ctx.fillStyle = 'rgba(255,255,255,0.14)';
            ctx.beginPath();
            ctx.roundRect(bx, by, bw, bh, bh / 2);
            ctx.fill();
            ctx.fillStyle = r.done ? '#4cc38a' : accent;
            ctx.beginPath();
            ctx.roundRect(bx, by, Math.max(bh, bw * r.pct), bh, bh / 2);
            ctx.fill();
        });
        ctx.restore();
    }

    /** Текстовий блок: тло, тінь, вирівнювання по центру (текст, таймер, лічильник). */
    /** Текст: scale — масштаб рамки (у 9:16 рамка менша); задовгий рядок зменшує шрифт, а не стискає літери. */
    private drawText(s: Source, text: string, ctx: CanvasRenderingContext2D, scale = 1): void {
        let size = (s.props.size ?? 64) * scale;
        if (s.props.background) {
            ctx.fillStyle = s.props.background;
            ctx.fillRect(s.x, s.y, s.w, s.h);
        }
        const font = (px: number): string => `${s.props.bold ? '700' : '500'} ${px}px "${s.props.font ?? 'Segoe UI'}", sans-serif`;
        ctx.font = font(size);
        const width = ctx.measureText(text).width;
        if (width > s.w && width > 0) {
            size = Math.max(8, (size * s.w) / width);
            ctx.font = font(size);
        }
        ctx.fillStyle = s.props.color ?? '#fff';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = size / 6;
        ctx.fillText(text, s.x + s.w / 2, s.y + s.h / 2, s.w);
        ctx.shadowBlur = 0;
    }

    /** Сцени, що зараз малюються (захист від кола при вкладенні). */
    private drawing: string[] = [];

    private draw(scene: Scene, ctx: CanvasRenderingContext2D, vertical = false): void {
        if (this.drawing.includes(scene.id) || this.drawing.length > 4) return;
        this.drawing.push(scene.id);
        try {
            this.drawScene(scene, ctx, vertical);
        } finally {
            this.drawing.pop();
        }
    }

    private drawScene(scene: Scene, ctx: CanvasRenderingContext2D, vertical: boolean): void {
        for (const src of scene.sources) {
            if (!src.visible || (vertical && src.v?.hidden)) continue;
            const s: Source = vertical ? { ...src, ...this.vrect(src) } : src;
            const angle = src.rotation ?? 0;
            if (!angle) {
                this.drawSource(src, s, ctx, vertical);
                continue;
            }
            // Поворот навколо центру джерела.
            ctx.save();
            ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
            ctx.rotate((angle * Math.PI) / 180);
            ctx.translate(-(s.x + s.w / 2), -(s.y + s.h / 2));
            this.drawSource(src, s, ctx, vertical);
            ctx.restore();
        }
    }

    private drawSource(src: Source, s: Source, ctx: CanvasRenderingContext2D, _vertical: boolean): void {
        if (s.kind === 'scene') {
            // Вкладена сцена: уся сцена в масштабі рамки джерела (як група в OBS).
            const inner = this.config.scenes.find((x) => x.id === s.props.scene);
            if (!inner) return;
            const { width, height } = this.config.output;
            ctx.save();
            ctx.beginPath();
            ctx.rect(s.x, s.y, s.w, s.h);
            ctx.clip();
            ctx.translate(s.x, s.y);
            ctx.scale(s.w / width, s.h / height);
            this.draw(inner, ctx);
            ctx.restore();
            return;
        }
        if (s.kind === 'color') {
            ctx.fillStyle = s.props.color ?? '#101420';
            ctx.fillRect(s.x, s.y, s.w, s.h);
            return;
        }
        if (s.kind === 'text' || s.kind === 'timer' || s.kind === 'counter') {
            const text = s.kind === 'timer' ? timerText(s.props, Date.now()) : s.kind === 'counter' ? counterText(s.props) : (s.props.text ?? '');
            this.drawText(s, text, ctx, src.h > 0 ? s.h / src.h : 1);
            return;
        }
        if (s.kind === 'goals' || s.kind === 'poll') {
            this.drawLive(s, ctx);
            return;
        }
        const m = this.media.get(src.id);
        if (!m) return;
        const el = m.el;
        const fullW = el instanceof HTMLVideoElement ? el.videoWidth : el instanceof HTMLCanvasElement ? el.width : el.naturalWidth;
        const fullH = el instanceof HTMLVideoElement ? el.videoHeight : el instanceof HTMLCanvasElement ? el.height : el.naturalHeight;
        if (!fullW || !fullH) return;
        const f = s.filters;
        const { sx, sy, sw, sh } = cropRect(fullW, fullH, f?.crop);
        const fit = s.props.fit ?? 'contain';
        const scale = fit === 'cover' ? Math.max(s.w / sw, s.h / sh) : Math.min(s.w / sw, s.h / sh);
        const dw = sw * scale;
        const dh = sh * scale;
        const lut = f?.lut ? this.lutFor(f.lut.key) : null;
        const image = f?.chroma?.on || lut || f?.bg ? this.processedOnce(src.id, el, sx, sy, sw, sh, dw, dh, f?.chroma?.on ? f.chroma : null, lut, f?.lut?.strength ?? 1, f?.bg ?? null) : null;
        ctx.save();
        ctx.beginPath();
        ctx.rect(s.x, s.y, s.w, s.h);
        ctx.clip();
        if (f?.mask && f.mask.shape !== 'none') {
            // Маска — по видимій частині картинки (з «вписати» вона менша за рамку джерела).
            const vw = Math.min(s.w, dw);
            const vh = Math.min(s.h, dh);
            const path = maskPath(f.mask.shape, s.x + (s.w - vw) / 2, s.y + (s.h - vh) / 2, vw, vh, f.mask.radius);
            if (path) ctx.clip(path);
        }
        ctx.filter = cssFilter(f);
        ctx.globalAlpha = typeof f?.opacity === 'number' ? Math.min(1, Math.max(0, f.opacity)) : 1;
        const dx = s.props.mirror ? s.w - (s.w - dw) / 2 - dw : s.x + (s.w - dw) / 2;
        if (s.props.mirror) {
            ctx.translate(s.x + s.w, 0);
            ctx.scale(-1, 1);
        }
        if (image) ctx.drawImage(image, dx, s.y + (s.h - dh) / 2, dw, dh);
        else ctx.drawImage(el, sx, sy, sw, sh, dx, s.y + (s.h - dh) / 2, dw, dh);
        ctx.restore();
    }

    /** Запечені LUT за ключем у сховищі (null — файл битий або зник; undefined — ще вантажиться). */
    private luts = new Map<string, Uint8Array | null | undefined>();

    private lutFor(key: string): Uint8Array | null {
        if (!this.luts.has(key)) {
            this.luts.set(key, undefined);
            void mediaStore
                .get(key)
                .then(async (blob) => {
                    const lut = blob ? parseCube(await blob.text()) : null;
                    this.luts.set(key, lut ? bakeLut(lut) : null);
                })
                .catch(() => this.luts.set(key, null));
        }
        return this.luts.get(key) ?? null;
    }

    /** Номер кадру: обробка джерела рахується раз на кадр і ділиться між 16:9, 9:16 і прев'ю студії. */
    private frameNo = 0;
    private processedAt = new Map<string, { frame: number; canvas: HTMLCanvasElement | null }>();

    private processedOnce(id: string, ...args: Parameters<StudioEngine['processed']> extends [string, ...infer R] ? R : never): HTMLCanvasElement | null {
        const hit = this.processedAt.get(id);
        if (hit && hit.frame === this.frameNo) return hit.canvas;
        const canvas = this.processed(id, ...args);
        this.processedAt.set(id, { frame: this.frameNo, canvas });
        return canvas;
    }

    /**
     * Піксельні фільтри (LUT, хромакей): обрізаний кадр — на робоче полотно (не більше 960 px завширшки,
     * щоб не їсти процесор), спершу колір за LUT, далі фон стає прозорим; полотно малюється як звичайне джерело.
     */
    private processed(
        id: string,
        el: CanvasImageSource,
        sx: number,
        sy: number,
        sw: number,
        sh: number,
        dw: number,
        dh: number,
        chroma: NonNullable<VideoFilters['chroma']> | null,
        lut: Uint8Array | null,
        strength: number,
        bg: VideoFilters['bg'] | null = null,
    ): HTMLCanvasElement | null {
        const k = Math.min(1, 960 / Math.max(1, dw));
        const w = Math.max(1, Math.round(dw * k));
        const h = Math.max(1, Math.round(dh * k));
        let canvas = this.keyCanvases.get(id);
        if (!canvas) {
            canvas = document.createElement('canvas');
            this.keyCanvases.set(id, canvas);
        }
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const kctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!kctx) return null;
        kctx.clearRect(0, 0, w, h);
        kctx.drawImage(el, sx, sy, sw, sh, 0, 0, w, h);
        const img = kctx.getImageData(0, 0, w, h);
        if (lut) applyLut(img.data, lut, strength);
        if (chroma) chromaKey(img.data, hexRgb(chroma.color), chroma.similarity, chroma.smoothness);
        kctx.putImageData(img, 0, 0);
        if (bg) this.applyBackground(id, canvas, bg);
        return canvas;
    }

    /** Робочі полотна ШІ-фону для кожного джерела: маска, вхід моделі, копія кадру, людина. */
    private bgCanvases = new Map<string, { mask: HTMLCanvasElement; input: HTMLCanvasElement; full: HTMLCanvasElement; person: HTMLCanvasElement }>();

    /** ШІ-фон: людина лишається, фон — розмитий або прозорий. Поки модель вантажиться — кадр як є. */
    private applyBackground(id: string, canvas: HTMLCanvasElement, bg: NonNullable<VideoFilters['bg']>): void {
        let c = this.bgCanvases.get(id);
        if (!c) {
            const make = (): HTMLCanvasElement => document.createElement('canvas');
            c = { mask: make(), input: make(), full: make(), person: make() };
            this.bgCanvases.set(id, c);
        }
        if (!personMask(canvas, c.mask, c.input)) return;
        const { width: w, height: h } = canvas;
        for (const x of [c.full, c.person]) {
            if (x.width !== w) x.width = w;
            if (x.height !== h) x.height = h;
        }
        const full = c.full.getContext('2d');
        const person = c.person.getContext('2d');
        const out = canvas.getContext('2d');
        if (!full || !person || !out) return;
        full.clearRect(0, 0, w, h);
        full.drawImage(canvas, 0, 0);
        person.clearRect(0, 0, w, h);
        person.globalCompositeOperation = 'source-over';
        person.drawImage(canvas, 0, 0);
        person.globalCompositeOperation = 'destination-in';
        person.drawImage(c.mask, 0, 0, w, h);
        person.globalCompositeOperation = 'source-over';
        out.clearRect(0, 0, w, h);
        if (bg.mode === 'blur') {
            out.filter = `blur(${Math.max(2, Math.min(40, bg.blur))}px)`;
            out.drawImage(c.full, 0, 0);
            out.filter = 'none';
        }
        out.drawImage(c.person, 0, 0);
    }

    // ───────── Звук ─────────

    async startAudio(): Promise<void> {
        this.micStream?.getTracks().forEach((t) => t.stop());
        this.deskStream?.getTracks().forEach((t) => t.stop());
        this.micStream = this.deskStream = null;
        const { mic, desktop } = this.config;
        if (mic.enabled) {
            try {
                const rnnoise = mic.fx?.noise !== false && mic.fx?.noiseLevel === 'rnnoise';
                this.micStream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: mic.deviceId ? { exact: mic.deviceId } : undefined, echoCancellation: true, noiseSuppression: mic.fx?.noise !== false && !rnnoise, autoGainControl: false }, video: false });
                const source = this.audio.createMediaStreamSource(this.micStream);
                this.rnnoise?.destroy();
                this.rnnoise = null;
                const node = rnnoise ? await this.rnnoiseNode().catch(() => null) : null;
                if (node) {
                    this.rnnoise = node;
                    source.connect(node).connect(this.fx.mic.input);
                } else source.connect(this.fx.mic.input);
            } catch {
                this.micStream = null;
            }
        }
        if (desktop.enabled) {
            try {
                // Звук системи (loopback Windows): Chromium вимагає разом із відео — відео одразу зупиняємо.
                const both = await navigator.mediaDevices.getUserMedia({
                    audio: { mandatory: { chromeMediaSource: 'desktop' } } as unknown as MediaTrackConstraints,
                    video: { mandatory: { chromeMediaSource: 'desktop' } } as unknown as MediaTrackConstraints,
                });
                both.getVideoTracks().forEach((t) => t.stop());
                this.deskStream = new MediaStream(both.getAudioTracks());
                if (this.deskStream.getAudioTracks().length) this.audio.createMediaStreamSource(this.deskStream).connect(this.fx.desktop.input);
            } catch {
                this.deskStream = null;
            }
        }
        void this.audio.resume();
    }

    /** RNNoise для мікрофона: WASM вантажиться раз, worklet — у контекст студії (48 кГц). */
    private rnnoise: RnnoiseWorkletNode | null = null;
    private rnnoiseReady: Promise<ArrayBuffer> | null = null;

    private async rnnoiseNode(): Promise<RnnoiseWorkletNode> {
        if (!this.rnnoiseReady) {
            this.rnnoiseReady = Promise.all([loadRnnoise({ url: rnnoiseWasmPath, simdUrl: rnnoiseSimdWasmPath }), this.audio.audioWorklet.addModule(rnnoiseWorkletPath)]).then(([wasm]) => wasm);
            this.rnnoiseReady.catch(() => (this.rnnoiseReady = null));
        }
        return new RnnoiseWorkletNode(this.audio, { wasmBinary: await this.rnnoiseReady, maxChannels: 1 });
    }

    applyAudio(): void {
        const { mic, desktop } = this.config;
        this.micGain.gain.value = mic.muted ? 0 : mic.gain;
        this.deskGain.gain.value = desktop.muted || this.programs.channels.size ? 0 : desktop.gain;
        this.monitor.mic.gain.value = mic.monitor ? 1 : 0;
        this.monitor.desktop.gain.value = desktop.monitor ? 1 : 0;
        for (const ch of ['mic', 'desktop'] as const) {
            const chain = this.fx[ch];
            const p = fxParams(this.config[ch].fx);
            chain.delay.delayTime.value = p.delay;
            chain.eq.forEach((f, i) => (f.gain.value = p.eq[i]));
            chain.comp.threshold.value = p.comp.threshold;
            chain.comp.ratio.value = p.comp.ratio;
            chain.limiter.threshold.value = p.limiter.threshold;
            chain.limiter.ratio.value = p.limiter.ratio;
            if (!p.gate.on) chain.gate.gain.value = 1;
        }
    }

    private fxChain(out: GainNode): FxChain {
        const a = this.audio;
        const input = a.createGain();
        const delay = a.createDelay(1);
        delay.delayTime.value = 0;
        const eq = (
            [
                ['lowshelf', 120],
                ['peaking', 1000],
                ['highshelf', 6000],
            ] as const
        ).map(([type, freq]) => {
            const f = a.createBiquadFilter();
            f.type = type;
            f.frequency.value = freq;
            f.gain.value = 0;
            return f;
        });
        const comp = a.createDynamicsCompressor();
        const limiter = a.createDynamicsCompressor();
        limiter.attack.value = 0.002;
        limiter.release.value = 0.1;
        limiter.knee.value = 0;
        const gate = a.createGain();
        // Gate слухає сигнал до себе (після компресора) — аналізатор не йде у вихід.
        const sense = a.createAnalyser();
        sense.fftSize = 1024;
        input.connect(delay);
        let node: AudioNode = delay;
        for (const f of eq) node = node.connect(f);
        node.connect(comp).connect(limiter).connect(gate).connect(out);
        limiter.connect(sense);
        return { input, delay, eq, comp, limiter, gate, sense, buf: new Float32Array(new ArrayBuffer(sense.fftSize * 4)), state: { open: true, loudAt: 0 } };
    }

    /** Noise gate: раз на кадр міряємо гучність і плавно відкриваємо/закриваємо (атака 5 мс, спад 50 мс). */
    private updateGates(now: number): void {
        for (const ch of ['mic', 'desktop'] as const) {
            const g = this.config[ch].fx?.gate;
            if (!g?.on) continue;
            const chain = this.fx[ch];
            chain.sense.getFloatTimeDomainData(chain.buf);
            const next = gateStep(chain.state, rmsDb(chain.buf), g.threshold, now);
            if (next.open !== chain.state.open) chain.gate.gain.setTargetAtTime(next.open ? 1 : 0, this.audio.currentTime, next.open ? 0.005 : 0.05);
            chain.state = next;
        }
    }

    /** Рівень каналу 0..1 (для індикатора). */
    level(channel: 'mic' | 'desktop'): number {
        const m = this.meters[channel];
        m.analyser.getByteTimeDomainData(m.data);
        let peak = 0;
        for (const v of m.data) peak = Math.max(peak, Math.abs(v - 128));
        return Math.min(1, peak / 100);
    }

    // ───────── Виходи ─────────

    output(): MediaStream {
        const video = this.canvas.captureStream(this.config.output.fps);
        return new MediaStream([...video.getVideoTracks(), ...this.mix.stream.getAudioTracks()]);
    }

    get live(): boolean {
        return this.broadcastId !== null;
    }
    get recording(): boolean {
        return this.recSession !== null;
    }
    /** Номер поточної частини запису (з нарізкою). */
    get recordPart(): number {
        return this.recPart;
    }
    get recordingVertical(): boolean {
        return this.vRecorder !== null;
    }

    /** Окремий запис вертикалі 9:16 (той самий звук) — для Shorts, TikTok і вертикальних «Моментів». */
    startVerticalRecording(): void {
        if (this.vRecorder) return;
        if (!this.config.vertical?.on) throw new Error('Увімкніть вихід 9:16.');
        void this.audio.resume();
        this.vChunks = [];
        const stream = new MediaStream([...this.verticalCanvas.captureStream(this.config.output.fps).getVideoTracks(), ...this.mix.stream.getAudioTracks()]);
        const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: this.config.output.bitrate * 1000 });
        rec.ondataavailable = (e) => e.data.size && this.vChunks.push(e.data);
        rec.start(1000);
        this.vRecorder = rec;
        this.onChange();
    }

    async stopVerticalRecording(): Promise<string | null> {
        const rec = this.vRecorder;
        if (!rec) return null;
        await new Promise<void>((resolve) => {
            rec.onstop = () => resolve();
            rec.stop();
        });
        this.vRecorder = null;
        this.onChange();
        const blob = new Blob(this.vChunks, { type: 'video/webm' });
        const name = `GameCon 9x16 ${new Date().toLocaleString('uk-UA').replace(/[/:]/g, '-')}.webm`;
        return window.gamecon.studio.save(await blob.arrayBuffer(), name);
    }

    get rtmp(): boolean {
        return this.rtmpRecorder !== null || this.rtmpVertical !== null;
    }

    /** Ефір у LiveCast: створити трансляцію, отримати токен LiveKit і опублікувати полотно й мікс. */
    /** record — «Записувати»: сервер пише ефір у сховище (LiveKit Egress), запис з’явиться у вкладці «Записи». */
    async goLive(title: string, category: string | null, record = false): Promise<void> {
        const created = await api<{ broadcast: { id: number } }>('POST', '/api/v1/site/livecast', { title, category, record });
        await this.publish(created.broadcast.id);
        await this.reportRestream();
    }

    /** Спільний ефір: прийняти запрошення друга й транслювати полотно студії в його ефір. */
    async joinCostream(id: number): Promise<void> {
        await api('POST', `/api/v1/site/livecast/${id}/costream/accept`);
        this.cohostOf = id;
        try {
            await this.publish(id);
        } catch (e) {
            this.cohostOf = null;
            await api('DELETE', `/api/v1/site/livecast/${id}/costream`).catch(() => undefined);
            throw e;
        }
    }

    private async publish(id: number): Promise<void> {
        const join = await api<{ url: string; token: string }>('POST', `/api/v1/site/livecast/${id}/join`);
        // Dynacast: шар, який ніхто не дивиться, не кодується — студія не вантажить ПК даремно.
        const room = new Room({ adaptiveStream: false, dynacast: true });
        await room.connect(join.url, join.token);
        const stream = this.output();
        const [video] = stream.getVideoTracks();
        const [audio] = stream.getAudioTracks();
        const spare = spareLayers(this.config.output.height, this.config.output.bitrate);
        await room.localParticipant.publishTrack(video, {
            source: Track.Source.Camera,
            name: 'studio',
            simulcast: spare.length > 0,
            videoSimulcastLayers: spare.map((l) => new VideoPreset(l.width, l.height, l.kbps * 1000, 30)),
            videoEncoding: { maxBitrate: this.config.output.bitrate * 1000, maxFramerate: this.config.output.fps },
        });
        // Копія доріжки: після виходу LiveKit зупиняє своє, а мікс потрібен запису й наступному ефіру.
        if (audio) await room.localParticipant.publishTrack(audio.clone(), { source: Track.Source.Microphone, name: 'mix', dtx: false, red: true });
        // Ведучий завершив ефір — співведучий виходить сам. Зник інтернет — повертаємось у той самий ефір.
        room.on(RoomEvent.Disconnected, (reason) => {
            if (this.room !== room) return;
            if (isFinal(reason)) void this.endLive();
            else void this.returnLive(id);
        });
        room.on(RoomEvent.Reconnecting, () => this.room === room && this.setLink('lost'));
        room.on(RoomEvent.Reconnected, () => this.room === room && this.setLink('ok'));
        room.on(RoomEvent.ConnectionQualityChanged, (quality, who) => {
            if (this.room === room && who === room.localParticipant && this.link !== 'lost') this.setLink(quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost ? 'weak' : 'ok');
        });
        this.room = room;
        this.link = 'ok';
        const back = this.broadcastId === id;
        this.broadcastId = id;
        if (back) return this.onChange();
        // Режим стримера в усіх вікнах програми вмикається з початком ефіру.
        window.gamecon.sync.emit('streamer-check');
        this.stats.startedAt = Date.now();
        this.onChange();
    }

    /** Зв’язок з ефіром: weak — канал не тягне бітрейт, lost — повертаємось. */
    link: 'ok' | 'weak' | 'lost' = 'ok';
    private setLink(link: 'ok' | 'weak' | 'lost'): void {
        if (this.link === link) return;
        this.link = link;
        this.onChange();
    }

    /** Обрив довший, ніж LiveKit чекає сам: ефір на сайті ще живий, заходимо в нього знову. */
    private async returnLive(id: number): Promise<void> {
        this.room = null;
        this.setLink('lost');
        const result = await comeBack(
            async () => {
                const s = await api<{ broadcast: { status: string } }>('GET', `/api/v1/site/livecast/${id}/state`);
                if (s.broadcast.status !== 'live') return 'ended';
                if (this.broadcastId === id) await this.publish(id);
                return 'done';
            },
            () => this.broadcastId === id && this.room === null,
        );
        if (this.broadcastId === id && (result === 'ended' || result === 'failed')) await this.endLive();
        else if (this.broadcastId !== id && result === 'done') await (this.room as Room | null)?.disconnect();
    }

    /** Ведучий завершує ефір для всіх; співведучий лише виходить зі спільного ефіру. */
    async endLive(): Promise<void> {
        const id = this.broadcastId;
        const cohost = this.cohostOf;
        const room = this.room;
        this.room = null;
        this.broadcastId = null;
        this.cohostOf = null;
        this.link = 'ok';
        await room?.disconnect();
        if (id && cohost) await api('DELETE', `/api/v1/site/livecast/${id}/costream`).catch(() => undefined);
        else if (id) await api('POST', `/api/v1/site/livecast/${id}/end`).catch(() => undefined);
        window.gamecon.sync.emit('streamer-check');
        this.onChange();
    }

    /**
     * Запис потоком на диск: відео з міксом + (за бажанням) окремі доріжки мікрофона, звуку ПК і медіа.
     * Після зупинки Main складає MKV/MP4. З нарізкою нова частина стартує до закриття старої — без пропуску.
     */
    async startRecording(): Promise<void> {
        if (this.programs.busy) throw new Error('Дочекайтеся підключення програми.');
        if (this.recSession || this.recBusy) return;
        this.recBusy = true;
        void this.audio.resume();
        this.recPart = 0;
        this.recStarted = Date.now();
        this.recordNote = null;
        try {
            this.recSession = await this.openPart();
        } finally {
            this.recBusy = false;
        }
        if (recordingOf(this.config.recording).splitMin > 0) this.recTimer = window.setInterval(() => void this.rollover(), 10_000);
        this.onChange();
    }

    async stopRecording(): Promise<string | null> {
        const cur = this.recSession;
        if (!cur) return null;
        window.clearInterval(this.recTimer);
        this.recSession = null;
        this.recordNote = 'Зберігаємо запис…';
        this.onChange();
        const res = await this.closePart(cur);
        this.recordNote = res.message ?? null;
        this.onChange();
        return res.path;
    }

    private async openPart(): Promise<RecPart> {
        const cfg = recordingOf(this.config.recording);
        // Фіксуємо порядок і назви для цієї частини, включно з нарізкою.
        const tracks = cfg.tracks ? [
            ...TRACKS.map((t) => ({ label: t.label, stream: this.trackDest[t.id].stream })),
            ...Array.from(this.programs.channels.values(), (c) => ({ label: c.app.name, stream: c.track.stream })),
        ] : [];
        const id = await window.gamecon.studio.recOpen(tracks.length);
        const part: RecPart = { id, titles: tracks.map((t) => t.label), recorders: [], chain: Promise.resolve(), startedAt: Date.now(), no: ++this.recPart };
        const streams = [this.output(), ...tracks.map((t) => t.stream)];
        part.recorders = streams.map((stream, i) => {
            const rec = new MediaRecorder(
                stream,
                i === 0 ? { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: this.config.output.bitrate * 1000 } : { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160_000 },
            );
            rec.ondataavailable = (e) => {
                if (!e.data.size) return;
                const data = e.data;
                part.chain = part.chain.then(async () => window.gamecon.studio.recChunk(id, i, await data.arrayBuffer()));
            };
            return rec;
        });
        part.recorders.forEach((r) => r.start(1000));
        return part;
    }

    private async closePart(part: RecPart): Promise<{ ok: boolean; path: string | null; message?: string }> {
        await Promise.all(
            part.recorders.map(
                (r) =>
                    new Promise<void>((resolve) => {
                        if (r.state === 'inactive') return resolve();
                        r.onstop = () => resolve();
                        r.stop();
                    }),
            ),
        );
        await part.chain;
        const cfg = recordingOf(this.config.recording);
        return window.gamecon.studio.recClose(part.id, {
            format: cfg.format,
            titles: part.titles,
            startedAt: this.recStarted,
            part: this.recPart > 1 || cfg.splitMin > 0 ? part.no : 1,
            folder: cfg.folder,
        });
    }

    /** Нарізка: настав час — відкриваємо нову частину, стару закриваємо у фоні. */
    private async rollover(): Promise<void> {
        const cur = this.recSession;
        if (!cur || this.recBusy || !splitDue(cur.startedAt, Date.now(), recordingOf(this.config.recording).splitMin)) return;
        this.recBusy = true;
        try {
            const next = await this.openPart();
            if (this.recSession !== cur) {
                void this.closePart(next);
                return;
            }
            this.recSession = next;
        } finally {
            this.recBusy = false;
        }
        this.onChange();
        const res = await this.closePart(cur);
        this.recordNote = res.ok ? `Частину ${cur.no} збережено: ${res.path}` : (res.message ?? null);
        this.onChange();
    }

    // ───────── Буфер повтору ─────────

    /** Підсумок останнього збереження повтору (показуємо під кнопкою). */
    replayNote: string | null = null;

    get replaying(): boolean {
        return this.replayBuf !== null;
    }

    /**
     * Безперервний запис виходу студії шматками по REPLAY_SEGMENT_MS: кожен шматок — окремий MediaRecorder
     * (самостійний webm), тож Main склеїть потрібні без перекодування. Тримаємо стільки, щоб завжди вистачало на seconds.
     */
    startReplay(): void {
        if (this.replayBuf) return;
        // Без «живого» звуку MediaRecorder не віддає шматків: будимо AudioContext (клік — жест користувача).
        void this.audio.resume();
        const buf: NonNullable<StudioEngine['replayBuf']> = { recorder: null, parts: [], current: null, timer: 0 };
        this.replayBuf = buf;
        const stream = this.output();
        const next = (): void => {
            if (this.replayBuf !== buf) return;
            const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: this.config.output.bitrate * 1000 });
            const part = { start: Date.now(), chunks: [] as Blob[] };
            rec.ondataavailable = (e) => e.data.size && part.chunks.push(e.data);
            rec.onstop = () => {
                const keep = replayKeep(this.config.replay?.seconds ?? 30, REPLAY_SEGMENT_MS);
                buf.parts = [...buf.parts, { start: part.start, end: Date.now(), blob: new Blob(part.chunks, { type: 'video/webm' }) }].slice(-keep);
            };
            rec.start(1000);
            buf.recorder = rec;
            buf.current = part;
            buf.timer = window.setTimeout(() => {
                rec.stop();
                next();
            }, REPLAY_SEGMENT_MS);
        };
        next();
        this.onChange();
    }

    stopReplay(): void {
        const buf = this.replayBuf;
        if (!buf) return;
        this.replayBuf = null;
        window.clearTimeout(buf.timer);
        if (buf.recorder && buf.recorder.state !== 'inactive') buf.recorder.stop();
        this.onChange();
    }

    /** Зберегти останні seconds секунд: файл у «Відео/GameCon» і кліп у «Моменти» (назва — активна сцена). */
    async saveReplay(): Promise<void> {
        const buf = this.replayBuf;
        if (!buf) throw new Error('Увімкніть буфер повтору.');
        const all = [...buf.parts];
        // Поточний шматок віддаємо як є, не зупиняючи запис.
        if (buf.current?.chunks.length) all.push({ start: buf.current.start, end: Date.now(), blob: new Blob(buf.current.chunks, { type: 'video/webm' }) });
        if (!all.length) throw new Error('Буфер ще порожній — зачекайте кілька секунд.');
        this.replayNote = 'Зберігаємо повтор…';
        this.onChange();
        const segments = await Promise.all(all.map(async (p) => ({ start: p.start, end: p.end, data: await p.blob.arrayBuffer() })));
        const scene = this.config.scenes.find((x) => x.id === this.config.active)?.name ?? '';
        const res = await window.gamecon.studio.replay(segments, this.config.replay?.seconds ?? 30, scene ? `Повтор · ${scene}` : '');
        this.replayNote = res.moment ? 'Повтор у «Моментах» і в «Відео/GameCon».' : res.path ? `Повтор збережено: ${res.path}` : null;
        this.onChange();
        if (!res.ok) throw new Error(res.message ?? 'Повтор не збережено.');
    }

    /** Увімкнені адреси рестріму. */
    get destinations(): Destination[] {
        return this.config.restream.filter((d) => d.enabled && rtmpTarget(d));
    }

    /**
     * Рестрім (Twitch, YouTube, Kick, Facebook, свій сервер) — один ефір на всі увімкнені адреси:
     * шматки webm ідуть у ffmpeg у Main, той розсилає їх tee-муксером.
     */
    async startRtmp(): Promise<void> {
        const { main, vertical } = splitTargets(this.config.restream);
        if (main.length + vertical.length === 0) throw new Error('Додайте хоча б одну адресу трансляції.');
        if (vertical.length && !this.config.vertical?.on) throw new Error('Для адрес «9:16» увімкніть «Вихід 9:16 (вертикаль)».');
        const codec = { encoder: this.config.encoder?.id, preset: this.config.encoder?.preset };
        const { bitrate, fps } = this.config.output;
        const lanes: { lane: 'main' | 'vertical'; targets: string[]; stream: () => MediaStream }[] = [
            { lane: 'main', targets: main, stream: () => this.output() },
            { lane: 'vertical', targets: vertical, stream: () => new MediaStream([...this.verticalCanvas.captureStream(fps).getVideoTracks(), ...this.mix.stream.getAudioTracks()]) },
        ];
        for (const l of lanes.filter((x) => x.targets.length)) {
            const res = await window.gamecon.studio.rtmpStart(l.targets, bitrate, fps, codec, l.lane);
            if (!res.ok) {
                await this.stopRtmp();
                throw new Error(res.message ?? 'Не вдалося почати трансляцію.');
            }
            const recorder = new MediaRecorder(l.stream(), { mimeType: 'video/webm;codecs=h264,opus', videoBitsPerSecond: bitrate * 1000 });
            recorder.ondataavailable = async (e) => {
                if (!e.data.size) return;
                this.countSent(e.data.size);
                window.gamecon.studio.rtmpChunk(await e.data.arrayBuffer(), l.lane);
            };
            recorder.start(500);
            if (l.lane === 'main') this.rtmpRecorder = recorder;
            else this.rtmpVertical = recorder;
        }
        if (!this.stats.startedAt) this.stats.startedAt = Date.now();
        await this.reportRestream();
        this.onChange();
    }

    async stopRtmp(): Promise<void> {
        this.rtmpRecorder?.stop();
        this.rtmpVertical?.stop();
        this.rtmpRecorder = this.rtmpVertical = null;
        this.stats.sendKbps = null;
        this.sentBytes = 0;
        this.sentWindowAt = 0;
        await window.gamecon.studio.rtmpStop('main');
        await window.gamecon.studio.rtmpStop('vertical');
        await this.reportRestream();
        this.onChange();
    }

    /** Глядачам GameCon показуємо, де ще йде ефір (лише назви платформ, без адрес і ключів). */
    private async reportRestream(): Promise<void> {
        if (!this.broadcastId || this.cohostOf) return;
        const platforms = this.rtmp ? [...new Set(this.destinations.map((d) => d.platform))] : [];
        await api('PUT', `/api/v1/site/livecast/${this.broadcastId}/restream`, { platforms }).catch(() => undefined);
    }

    /** Відео стінгера (Blob з IndexedDB або щойно обраний файл); його звук іде в ефір, не в колонки. */
    setStinger(blob: Blob | null): void {
        if (this.stingerVideo) {
            this.stingerVideo.pause();
            URL.revokeObjectURL(this.stingerVideo.src);
            this.stingerVideo = null;
        }
        if (!blob) return;
        const video = document.createElement('video');
        video.src = URL.createObjectURL(blob);
        video.preload = 'auto';
        video.playsInline = true;
        try {
            this.audio.createMediaElementSource(video).connect(this.mix);
        } catch {
            video.muted = true;
        }
        video.load();
        this.stingerVideo = video;
    }

    /** Тривалість стінгера, мс (0 — ще не завантажено). */
    get stingerLength(): number {
        const d = this.stingerVideo?.duration;
        return d && Number.isFinite(d) ? Math.round(d * 1000) : 0;
    }

    dispose(): void {
        this.programs.dispose();
        this.rnnoise?.destroy();
        if (this.recSession) void this.stopRecording();
        this.stopReplay();
        this.setStinger(null);
        cancelAnimationFrame(this.frame);
        window.clearInterval(this.liveTimer);
        for (const m of this.media.values()) {
            m.stream?.getTracks().forEach((t) => t.stop());
            m.stop?.();
        }
        this.micStream?.getTracks().forEach((t) => t.stop());
        this.deskStream?.getTracks().forEach((t) => t.stop());
        void this.audio.close();
    }
}
