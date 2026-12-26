import type { AudioApp } from '../../../preload';
import { MAX_AUDIO_APPS } from '../../../main/record-pure';
import workletUrl from './pcm-worklet.js?url&no-inline';

export class ProgramChannel {
    readonly source: AudioWorkletNode;
    readonly volume: GainNode;
    readonly listen: GainNode;
    readonly track: MediaStreamAudioDestinationNode;
    private readonly meter: AnalyserNode;
    private readonly samples = new Float32Array(512);
    readonly settings = { gain: 1, muted: false, monitor: false, enabled: true };
    ended = false;

    constructor(readonly app: AudioApp, audio: AudioContext, mix: AudioNode) {
        this.source = new AudioWorkletNode(audio, 'gamecon-app-pcm', { numberOfInputs: 0, outputChannelCount: [2] });
        this.volume = audio.createGain();
        this.listen = audio.createGain();
        this.listen.gain.value = 0;
        this.track = audio.createMediaStreamDestination();
        this.meter = audio.createAnalyser();
        this.meter.fftSize = this.samples.length;
        this.source.connect(this.volume).connect(mix);
        this.volume.connect(this.track);
        this.volume.connect(this.meter);
        this.volume.connect(this.listen).connect(audio.destination);
    }

    get level(): number {
        this.meter.getFloatTimeDomainData(this.samples);
        let peak = 0;
        for (const x of this.samples) peak = Math.max(peak, Math.abs(x));
        return Math.min(peak, 1);
    }

    apply() {
        this.volume.gain.value = this.settings.muted || this.ended ? 0 : this.settings.gain;
        this.listen.gain.value = this.settings.monitor ? 1 : 0;
    }

    dispose() {
        this.source.port.postMessage(null);
        this.source.port.close();
        this.source.disconnect();
        this.volume.disconnect();
        this.listen.disconnect();
        this.track.stream.getTracks().forEach((t) => t.stop());
    }
}

// Канали існують тільки у відкритій студії. PID ніколи не відновлюється з диска.
export class AppMixer {
    readonly channels = new Map<number, ProgramChannel>();
    private loaded = false;
    private disposed = false;
    private timer = 0;
    private reading = false;
    busy = false;

    constructor(
        private audio: AudioContext,
        private mix: AudioNode,
        private locked: () => boolean,
        private changed: () => void,
    ) {}

    async add(app: AudioApp) {
        if (this.busy || this.disposed || this.locked() || this.channels.has(app.pid) || this.channels.size >= MAX_AUDIO_APPS) return;
        this.busy = true;
        this.changed();
        const api = window.gamecon.studio;
        try {
            await this.audio.resume();
            if (!this.loaded) await this.audio.audioWorklet.addModule(workletUrl);
            this.loaded = true;
            if (this.disposed || this.locked()) return;
            const channel = new ProgramChannel(app, this.audio, this.mix);
            try {
                await api.audioStart(app);
            } catch (error) {
                channel.dispose();
                throw error;
            }
            if (this.disposed || this.locked()) {
                channel.dispose();
                await api.audioStop(app.pid);
                return;
            }
            this.channels.set(app.pid, channel);
            if (!this.timer) this.timer = window.setInterval(() => void this.read(), 15);
        } finally {
            this.busy = false;
            if (!this.disposed) this.changed();
        }
    }

    private async read() {
        if (this.reading || this.disposed || this.audio.state !== 'running') return;
        this.reading = true;
        const current = [...this.channels.values()].filter((c) => !c.ended);
        try {
            const packets = await window.gamecon.studio.audioRead();
            for (const channel of current) {
                if (this.channels.get(channel.app.pid) !== channel) continue;
                const packet = packets.find((p) => p.pid === channel.app.pid);
                if (!packet || packet.ended) {
                    // Не повертати весь звук ПК, коли гра закрилася посеред ефіру.
                    channel.ended = true;
                    channel.apply();
                } else if (packet.pcm.length) {
                    const data = new Uint8Array(packet.pcm).buffer;
                    channel.source.port.postMessage(data, [data]);
                }
            }
        } catch {
            for (const c of current) {
                if (this.channels.get(c.app.pid) !== c) continue;
                c.ended = true;
                c.apply();
                void window.gamecon.studio.audioStop(c.app.pid).catch(() => undefined);
            }
        } finally {
            this.reading = false;
            if (![...this.channels.values()].some((c) => !c.ended)) this.pause();
        }
    }

    private pause() {
        window.clearInterval(this.timer);
        this.timer = 0;
    }

    remove(pid: number) {
        if (!this.disposed && this.locked()) return;
        const c = this.channels.get(pid);
        if (!c) return;
        this.channels.delete(pid);
        c.dispose();
        void window.gamecon.studio.audioStop(pid).catch(() => undefined);
        if (!this.channels.size) this.pause();
        if (!this.disposed) this.changed();
    }

    dispose() {
        this.disposed = true;
        for (const pid of this.channels.keys()) this.remove(pid);
    }
}
