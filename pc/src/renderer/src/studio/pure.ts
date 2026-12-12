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
