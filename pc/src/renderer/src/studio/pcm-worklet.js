// Один канал WASAPI: PCM16 LE, стерео 48 кГц. Невеликий запас згладжує нерівномірність IPC.
class AppPcm extends AudioWorkletProcessor {
    constructor() {
        super();
        this.ring = new Int16Array(9600); // 100 мс
        this.write = 0;
        this.available = 0;
        this.playing = false;
        this.waited = 0;
        this.port.onmessage = ({ data }) => {
            if (data === null) {
                this.stopped = true;
                return;
            }
            const samples = new Int16Array(data);
            for (let i = 0; i < samples.length; i++) {
                this.ring[this.write] = samples[i];
                this.write = (this.write + 1) % this.ring.length;
            }
            this.available = Math.min(this.available + samples.length, this.ring.length);
        };
    }

    process(_, outputs) {
        if (this.stopped) return false;
        const [left, right] = outputs[0];
        if (!this.available) { this.playing = false; this.waited = 0; return true; }
        if (!this.playing && this.available < 3840 && (this.waited += left.length) < 1920) return true;
        this.playing = true;
        const n = this.ring.length;
        let read = (this.write - this.available + n) % n;
        for (let i = 0; i < left.length; i++) {
            if (this.available < 2) {
                this.playing = false;
                this.waited = 0;
                break;
            }
            left[i] = this.ring[read] / 32768;
            right[i] = this.ring[read + 1] / 32768;
            read = (read + 2) % n;
            this.available -= 2;
        }
        return true;
    }
}

registerProcessor('gamecon-app-pcm', AppPcm);
