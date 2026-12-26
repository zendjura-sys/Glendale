/**
 * «Вас не чути»: мікрофон вимкнено, а людина говорить. Звук лише вимірюється тут, на пристрої, і нікуди не йде.
 * Той самий файл бере програма для ПК, тому тут немає імпортів «@/…» і готових текстів.
 */

/** Не частіше разу на хвилину. */
export const HINT_EVERY = 60_000;
/** Замір раз на стільки. */
const STEP = 100;
/** Дивимось на останні півтори секунди. */
const FRAMES = 15;
/** Стільки з них мають бути голосом: між словами є паузи, а клацання клавіш — це один-два заміри. */
const VOICED = 8;
/** Тихіше — розмова в сусідній кімнаті, а не біля мікрофона (≈ −38 дБ). */
const LOUD = 0.012;

/**
 * Чи схожа мить на голос: голосні повторюються 80–350 разів на секунду, а шум і клавіатура — ні.
 * Рахуємо на прорідженому сигналі: це десятки тисяч множень, батареї не видно.
 */
export function isVoice(samples: ArrayLike<number>, rate: number): boolean {
    const step = Math.max(1, Math.round(rate / 12_000));
    const n = Math.floor(samples.length / step);
    const low = new Float32Array(n);
    let power = 0;
    for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let k = 0; k < step; k++) sum += samples[i * step + k];
        low[i] = sum / step;
        power += low[i] * low[i];
    }
    if (Math.sqrt(power / n) < LOUD) return false;
    const hz = rate / step;
    const from = Math.floor(hz / 350);
    const to = Math.min(Math.ceil(hz / 80), n >> 1);
    let best = 0;
    for (let lag = from; lag <= to; lag++) {
        let cross = 0;
        let a = 0;
        let b = 0;
        for (let i = 0; i + lag < n; i++) {
            cross += low[i] * low[i + lag];
            a += low[i] * low[i];
            b += low[i + lag] * low[i + lag];
        }
        best = Math.max(best, cross / (Math.sqrt(a * b) || 1));
    }

    return best > 0.6;
}

/** Приймає заміри; true — людина говорить понад секунду, а від минулої підказки минула хвилина. */
export function speechWatch(): (voiced: boolean, now: number) => boolean {
    let recent: boolean[] = [];
    let hinted = -Infinity;

    return (voiced, now) => {
        recent = [...recent.slice(1 - FRAMES), voiced];
        if (
            now - hinted < HINT_EVERY ||
            recent.length < FRAMES ||
            recent.filter(Boolean).length < VOICED
        )
            return false;
        hinted = now;
        recent = [];

        return true;
    };
}

/** Трек LiveKit. Сирий трек потрібен, бо з шумодавом `mediaStreamTrack` — уже оброблений і без звуку. */
type Muted = {
    isMuted: boolean;
    mediaStreamTrack: MediaStreamTrack;
    _mediaStreamTrack?: MediaStreamTrack;
};

/**
 * Стежить за вимкненим мікрофоном розмови. Мікрофон, який браузер уже відпустив, знову не вмикаємо:
 * слухаємо лише копію живого треку. Повертає зупинку.
 */
export function watchMutedMic(
    track: () => unknown,
    onTalk: () => void,
): () => void {
    const push = speechWatch();
    let ctx: AudioContext | null = null;
    let copy: MediaStreamTrack | null = null;
    let analyser: AnalyserNode | null = null;
    let origin: MediaStreamTrack | null = null;
    const samples = new Float32Array(2048);
    const release = () => {
        copy?.stop();
        void ctx?.close().catch(() => undefined);
        copy = ctx = analyser = origin = null;
    };
    const timer = window.setInterval(() => {
        const mic = track() as Muted | null | undefined;
        const raw = mic?._mediaStreamTrack ?? mic?.mediaStreamTrack;
        if (!mic?.isMuted || !raw || raw.readyState !== 'live') {
            if (copy) release();

            return;
        }
        if (raw !== origin) {
            release();
            origin = raw;
            copy = raw.clone();
            copy.enabled = true;
            ctx = new AudioContext();
            analyser = ctx.createAnalyser();
            analyser.fftSize = samples.length;
            ctx.createMediaStreamSource(new MediaStream([copy])).connect(
                analyser,
            );
        }
        analyser!.getFloatTimeDomainData(samples);
        if (push(isVoice(samples, ctx!.sampleRate), Date.now())) onTalk();
    }, STEP);

    return () => {
        window.clearInterval(timer);
        release();
    };
}
