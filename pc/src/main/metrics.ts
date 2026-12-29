import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cpus, freemem, totalmem } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';
import { cpuPercent, cpuTimes, fpsStats, nvidiaSmi, presentMonColumn } from './pure';
import { pingServer } from './ping';

export type Metrics = { fps: number | null; low: number | null; ping: number | null; cpu: number; gpu: number | null; gpuTemp: number | null; ram: number; at: number };

/**
 * Показники для оверлею в куті гри: процесор і пам’ять — з системи; відеокарта — через nvidia-smi (NVIDIA);
 * FPS — через Intel PresentMon (поруч із програмою чи в PATH), який читає кадри гри без втручання в неї;
 * пінг — до сервера гри (якщо відомий) чи до GameCon.
 */
export class MetricsSampler {
    private timer: NodeJS.Timeout | null = null;
    private prev = cpuTimes(cpus());
    private presentMon: ChildProcess | null = null;
    /** Часи кадрів за процесами (ядро знає лише заголовок вікна гри — беремо процес з найбільшою кількістю кадрів). */
    private frames = new Map<string, number[]>();
    private gpu: { gpu: number; temp: number | null } | null = null;
    private ping: number | null = null;
    private ticks = 0;
    private smi = true;
    pingTarget: { connect: string; multiplayer?: string } = { connect: 'gamecon.online:443' };

    constructor(private readonly emit: (m: Metrics) => void) {}

    get running(): boolean {
        return this.timer !== null;
    }

    start(): void {
        if (this.timer) return;
        this.prev = cpuTimes(cpus());
        this.startPresentMon();
        this.timer = setInterval(() => void this.tick(), 1000);
    }

    stop(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
        this.presentMon?.kill();
        this.presentMon = null;
        this.frames.clear();
    }

    private presentMonPath(): string | null {
        const bundled = join(app.isPackaged ? process.resourcesPath : app.getAppPath(), 'resources', 'PresentMon.exe');
        return existsSync(bundled) ? bundled : process.platform === 'win32' ? 'PresentMon.exe' : null;
    }

    private startPresentMon(): void {
        const bin = this.presentMonPath();
        if (!bin) return;
        // PresentMon 2.x: кадри всіх процесів у stdout (CSV), без власного вікна.
        const child = spawn(bin, ['--output_stdout', '--stop_existing_session', '--no_console_stats', '--exclude', 'dwm.exe', '--exclude', 'GameCon.exe'], { windowsHide: true });
        child.on('error', () => (this.presentMon = null));
        let column = -1;
        let appColumn = -1;
        let rest = '';
        child.stdout?.on('data', (chunk: Buffer) => {
            const lines = (rest + chunk.toString()).split(/\r?\n/);
            rest = lines.pop() ?? '';
            for (const line of lines) {
                if (column < 0) {
                    column = presentMonColumn(line);
                    appColumn = line.split(',').map((c) => c.trim()).indexOf('Application');
                    continue;
                }
                const cells = line.split(',');
                const ms = Number(cells[column]);
                const name = appColumn >= 0 ? (cells[appColumn] ?? '') : '';
                if (!Number.isFinite(ms)) continue;
                const list = this.frames.get(name) ?? [];
                if (list.length < 5000) list.push(ms);
                this.frames.set(name, list);
            }
        });
        this.presentMon = child;
    }

    private async tick(): Promise<void> {
        this.ticks++;
        const next = cpuTimes(cpus());
        const cpu = cpuPercent(this.prev, next);
        this.prev = next;
        if (this.smi && this.ticks % 2 === 0) {
            execFile('nvidia-smi', ['--query-gpu=utilization.gpu,temperature.gpu', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 3000 }, (err, out) => {
                if (err) this.smi = false;
                else this.gpu = nvidiaSmi(String(out));
            });
        }
        if (this.ticks % 5 === 1) {
            void pingServer(this.pingTarget.connect, this.pingTarget.multiplayer).then((r) => (this.ping = r?.ping_ms ?? null));
        }
        const busiest = [...this.frames.values()].sort((a, b) => b.length - a.length)[0] ?? [];
        const stats = fpsStats(busiest);
        this.frames.clear();
        this.emit({
            fps: stats?.fps ?? null,
            low: stats?.low ?? null,
            ping: this.ping,
            cpu,
            gpu: this.gpu?.gpu ?? null,
            gpuTemp: this.gpu?.temp ?? null,
            ram: Math.round(100 * (1 - freemem() / totalmem())),
            at: Date.now(),
        });
    }
}
