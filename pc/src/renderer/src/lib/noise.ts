import {
    loadRnnoise,
    RnnoiseWorkletNode,
} from '@sapphi-red/web-noise-suppressor';
import rnnoiseWasmPath from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasmPath from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import rnnoiseWorkletPath from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import type {
    AudioProcessorOptions,
    LocalAudioTrack,
    Track,
    TrackProcessor,
} from 'livekit-client';

/**
 * Три рівні шумодава голосу (сайт і ПК-програма — однаковий файл):
 * - standard — вбудований у браузер (WebRTC), найлегший;
 * - rnnoise — RNNoise у WASM: прибирає гул, вентилятор, клавіатуру; легкий;
 * - deep — DeepFilterNet3: найкраще гасить різкі звуки, голос природніший; важчий, модель з нашого сервера.
 * Якщо «deep» не завантажився або пристрій не тягне — тихо падаємо на rnnoise, далі на standard.
 */
export type NoiseLevel = 'standard' | 'rnnoise' | 'deep';

let rnnoiseWasm: Promise<ArrayBuffer> | null = null;

class RnnoiseProcessor implements TrackProcessor<
    Track.Kind.Audio,
    AudioProcessorOptions
> {
    name = 'gc-rnnoise';
    processedTrack?: MediaStreamTrack;
    private ctx: AudioContext | null = null;
    private node: RnnoiseWorkletNode | null = null;

    async init(opts: AudioProcessorOptions): Promise<void> {
        const ctx = new AudioContext({ sampleRate: 48000 });
        rnnoiseWasm ??= loadRnnoise({
            url: rnnoiseWasmPath,
            simdUrl: rnnoiseSimdWasmPath,
        });
        const wasmBinary = await rnnoiseWasm;
        await ctx.audioWorklet.addModule(rnnoiseWorkletPath);
        const source = ctx.createMediaStreamSource(
            new MediaStream([opts.track]),
        );
        const node = new RnnoiseWorkletNode(ctx, {
            wasmBinary,
            maxChannels: 1,
        });
        const dest = ctx.createMediaStreamDestination();
        source.connect(node).connect(dest);
        this.ctx = ctx;
        this.node = node;
        this.processedTrack = dest.stream.getAudioTracks()[0];
    }

    async restart(opts: AudioProcessorOptions): Promise<void> {
        await this.destroy();
        await this.init(opts);
    }

    async destroy(): Promise<void> {
        this.node?.destroy();
        this.node = null;
        await this.ctx?.close().catch(() => undefined);
        this.ctx = null;
        this.processedTrack = undefined;
    }
}

async function deepProcessor(
    baseUrl: string,
): Promise<TrackProcessor<Track.Kind.Audio, AudioProcessorOptions>> {
    const { DeepFilterNoiseFilter } =
        await import('deepfilternet3-noise-filter');
    const proc = DeepFilterNoiseFilter({
        sampleRate: 48000,
        noiseReductionLevel: 80,
        assetConfig: { cdnUrl: new URL(baseUrl, location.href).href },
    });

    return proc as unknown as TrackProcessor<
        Track.Kind.Audio,
        AudioProcessorOptions
    >;
}

/** Чи треба браузерний шумодав: для rnnoise/deep — ні, щоб не обробляти голос двічі. */
export const browserNoise = (on: boolean, level: NoiseLevel): boolean =>
    on && level === 'standard';

/**
 * Ставить обробник на мікрофон. Повертає рівень, який реально працює.
 * `deepUrl` — адреса файлів DeepFilterNet на нашому сервері (null — модель ще не завантажена).
 */
export async function applyNoise(
    track: LocalAudioTrack | undefined,
    on: boolean,
    level: NoiseLevel,
    deepUrl: string | null,
): Promise<NoiseLevel> {
    if (!track) return 'standard';
    if (!on || level === 'standard') {
        if (track.getProcessor())
            await track.stopProcessor().catch(() => undefined);

        return 'standard';
    }
    if (typeof AudioWorkletNode === 'undefined') return 'standard';
    if (level === 'deep' && deepUrl) {
        try {
            await track.setProcessor(await deepProcessor(deepUrl));

            return 'deep';
        } catch {
            // Модель не завантажилась чи браузер не тягне — пробуємо RNNoise.
        }
    }
    try {
        await track.setProcessor(new RnnoiseProcessor());

        return 'rnnoise';
    } catch {
        return 'standard';
    }
}
