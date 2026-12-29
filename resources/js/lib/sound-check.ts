import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * «Перевірити звук»: вибір мікрофона й динаміка, смужка гучності, пробний запис.
 * Той самий файл бере програма для ПК, тому тут немає імпортів «@/…» і готових текстів.
 * Запис живе лише в пам’яті сторінки: на сервер не йде й зникає після закриття.
 */

export type AudioChoice = { mic: string | null; out: string | null };

const KEY = 'gc.voice.devices';
/** Стільки триває пробний запис. */
export const SAMPLE_MS = 5_000;
/** Мікрофон увімкнено, а звуку нема так довго — кажемо «Вас не чутно». */
export const SILENT_MS = 10_000;
/** Тихіше за це — не кімната, а вимкнений чи зламаний мікрофон (≈ −66 дБ). */
const FLOOR = 0.0005;

export function audioChoice(): AudioChoice {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as {
            mic?: unknown;
            out?: unknown;
        };

        return {
            mic: typeof saved.mic === 'string' ? saved.mic : null,
            out: typeof saved.out === 'string' ? saved.out : null,
        };
    } catch {
        return { mic: null, out: null };
    }
}

export function saveAudioChoice(choice: AudioChoice): void {
    try {
        localStorage.setItem(KEY, JSON.stringify(choice));
    } catch {
        // Приватний режим — вибір діє лише до закриття.
    }
}

/** Вибране, що досі під’єднане: навушники вийняли — розмова йде через типовий пристрій. */
export async function liveAudioChoice(): Promise<AudioChoice> {
    const saved = audioChoice();
    if (!saved.mic && !saved.out) return saved;
    const devices = await navigator.mediaDevices
        .enumerateDevices()
        .catch(() => [] as MediaDeviceInfo[]);
    const has = (id: string | null, kind: MediaDeviceKind): boolean =>
        id !== null &&
        devices.some((d) => d.kind === kind && d.deviceId === id);

    return {
        mic: has(saved.mic, 'audioinput') ? saved.mic : null,
        out: has(saved.out, 'audiooutput') ? saved.out : null,
    };
}

/** Найгучніше за останню мить, 0…1. Точніше за байтовий вимірювач: відрізняє тиху кімнату від нуля. */
export function peakOf(samples: ArrayLike<number>): number {
    let peak = 0;
    for (let i = 0; i < samples.length; i++)
        peak = Math.max(peak, Math.abs(samples[i]));

    return peak;
}

/** Пік у смужку 0…1: тихий голос теж видно, крик — уся смужка. */
export function barOf(peak: number): number {
    if (peak <= 0) return 0;

    return Math.min(1, Math.max(0, (20 * Math.log10(peak) + 55) / 50));
}

/**
 * Стежить за своїм мікрофоном у розмові. `push` поверне true один раз, коли звуку не було SILENT_MS.
 * Щойно хоч раз щось почули — мовчання більше не турбує: людина просто слухає.
 */
export function silenceWatch(): (peak: number, now: number) => boolean {
    let since: number | null = null;
    let done = false;

    return (peak, now) => {
        if (done) return false;
        if (peak > FLOOR) {
            done = true;

            return false;
        }
        since ??= now;
        if (now - since < SILENT_MS) return false;
        done = true;

        return true;
    };
}

type Watched = { mediaStreamTrack: MediaStreamTrack; isMuted: boolean };

/** Стежить за треком LiveKit, поки він живий. Повертає зупинку. */
export function watchSilence(
    track: () => Watched | null | undefined,
    onSilent: () => void,
): () => void {
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    const samples = new Float32Array(analyser.fftSize);
    let heard = silenceWatch();
    let source: MediaStreamAudioSourceNode | null = null;
    let current: MediaStreamTrack | null = null;
    // Уся секунда між перевірками, а не остання мить: беремо пік кількох замірів.
    let peak = 0;
    let ticks = 0;
    const timer = window.setInterval(() => {
        const live = track();
        // Вимкнув мікрофон сам або браузер ще не дав звуку — мовчання нічого не означає.
        if (!live || live.isMuted || ctx.state !== 'running') {
            void ctx.resume().catch(() => undefined);
            heard = silenceWatch();

            return;
        }
        if (live.mediaStreamTrack !== current) {
            source?.disconnect();
            current = live.mediaStreamTrack;
            source = ctx.createMediaStreamSource(new MediaStream([current]));
            source.connect(analyser);
            heard = silenceWatch();
        }
        analyser.getFloatTimeDomainData(samples);
        peak = Math.max(peak, peakOf(samples));
        if (++ticks % 5) return;
        if (heard(peak, Date.now())) onSilent();
        peak = 0;
    }, 200);

    return () => {
        window.clearInterval(timer);
        source?.disconnect();
        void ctx.close().catch(() => undefined);
    };
}

export type SoundProblem = 'denied' | 'missing' | 'busy' | 'unsupported';

export function problemOf(error: unknown): SoundProblem {
    const name = (error as { name?: string } | null)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
    if (name === 'NotFoundError' || name === 'OverconstrainedError')
        return 'missing';

    return 'busy';
}

export type SoundCheck = {
    mics: MediaDeviceInfo[];
    outs: MediaDeviceInfo[];
    choice: AudioChoice;
    /** 0…1 — для смужки. */
    level: number;
    phase: 'starting' | 'ready' | 'recording' | 'playing';
    problem: SoundProblem | null;
    canPickOut: boolean;
    pick: (patch: Partial<AudioChoice>) => void;
    record: () => void;
    stop: () => void;
    retry: () => void;
};

/** Мікрофон слухаємо, лише поки вікно перевірки відкрите. */
export function useSoundCheck(
    onPick?: (choice: AudioChoice) => void,
): SoundCheck {
    const [choice, setChoice] = useState(audioChoice);
    const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
    const [level, setLevel] = useState(0);
    const [phase, setPhase] = useState<SoundCheck['phase']>('starting');
    const [problem, setProblem] = useState<SoundProblem | null>(null);
    const [attempt, setAttempt] = useState(0);
    const stream = useRef<MediaStream | null>(null);
    const recorder = useRef<MediaRecorder | null>(null);
    const player = useRef<HTMLAudioElement | null>(null);
    const timer = useRef(0);

    const stop = useCallback(() => {
        window.clearTimeout(timer.current);
        const active = recorder.current;
        recorder.current = null;
        if (active && active.state !== 'inactive') active.stop();
        const el = player.current;
        player.current = null;
        if (el) {
            el.pause();
            URL.revokeObjectURL(el.src);
        }
        setPhase((p) => (p === 'starting' ? p : 'ready'));
    }, []);

    useEffect(() => {
        let gone = false;
        let frame = 0;
        let ctx: AudioContext | null = null;
        const media = navigator.mediaDevices as MediaDevices | undefined;
        const list = async (): Promise<void> => {
            const all = await media!.enumerateDevices();
            if (!gone) setDevices(all.filter((d) => d.deviceId));
        };
        const start = async (): Promise<void> => {
            setPhase('starting');
            setProblem(null);
            if (!media) return setProblem('unsupported');
            try {
                const got = await media.getUserMedia({
                    audio: {
                        deviceId: choice.mic
                            ? { ideal: choice.mic }
                            : undefined,
                    },
                });
                if (gone) return got.getTracks().forEach((t) => t.stop());
                stream.current = got;
                // Мікрофон вийняли під час перевірки.
                got.getAudioTracks()[0].onended = () =>
                    !gone && setProblem('missing');
                ctx = new AudioContext();
                void ctx.resume().catch(() => undefined);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 1024;
                ctx.createMediaStreamSource(got).connect(analyser);
                const samples = new Float32Array(analyser.fftSize);
                let shown = 0;
                const draw = (): void => {
                    analyser.getFloatTimeDomainData(samples);
                    const next = barOf(peakOf(samples));
                    shown = next > shown ? next : shown * 0.9;
                    setLevel(shown < 0.01 ? 0 : Math.round(shown * 50) / 50);
                    frame = requestAnimationFrame(draw);
                };
                draw();
                setPhase('ready');
                await list();
            } catch (e) {
                if (!gone) setProblem(problemOf(e));
            }
        };
        const changed = (): void => void list().catch(() => undefined);
        void start();
        media?.addEventListener('devicechange', changed);

        return () => {
            gone = true;
            cancelAnimationFrame(frame);
            media?.removeEventListener('devicechange', changed);
            stop();
            stream.current?.getTracks().forEach((t) => t.stop());
            stream.current = null;
            void ctx?.close().catch(() => undefined);
            setLevel(0);
        };
    }, [choice.mic, attempt, stop]);

    const play = async (blob: Blob): Promise<void> => {
        const el = new Audio(URL.createObjectURL(blob));
        player.current = el;
        const out = (await liveAudioChoice()).out;
        if (out) await el.setSinkId?.(out).catch(() => undefined);
        if (player.current !== el) return;
        el.onended = stop;
        setPhase('playing');
        await el.play().catch(stop);
    };
    const record = (): void => {
        if (!stream.current || phase !== 'ready') return;
        const active = new MediaRecorder(stream.current);
        const parts: Blob[] = [];
        active.ondataavailable = (e) => parts.push(e.data);
        active.onstop = () => {
            // stop() уже прибрав recorder — людина закрила вікно чи зупинила сама.
            if (recorder.current !== active) return;
            recorder.current = null;
            void play(new Blob(parts, { type: active.mimeType }));
        };
        recorder.current = active;
        active.start();
        setPhase('recording');
        timer.current = window.setTimeout(() => {
            if (active.state !== 'inactive') active.stop();
        }, SAMPLE_MS);
    };
    const pick = (patch: Partial<AudioChoice>): void => {
        const next = { ...choice, ...patch };
        saveAudioChoice(next);
        stop();
        setChoice(next);
        onPick?.(next);
    };
    // Chrome додає «default» і «communications» — дублікати вже названих пристроїв.
    const kind = (k: MediaDeviceKind): MediaDeviceInfo[] =>
        devices.filter(
            (d) =>
                d.kind === k &&
                d.deviceId !== 'default' &&
                d.deviceId !== 'communications',
        );

    return {
        mics: kind('audioinput'),
        outs: kind('audiooutput'),
        choice,
        level,
        phase,
        problem,
        canPickOut:
            typeof HTMLMediaElement !== 'undefined' &&
            'setSinkId' in HTMLMediaElement.prototype,
        pick,
        record,
        stop,
        retry: () => setAttempt((n) => n + 1),
    };
}
