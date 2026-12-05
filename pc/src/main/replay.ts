import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, ipcMain } from 'electron';
import { replayPlan, type Segment } from './pure';

type Collected = { segments: { start: number; end: number; data: ArrayBuffer }[] };

/**
 * Повтор останніх 30 секунд: прихована сторінка /replay безперервно пише екран гри шматками по 10 с
 * (тримає останні 4). Гаряча клавіша — забираємо шматки, ffmpeg склеює їх без перекодування,
 * а сервер обрізає останні 30 секунд і стискає кліп для «Моментів».
 */
export class ReplayBuffer {
    private pending = new Map<number, (c: Collected) => void>();
    private seq = 0;

    constructor(private readonly target: () => Electron.WebContents | null) {
        ipcMain.on('replay:segments', (_e, id: number, collected: Collected) => {
            this.pending.get(id)?.(collected);
            this.pending.delete(id);
        });
    }

    private collect(): Promise<Collected | null> {
        const wc = this.target();
        if (!wc || wc.isDestroyed()) return Promise.resolve(null);
        const id = ++this.seq;
        return new Promise((resolve) => {
            this.pending.set(id, resolve);
            wc.send('replay:collect', id);
            setTimeout(() => {
                if (this.pending.delete(id)) resolve(null);
            }, 8000);
        });
    }

    /** Склеєне відео (webm) і де в ньому останні 30 секунд. */
    async clip(): Promise<{ data: Buffer; start: number; end: number } | null> {
        const collected = await this.collect();
        const segments = collected?.segments ?? [];
        const plan = replayPlan(segments.map((s): Segment => ({ start: s.start, end: s.end })), 30);
        if (!plan) return null;
        const dir = await mkdtemp(join(app.getPath('temp'), 'gamecon-replay-'));
        try {
            const files: string[] = [];
            for (const i of plan.use) {
                const file = join(dir, `part-${files.length}.webm`);
                await writeFile(file, Buffer.from(segments[i].data));
                files.push(file);
            }
            const list = join(dir, 'list.txt');
            await writeFile(list, files.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
            const out = join(dir, 'replay.webm');
            const ok = await new Promise<boolean>((resolve) => {
                const ff = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-y', out], { windowsHide: true });
                ff.on('error', () => resolve(false));
                ff.on('close', (code) => resolve(code === 0));
            });
            // Без ffmpeg — хоча б останній шматок (до 10 с) як є.
            const data = ok ? await readFile(out) : Buffer.from(segments[plan.use[plan.use.length - 1]].data);
            const start = ok ? plan.skip : 0;
            const end = ok ? plan.skip + plan.duration : (segments[plan.use[plan.use.length - 1]].end - segments[plan.use[plan.use.length - 1]].start) / 1000;
            return { data, start, end: Math.max(start + 1, end) };
        } finally {
            void rm(dir, { recursive: true, force: true });
        }
    }
}

export function ffmpegPath(): string {
    const bin = (require('ffmpeg-static') as string | null) ?? 'ffmpeg';
    return app.isPackaged ? bin.replace('app.asar', 'app.asar.unpacked') : bin;
}
