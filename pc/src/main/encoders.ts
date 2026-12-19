/**
 * Кодувальники для трансляції по RTMP: процесор (x264) або відеокарта — NVIDIA NVENC, AMD AMF, Intel QSV.
 * Чисті функції: розбір `ffmpeg -encoders`, аргументи під пресет і порада бітрейту за швидкістю інтернету.
 */
export type EncoderId = 'x264' | 'nvenc' | 'amf' | 'qsv';
export type EncoderPreset = 'quality' | 'balanced' | 'speed';

export const ENCODERS: { id: EncoderId; codec: string; label: string }[] = [
    { id: 'nvenc', codec: 'h264_nvenc', label: 'NVENC' },
    { id: 'amf', codec: 'h264_amf', label: 'AMF' },
    { id: 'qsv', codec: 'h264_qsv', label: 'QSV' },
    { id: 'x264', codec: 'libx264', label: 'Процесор' },
];

export const PRESETS: { id: EncoderPreset; label: string }[] = [
    { id: 'quality', label: 'Якість' },
    { id: 'balanced', label: 'Баланс' },
    { id: 'speed', label: 'Швидкість' },
];

/** Які кодувальники вбудовані у ffmpeg (вивід `ffmpeg -hide_banner -encoders`). */
export function parseEncoders(text: string): EncoderId[] {
    const names = new Set(text.split('\n').map((l) => l.trim().split(/\s+/)[1]).filter(Boolean));
    return ENCODERS.filter((e) => names.has(e.codec)).map((e) => e.id);
}

export function encoderOf(id: unknown): EncoderId {
    return ENCODERS.some((e) => e.id === id) ? (id as EncoderId) : 'x264';
}

export function presetOf(id: unknown): EncoderPreset {
    return PRESETS.some((p) => p.id === id) ? (id as EncoderPreset) : 'balanced';
}

/** Аргументи відео для ffmpeg: кодек, пресет, CBR під сервер і ключовий кадр кожні 2 с. */
export function videoArgs(enc: EncoderId, preset: EncoderPreset, kbps: number, fps: number): string[] {
    const rate = ['-b:v', `${kbps}k`, '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`, '-g', String(fps * 2), '-r', String(fps)];
    const pick = <T>(q: T, b: T, s: T): T => (preset === 'quality' ? q : preset === 'speed' ? s : b);
    switch (enc) {
        case 'nvenc':
            return ['-c:v', 'h264_nvenc', '-preset', pick('p6', 'p4', 'p2'), '-tune', 'll', '-rc', 'cbr', '-bf', '2', '-pix_fmt', 'yuv420p', ...rate];
        case 'amf':
            return ['-c:v', 'h264_amf', '-usage', 'lowlatency', '-quality', pick('quality', 'balanced', 'speed'), '-rc', 'cbr', '-pix_fmt', 'yuv420p', ...rate];
        case 'qsv':
            return ['-c:v', 'h264_qsv', '-preset', pick('slower', 'medium', 'veryfast'), '-look_ahead', '0', '-pix_fmt', 'nv12', ...rate];
        default:
            return ['-c:v', 'libx264', '-preset', pick('fast', 'veryfast', 'ultrafast'), '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', ...rate];
    }
}

/** Пробне кодування одного кадру — чи справді є така відеокарта й драйвер (у списку ffmpeg вони є завжди). */
export function probeArgs(enc: EncoderId): string[] {
    const codec = ENCODERS.find((e) => e.id === enc)!.codec;
    return ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30', '-frames:v', '3', '-c:v', codec, '-f', 'null', '-'];
}

/**
 * Порада за тестом швидкості: на відео — 75 % вивантаження (решта — звук, чат, запас),
 * але не більше, ніж має сенс для роздільності й частоти кадрів. Платформи рідко приймають понад 8 Мбіт/с.
 */
export function recommendBitrate(uploadKbps: number, height: number, fps: number): number {
    const ceiling = height >= 1440 ? 9000 : height >= 1080 ? (fps > 30 ? 6000 : 4500) : height >= 720 ? (fps > 30 ? 4500 : 3000) : 2000;
    const fits = Math.floor((uploadKbps * 0.75 - 160) / 500) * 500;
    return Math.max(1000, Math.min(ceiling, 8000, fits));
}

/** Кбіт/с за байтами й мілісекундами вивантаження. */
export function uploadKbps(bytes: number, ms: number): number {
    return ms > 0 ? Math.round((bytes * 8) / ms) : 0;
}
