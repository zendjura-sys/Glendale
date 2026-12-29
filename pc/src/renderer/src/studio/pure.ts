/** Чиста логіка студії без DOM — таймери, лічильники й переходи (покрита тестами). */

export type TimerMode = 'down' | 'up' | 'clock';
export type TransitionKind = 'fade' | 'slide' | 'swipe' | 'cut' | 'stinger';

export const TRANSITIONS: Record<TransitionKind, string> = {
    fade: 'Затемнення',
    slide: 'Зсув',
    swipe: 'Виїзд',
    cut: 'Зріз',
    stinger: 'Стінгер (своє відео)',
};

/** Стан таймера: скільки триває (s), коли запущено (ms) і де зупинено (ms). */
export type TimerState = { mode?: TimerMode; duration?: number; startedAt?: number | null; pausedAt?: number | null };

/** Секунди на табло: зворотний відлік не йде нижче нуля; не запущений — показує початок. */
export function timerSeconds(t: TimerState, now: number): number {
    const mode = t.mode ?? 'down';
    if (mode === 'clock') {
        const d = new Date(now);
        return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    }
    const duration = Math.max(0, t.duration ?? 300);
    const passed = t.startedAt != null ? Math.max(0, ((t.pausedAt ?? now) - t.startedAt) / 1000) : 0;
    return mode === 'down' ? Math.max(0, Math.ceil(duration - passed)) : Math.floor(passed);
}

/** 75 → «1:15», 3725 → «1:02:05». Годинник завжди з годинами. */
export function formatClock(seconds: number, hours = false): string {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    const pad = (n: number): string => String(n).padStart(2, '0');
    return h > 0 || hours ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Підпис джерела: {t} — час, {n} — число; без мітки — саме значення. */
export function fillTemplate(template: string | undefined, value: string, key: 't' | 'n'): string {
    const tpl = template?.trim() ? template : `{${key}}`;
    return tpl.includes(`{${key}}`) ? tpl.split(`{${key}}`).join(value) : `${tpl} ${value}`;
}

export function timerText(t: TimerState & { text?: string }, now: number): string {
    const mode = t.mode ?? 'down';
    return fillTemplate(t.text, formatClock(timerSeconds(t, now), mode === 'clock'), 't');
}

export function counterText(c: { value?: number; text?: string }): string {
    return fillTemplate(c.text, String(c.value ?? 0), 'n');
}

/** Пуск / пауза таймера; повторний пуск після паузи продовжує з того ж місця. */
export function toggleTimer(t: TimerState, now: number): TimerState {
    if (t.startedAt == null) return { ...t, startedAt: now, pausedAt: null };
    if (t.pausedAt != null) return { ...t, startedAt: t.startedAt + (now - t.pausedAt), pausedAt: null };
    return { ...t, pausedAt: now };
}

export function resetTimer(t: TimerState): TimerState {
    return { ...t, startedAt: null, pausedAt: null };
}

export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Кадр переходу: зсув по X (у пікселях полотна) і прозорість старої й нової сцени. */
export function transitionFrame(kind: TransitionKind, t: number, width: number, cut = 0.5): { from: { x: number; alpha: number }; to: { x: number; alpha: number } } {
    const p = easeInOut(Math.min(1, Math.max(0, t)));
    switch (kind) {
        // Стінгер: відео поверх, а сцена змінюється миттєво в точці зрізу (коли відео закриває екран).
        case 'stinger':
            return t < cut ? { from: { x: 0, alpha: 1 }, to: { x: 0, alpha: 0 } } : { from: { x: 0, alpha: 0 }, to: { x: 0, alpha: 1 } };
        case 'cut':
            return { from: { x: 0, alpha: 0 }, to: { x: 0, alpha: 1 } };
        case 'slide':
            return { from: { x: -p * width, alpha: 1 }, to: { x: (1 - p) * width, alpha: 1 } };
        case 'swipe':
            return { from: { x: 0, alpha: 1 }, to: { x: (1 - p) * width, alpha: 1 } };
        default:
            return { from: { x: 0, alpha: 1 }, to: { x: 0, alpha: p } };
    }
}

/** Автоперемикач сцен: правила за назвою гри, потім «гра у фокусі» / «без гри». */
export type AutoSwitch = { enabled: boolean; game: string; idle: string; rules: { match: string; scene: string }[] };

/**
 * Яку сцену поставити для гри у фокусі (null — нічого не змінювати).
 * Правила перевіряються по черзі (частина назви, без регістру); сцени, яких уже немає, пропускаються.
 */
export function autoScene(auto: AutoSwitch | undefined, game: string | null, sceneIds: string[]): string | null {
    if (!auto?.enabled) return null;
    const exists = (id: string): boolean => id !== '' && sceneIds.includes(id);
    if (game !== null) {
        const title = game.toLocaleLowerCase();
        const rule = auto.rules.find((r) => r.match.trim() !== '' && title.includes(r.match.trim().toLocaleLowerCase()) && exists(r.scene));
        if (rule) return rule.scene;
        return exists(auto.game) ? auto.game : null;
    }
    return exists(auto.idle) ? auto.idle : null;
}

/** Перехід для сцени: свій (якщо задано), інакше загальний. Стінгер без відео — затемнення. */
export function resolveTransition(
    global: { kind?: TransitionKind; duration: number },
    scene: { transitionKind?: TransitionKind; transitionMs?: number } | undefined,
    stingerReady: boolean,
): { kind: TransitionKind; duration: number } {
    const kind = scene?.transitionKind ?? global.kind ?? 'fade';
    const duration = scene?.transitionKind && scene.transitionMs != null ? scene.transitionMs : global.duration;
    if (kind === 'stinger' && !stingerReady) return { kind: 'fade', duration };
    return { kind, duration };
}

/** Плейлист джерела «Медіа»: наступний файл після кінця (null — зупинитись на останньому кадрі). */
export function nextIndex(current: number, count: number, loop: boolean): number | null {
    if (count <= 0) return null;
    if (current + 1 < count) return current + 1;
    return loop ? 0 : null;
}

/** Кадр Electron (BGRA) → ImageData (RGBA). */
export function bgraToRgba(src: Uint8Array, dst: Uint8ClampedArray): void {
    const n = Math.min(src.length, dst.length);
    for (let i = 0; i + 3 < n; i += 4) {
        dst[i] = src[i + 2];
        dst[i + 1] = src[i + 1];
        dst[i + 2] = src[i];
        dst[i + 3] = src[i + 3];
    }
}

/** Рядок прогресу ffmpeg (`frame= … bitrate=2500.0kbits/s … drop=3 speed=0.98x`). */
export type FfmpegProgress = { drop: number | null; dup: number | null; speed: number | null; kbps: number | null };

export function parseFfmpegProgress(line: string): FfmpegProgress | null {
    if (!/frame=\s*\d+/.test(line)) return null;
    const num = (re: RegExp): number | null => {
        const m = re.exec(line);
        return m ? Number(m[1]) : null;
    };
    return { drop: num(/drop=\s*(\d+)/), dup: num(/dup=\s*(\d+)/), speed: num(/speed=\s*([\d.]+)x/), kbps: num(/bitrate=\s*([\d.]+)kbits\/s/) };
}

/** Стан ефіру для панелі статистики. */
export type StudioHealth = {
    fps: number;
    targetFps: number;
    lagFrames: number;
    cpu: number | null;
    diskFreeGb: number | null;
    recording: boolean;
    streaming: boolean;
    sendKbps: number | null;
    targetKbps: number;
    ffmpeg: FfmpegProgress | null;
};

/** Попередження до того, як ефір почне сипатися: від найважливішого. */
export function healthWarnings(h: StudioHealth): string[] {
    const out: string[] = [];
    if (h.streaming && h.ffmpeg?.speed != null && h.ffmpeg.speed < 0.95) out.push('Кодування не встигає (швидкість ffmpeg нижче 1×) — знизьте роздільність, FPS або бітрейт.');
    if (h.streaming && (h.ffmpeg?.drop ?? 0) > 0) out.push(`Пропущено кадрів у трансляції: ${h.ffmpeg!.drop}.`);
    if (h.streaming && h.sendKbps != null && h.sendKbps < h.targetKbps * 0.6) out.push('Відправлення відстає від бітрейту — перевірте інтернет або знизьте бітрейт.');
    if (h.fps < Math.min(h.targetFps, 60) * 0.8) out.push(`Студія малює ${h.fps} кадр./с замість ${h.targetFps} — забагато джерел або перевантажено відеокарту.`);
    if (h.cpu != null && h.cpu >= 90) out.push(`Процесор завантажено на ${h.cpu}% — закрийте зайві програми.`);
    if (h.recording && h.diskFreeGb != null && h.diskFreeGb < 5) out.push(`На диску лишилося ${h.diskFreeGb.toFixed(1)} ГБ — запис може обірватися.`);
    return out;
}

// ───────── Буфер повтору ─────────

/** Тривалість одного самостійного шматка буфера повтору. */
export const REPLAY_SEGMENT_MS = 10_000;
/** Варіанти тривалості повтору (секунди). */
export const REPLAY_CHOICES = [30, 60, 90, 120] as const;

/** Скільки готових шматків тримати, щоб разом із поточним завжди вистачало на seconds секунд. */
export function replayKeep(seconds: number, segmentMs = REPLAY_SEGMENT_MS): number {
    const s = Math.max(10, Math.min(300, Number.isFinite(seconds) ? seconds : 30));
    return Math.ceil((s * 1000) / segmentMs) + 1;
}

// ───────── Фільтри відео ─────────

/**
 * Фільтри джерела (як в OBS): обрізка країв (частки 0…0.45), кольорокорекція (100 = як є), розмиття (px),
 * прозорість (0…1) і хромакей (колір фону, схожість і м’якість краю 0…1).
 */
export type VideoFilters = {
    crop?: { l: number; t: number; r: number; b: number };
    brightness?: number;
    contrast?: number;
    saturate?: number;
    hue?: number;
    blur?: number;
    opacity?: number;
    chroma?: { on: boolean; color: string; similarity: number; smoothness: number };
    /** LUT (.cube) — файл у сховищі студії під key, сила 0…1. */
    lut?: { key: string; name: string; strength: number };
    /** Маска форми: коло (еліпс) або закруглені кути (radius — частка меншої сторони). */
    mask?: { shape: MaskShape; radius: number };
    /** ШІ-фон камери без зеленого екрана: розмити або прибрати все, крім людини. */
    bg?: { mode: 'blur' | 'remove'; blur: number };
};

export type MaskShape = 'none' | 'circle' | 'rounded';

export const CHROMA_DEFAULT = { on: true, color: '#00ff00', similarity: 0.4, smoothness: 0.08 };

const clamp = (v: number | undefined, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

/** Рядок для ctx.filter; 'none', коли все як є (не гальмуємо зайвим фільтром). */
export function cssFilter(f: VideoFilters | undefined): string {
    if (!f) return 'none';
    const parts: string[] = [];
    const b = clamp(f.brightness, 0, 300, 100);
    const c = clamp(f.contrast, 0, 300, 100);
    const s = clamp(f.saturate, 0, 300, 100);
    const h = clamp(f.hue, -180, 180, 0);
    const blur = clamp(f.blur, 0, 50, 0);
    if (b !== 100) parts.push(`brightness(${b}%)`);
    if (c !== 100) parts.push(`contrast(${c}%)`);
    if (s !== 100) parts.push(`saturate(${s}%)`);
    if (h !== 0) parts.push(`hue-rotate(${h}deg)`);
    if (blur > 0) parts.push(`blur(${blur}px)`);
    return parts.length ? parts.join(' ') : 'none';
}

/** Частина кадру після обрізки (у пікселях джерела); ніколи не порожня. */
export function cropRect(sw: number, sh: number, crop: VideoFilters['crop']): { sx: number; sy: number; sw: number; sh: number } {
    const l = clamp(crop?.l, 0, 0.45, 0);
    const t = clamp(crop?.t, 0, 0.45, 0);
    const r = clamp(crop?.r, 0, 0.45, 0);
    const b = clamp(crop?.b, 0, 0.45, 0);
    const sx = Math.round(sw * l);
    const sy = Math.round(sh * t);
    return { sx, sy, sw: Math.max(1, Math.round(sw * (1 - l - r))), sh: Math.max(1, Math.round(sh * (1 - t - b))) };
}

export function hexRgb(hex: string): [number, number, number] {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    const n = m ? parseInt(m[1], 16) : 0x00ff00;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Хромакей на RGBA-пікселях (на місці): відстань за кольоровістю (Cb/Cr, без яскравості — тінь на тлі теж зникає).
 * Ближче similarity — прозоро; у смузі smoothness — плавний край; далі — як є. Зелений відсвіт по краях приглушуємо.
 */
export function chromaKey(data: Uint8ClampedArray, key: [number, number, number], similarity: number, smoothness: number): void {
    const toCbCr = (r: number, g: number, b: number): [number, number] => [(-0.168736 * r - 0.331264 * g + 0.5 * b) / 255, (0.5 * r - 0.418688 * g - 0.081312 * b) / 255];
    const [kb, kr] = toCbCr(key[0], key[1], key[2]);
    const sim = clamp(similarity, 0.01, 1, 0.4) * 0.5;
    const smooth = Math.max(0.0001, clamp(smoothness, 0, 1, 0.08) * 0.5);
    const greenish = key[1] >= key[0] && key[1] >= key[2];
    for (let i = 0; i < data.length; i += 4) {
        const [cb, cr] = toCbCr(data[i], data[i + 1], data[i + 2]);
        const d = Math.hypot(cb - kb, cr - kr);
        if (d < sim) {
            data[i + 3] = 0;
            continue;
        }
        if (d < sim + smooth) {
            const a = (d - sim) / smooth;
            data[i + 3] = Math.round(data[i + 3] * a);
            // Приглушити відсвіт ключового кольору на краях.
            if (greenish) data[i + 1] = Math.min(data[i + 1], Math.max(data[i], data[i + 2]));
        }
    }
}

/** Чи є в джерела хоч один фільтр, що змінює картинку. */
export function hasFilters(f: VideoFilters | undefined): boolean {
    if (!f) return false;
    const c = f.crop;
    return cssFilter(f) !== 'none' || clamp(f.opacity, 0, 1, 1) < 1 || !!f.chroma?.on || !!(c && (c.l || c.t || c.r || c.b)) || !!f.lut || (!!f.mask && f.mask.shape !== 'none') || !!f.bg;
}

// ───────── LUT і маска ─────────

export type Lut = { size: number; data: Float32Array };

/** Розбір 3D LUT у форматі .cube (Adobe/Resolve): LUT_3D_SIZE N, далі N³ рядків «r g b», r змінюється найшвидше. */
export function parseCube(text: string): Lut | null {
    let size = 0;
    let min = [0, 0, 0];
    let max = [1, 1, 1];
    const values: number[] = [];
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const parts = line.split(/\s+/);
        const key = parts[0].toUpperCase();
        if (key === 'LUT_3D_SIZE') size = Number(parts[1]);
        else if (key === 'DOMAIN_MIN') min = parts.slice(1, 4).map(Number);
        else if (key === 'DOMAIN_MAX') max = parts.slice(1, 4).map(Number);
        else if (/^[-+.\d]/.test(parts[0]) && parts.length >= 3) {
            for (let c = 0; c < 3; c++) values.push((Number(parts[c]) - min[c]) / (max[c] - min[c] || 1));
        }
    }
    if (!Number.isInteger(size) || size < 2 || size > 65 || values.length !== size ** 3 * 3 || values.some((v) => !Number.isFinite(v))) return null;
    return { size, data: Float32Array.from(values) };
}

export const LUT_BAKE = 64;

/** Запікає LUT у таблицю 64³ (трилінійна інтерполяція один раз) — на кадрі лише пошук за r>>2, g>>2, b>>2. */
export function bakeLut(lut: Lut): Uint8Array {
    const n = lut.size;
    const out = new Uint8Array(LUT_BAKE ** 3 * 3);
    const at = (r: number, g: number, b: number, c: number): number => lut.data[(r + g * n + b * n * n) * 3 + c];
    let o = 0;
    for (let bi = 0; bi < LUT_BAKE; bi++)
        for (let gi = 0; gi < LUT_BAKE; gi++)
            for (let ri = 0; ri < LUT_BAKE; ri++) {
                const pos = [ri, gi, bi].map((v) => (v / (LUT_BAKE - 1)) * (n - 1));
                const lo = pos.map((v) => Math.min(n - 2, Math.floor(v)));
                const t = pos.map((v, i) => v - lo[i]);
                for (let c = 0; c < 3; c++) {
                    let v = 0;
                    for (let k = 0; k < 8; k++) {
                        const dr = k & 1;
                        const dg = (k >> 1) & 1;
                        const db = (k >> 2) & 1;
                        const w = (dr ? t[0] : 1 - t[0]) * (dg ? t[1] : 1 - t[1]) * (db ? t[2] : 1 - t[2]);
                        if (w) v += w * at(lo[0] + dr, lo[1] + dg, lo[2] + db, c);
                    }
                    out[o++] = Math.round(Math.min(1, Math.max(0, v)) * 255);
                }
            }
    return out;
}

/** Накладає запечений LUT на RGBA-пікселі (на місці); strength 0…1 — змішування з оригіналом. */
export function applyLut(data: Uint8ClampedArray, baked: Uint8Array, strength: number): void {
    const k = clamp(strength, 0, 1, 1);
    for (let i = 0; i < data.length; i += 4) {
        const j = ((data[i + 2] >> 2) * LUT_BAKE * LUT_BAKE + (data[i + 1] >> 2) * LUT_BAKE + (data[i] >> 2)) * 3;
        if (k === 1) {
            data[i] = baked[j];
            data[i + 1] = baked[j + 1];
            data[i + 2] = baked[j + 2];
        } else {
            data[i] += (baked[j] - data[i]) * k;
            data[i + 1] += (baked[j + 1] - data[i + 1]) * k;
            data[i + 2] += (baked[j + 2] - data[i + 2]) * k;
        }
    }
}

/** Шлях маски для ctx.clip(): коло/еліпс у прямокутнику або закруглені кути. */
export function maskPath(shape: MaskShape, x: number, y: number, w: number, h: number, radius: number): Path2D | null {
    if (shape === 'none') return null;
    const p = new Path2D();
    if (shape === 'circle') p.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else p.roundRect(x, y, w, h, Math.min(w, h) * clamp(radius, 0, 0.5, 0.12));
    return p;
}

// ───────── Фільтри звуку ─────────

/**
 * Фільтри каналу мікшера: шумозаглушення (лише мікрофон), noise gate (поріг дБ), компресор, лімітер,
 * триполосний еквалайзер (±12 дБ) і затримка синхронізації (мс) — щоб звук збігся з картинкою.
 */
export type AudioFx = {
    noise?: boolean;
    /** Рівень шумодава: вбудований у Chromium або RNNoise (WASM, гасить гул, вентилятор, клавіатуру краще). */
    noiseLevel?: 'standard' | 'rnnoise';
    gate?: { on: boolean; threshold: number };
    comp?: { on: boolean; threshold: number; ratio: number };
    limiter?: boolean;
    eq?: { low: number; mid: number; high: number };
    delay?: number;
};

/** Параметри вузлів Web Audio; вимкнений фільтр — нейтральні значення (вузли лишаються в ланцюжку). */
export function fxParams(fx: AudioFx | undefined): {
    delay: number;
    eq: [number, number, number];
    comp: { threshold: number; ratio: number };
    limiter: { threshold: number; ratio: number };
    gate: { on: boolean; threshold: number };
} {
    const eq = fx?.eq;
    return {
        delay: clamp(fx?.delay, 0, 1000, 0) / 1000,
        eq: [clamp(eq?.low, -12, 12, 0), clamp(eq?.mid, -12, 12, 0), clamp(eq?.high, -12, 12, 0)],
        comp: fx?.comp?.on ? { threshold: clamp(fx.comp.threshold, -60, 0, -24), ratio: clamp(fx.comp.ratio, 1, 20, 4) } : { threshold: 0, ratio: 1 },
        limiter: fx?.limiter ? { threshold: -1, ratio: 20 } : { threshold: 0, ratio: 1 },
        gate: { on: !!fx?.gate?.on, threshold: clamp(fx?.gate?.threshold, -80, 0, -45) },
    };
}

/** Гучність блоку відліків (−1…1) у дБ повної шкали; тиша — −100. */
export function rmsDb(samples: Float32Array): number {
    if (!samples.length) return -100;
    let sum = 0;
    for (const v of samples) sum += v * v;
    const rms = Math.sqrt(sum / samples.length);
    return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
}

/** Noise gate з утриманням: відкривається одразу вище порогу, закривається після holdMs тиші. */
export function gateStep(state: { open: boolean; loudAt: number }, db: number, threshold: number, now: number, holdMs = 200): { open: boolean; loudAt: number } {
    if (db >= threshold) return { open: true, loudAt: now };
    return { open: now - state.loudAt < holdMs, loudAt: state.loudAt };
}

// ───────── Вертикальний вихід 9:16 ─────────

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Типове місце джерела у вертикальному кадрі, поки людина його не посунула: картинка 16:9 масштабується
 * на всю висоту й обрізається по центру (як «центральний кроп» для Shorts/TikTok).
 */
export function autoVertical(r: Rect, out: { width: number; height: number }, vert: { width: number; height: number }): Rect {
    const k = vert.height / out.height;
    return {
        x: Math.round((r.x - out.width / 2) * k + vert.width / 2),
        y: Math.round(r.y * k),
        w: Math.round(r.w * k),
        h: Math.round(r.h * k),
    };
}

// ───────── Трансформації: прилипання й напрямні ─────────

/** Напрямна: вертикальна лінія (x) чи горизонтальна (y) у пікселях полотна. */
export type Guide = { axis: 'x' | 'y'; at: number };

/**
 * Прилипання під час перетягування: краї й центр джерела тягнуться до країв і центру полотна та до країв і центрів
 * інших джерел (у межах threshold). Повертає нове положення й напрямні, які треба показати.
 */
export function snapMove(r: Rect, others: Rect[], canvas: { width: number; height: number }, threshold = 10): { x: number; y: number; guides: Guide[] } {
    const lines = (axis: 'x' | 'y'): number[] => {
        const size = axis === 'x' ? canvas.width : canvas.height;
        const out = [0, size / 2, size];
        for (const o of others) {
            const p = axis === 'x' ? o.x : o.y;
            const s = axis === 'x' ? o.w : o.h;
            out.push(p, p + s / 2, p + s);
        }
        return out;
    };
    const snap = (axis: 'x' | 'y'): { pos: number; guide: number | null } => {
        const p = axis === 'x' ? r.x : r.y;
        const s = axis === 'x' ? r.w : r.h;
        let best: { d: number; pos: number; guide: number } | null = null;
        for (const line of lines(axis)) {
            for (const offset of [0, s / 2, s]) {
                const d = Math.abs(p + offset - line);
                if (d <= threshold && (!best || d < best.d)) best = { d, pos: line - offset, guide: line };
            }
        }
        return best ? { pos: Math.round(best.pos), guide: best.guide } : { pos: p, guide: null };
    };
    const sx = snap('x');
    const sy = snap('y');
    const guides: Guide[] = [];
    if (sx.guide !== null) guides.push({ axis: 'x', at: sx.guide });
    if (sy.guide !== null) guides.push({ axis: 'y', at: sy.guide });
    return { x: sx.pos, y: sy.pos, guides };
}

/** Кут повороту в межах −180…180 (для збереження й підпису). */
export function normAngle(deg: number): number {
    if (!Number.isFinite(deg)) return 0;
    const a = ((((deg + 180) % 360) + 360) % 360) - 180;
    return Object.is(a, -0) ? 0 : a;
}

/** Обрізка Alt + перетягуванням ручки: зсув у пікселях джерела → нові частки обрізки праворуч і знизу (0…0.45). */
export function cropByDrag(crop: { l: number; t: number; r: number; b: number } | undefined, dx: number, dy: number, w: number, h: number): { l: number; t: number; r: number; b: number } {
    const c = crop ?? { l: 0, t: 0, r: 0, b: 0 };
    const lim = (v: number): number => Math.round(Math.min(0.45, Math.max(0, v)) * 1000) / 1000;
    return { ...c, r: lim(c.r - dx / Math.max(1, w)), b: lim(c.b - dy / Math.max(1, h)) };
}

// ───────── Вкладені сцени ─────────

/** Сцени, які сцена from уже показує всередині себе (прямо чи через інші), разом із собою. */
export function nestedScenes(scenes: { id: string; sources: { kind: string; props: { scene?: string } }[] }[], from: string): Set<string> {
    const seen = new Set<string>();
    const walk = (id: string): void => {
        if (seen.has(id)) return;
        seen.add(id);
        for (const s of scenes.find((x) => x.id === id)?.sources ?? []) if (s.kind === 'scene' && s.props.scene) walk(s.props.scene);
    };
    walk(from);
    return seen;
}

/** Чи можна вкласти сцену inner у сцену outer без замкненого кола (outer → … → outer). */
export function canNest(scenes: Parameters<typeof nestedScenes>[0], outer: string, inner: string): boolean {
    return outer !== inner && !nestedScenes(scenes, inner).has(outer);
}
