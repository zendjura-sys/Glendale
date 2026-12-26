import { useEffect } from 'react';

/** Тривалість одного шматка буфера й скільки тримаємо (4 × 10 с — завжди є повні 30 с). */
const SEGMENT_MS = 10_000;
const KEEP = 4;

type Part = { start: number; end: number; blob: Blob };

/**
 * Невидиме вікно буфера повтору: захоплення екрана (зі звуком системи на Windows) і запис шматками по 10 с,
 * кожен шматок — самостійний файл (новий MediaRecorder), щоб ffmpeg склеїв їх без перекодування.
 */
export function ReplayView() {
    useEffect(() => {
        let stream: MediaStream | null = null;
        let recorder: MediaRecorder | null = null;
        let parts: Part[] = [];
        let current: { start: number; chunks: Blob[] } | null = null;
        let stopped = false;
        let timer = 0;
        const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? 'video/webm';

        const next = (): void => {
            if (!stream || stopped) return;
            const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
            const part = { start: Date.now(), chunks: [] as Blob[] };
            rec.ondataavailable = (e) => e.data.size && part.chunks.push(e.data);
            rec.onstop = () => {
                parts = [...parts, { start: part.start, end: Date.now(), blob: new Blob(part.chunks, { type: 'video/webm' }) }].slice(-KEEP);
            };
            rec.start(1000);
            recorder = rec;
            current = part;
            timer = window.setTimeout(() => {
                rec.stop();
                next();
            }, SEGMENT_MS);
        };

        void navigator.mediaDevices
            .getDisplayMedia({ video: { frameRate: 60 }, audio: true })
            .then((s) => {
                stream = s;
                next();
            })
            .catch(() => undefined);

        // Запит від Main: віддаємо готові шматки + те, що пишеться зараз (без зупинки запису).
        const off = window.gamecon.replay.onCollect(async (id) => {
            const all: Part[] = [...parts];
            if (current && current.chunks.length) all.push({ start: current.start, end: Date.now(), blob: new Blob(current.chunks, { type: 'video/webm' }) });
            const segments = await Promise.all(all.map(async (p) => ({ start: p.start, end: p.end, data: await p.blob.arrayBuffer() })));
            window.gamecon.replay.segments(id, segments);
        });

        return () => {
            stopped = true;
            off();
            window.clearTimeout(timer);
            if (recorder?.state !== 'inactive') recorder?.stop();
            stream?.getTracks().forEach((t) => t.stop());
        };
    }, []);
    return null;
}
