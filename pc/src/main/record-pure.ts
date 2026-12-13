/**
 * Запис студії (як в OBS): формат файлу, окремі звукові доріжки й нарізка на частини.
 * Чисті функції — аргументи ffmpeg для перепаковки та імена файлів.
 */
export type RecordFormat = 'mkv' | 'mp4' | 'webm';
export const MAX_AUDIO_APPS = 3;
export type TrackId = 'mic' | 'desktop' | 'media';

export const RECORD_FORMATS: { id: RecordFormat; label: string; hint: string }[] = [
    { id: 'mkv', label: 'MKV', hint: 'Не втрачається при збої, кілька доріжок звуку' },
    { id: 'mp4', label: 'MP4', hint: 'Відкривається будь-де, звук перекодовується в AAC' },
    { id: 'webm', label: 'WebM', hint: 'Як є, без перепаковки' },
];

/** Окремі доріжки, крім першої — загального міксу (вона завжди в самому відео). */
export const TRACKS: { id: TrackId; label: string }[] = [
    { id: 'mic', label: 'Мікрофон' },
    { id: 'desktop', label: 'Звук ПК' },
    { id: 'media', label: 'Медіа' },
];

export const SPLIT_CHOICES = [0, 15, 30, 60, 120];

export type RecordingConfig = { format: RecordFormat; tracks: boolean; splitMin: number; folder?: string };

export function recordingOf(raw: unknown): RecordingConfig {
    const r = (raw ?? {}) as Partial<RecordingConfig>;
    return {
        format: RECORD_FORMATS.some((f) => f.id === r.format) ? (r.format as RecordFormat) : 'mkv',
        tracks: r.tracks === true,
        splitMin: SPLIT_CHOICES.includes(Number(r.splitMin)) ? Number(r.splitMin) : 0,
        folder: typeof r.folder === 'string' && r.folder ? r.folder : undefined,
    };
}

/** Кілька доріжок у WebM не кладемо — тоді MKV (той самий контейнер Matroska). */
export function finalFormat(format: RecordFormat, extraTracks: number): RecordFormat {
    return format === 'webm' && extraTracks > 0 ? 'mkv' : format;
}

/**
 * ffmpeg: відео й мікс із першого файла, решта — окремі доріжки з назвами.
 * Відео не перекодовуємо (швидко, без втрат); MP4 — звук в AAC, щоб відкривався всюди.
 */
export function muxArgs(video: string, tracks: { path: string; title: string }[], format: RecordFormat, out: string): string[] {
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-fflags', '+genpts', '-i', video];
    for (const t of tracks) args.push('-i', t.path);
    args.push('-map', '0:v:0', '-map', '0:a:0?');
    tracks.forEach((_, i) => args.push('-map', `${i + 1}:a:0?`));
    args.push('-c:v', 'copy');
    if (format === 'mp4') args.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart');
    else args.push('-c:a', 'copy');
    // MP4 зберігає назву аудіодоріжки в handler_name, Matroska — у title.
    const key = format === 'mp4' ? 'handler_name' : 'title';
    ['Мікс', ...tracks.map((t) => t.title)].forEach((title, i) => {
        args.push(`-metadata:s:a:${i}`, `${key}=${title}`, `-disposition:a:${i}`, i === 0 ? 'default' : '0');
    });
    args.push(out);
    return args;
}

/** Ім’я файла запису: «GameCon 2026-12-12 21-05», частини — « (2)», « (3)»… */
export function recordName(started: Date, part: number, format: RecordFormat): string {
    const p = (n: number): string => String(n).padStart(2, '0');
    const stamp = `${started.getFullYear()}-${p(started.getMonth() + 1)}-${p(started.getDate())} ${p(started.getHours())}-${p(started.getMinutes())}`;
    return `GameCon ${stamp}${part > 1 ? ` (${part})` : ''}.${format}`;
}

/** Чи час починати нову частину запису. */
export function splitDue(partStartedAt: number, now: number, splitMin: number): boolean {
    return splitMin > 0 && now - partStartedAt >= splitMin * 60_000;
}
