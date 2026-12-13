import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { createRequire } from 'node:module';
import { release } from 'node:os';
import type { Addon, LoopbackCapture } from 'loopback-capture';
import type { AudioApp } from '../preload';
import type { Core } from './native';
import { MAX_AUDIO_APPS } from './record-pure';

const load = createRequire(__filename);
const limit = 48000 * 4 / 10; // Не більше 100 мс стерео PCM16 на програму.

const wasapi = {
    supported: () => process.platform === 'win32' && process.arch === 'x64' && Number(release().split('.')[2]) >= 20348,
    create: () => {
        const addon = load('loopback-capture/prebuilds/win32-x64/loopback_capture_addon.node') as Addon;
        return new addon.LoopbackCapture();
    },
};

export function registerAppAudio(owner: WebContents, core: Pick<Core, 'audioApps' | 'audioAppAlive'>, driver = wasapi): void {
    type Session = { capture: LoopbackCapture; app: AudioApp; chunks: Buffer[]; bytes: number };
    const sessions = new Map<number, Session>();
    const handlers: string[] = [];
    let generation = 0;

    function stop(pid: number) {
        const session = sessions.get(pid);
        if (!session) return;
        sessions.delete(pid);
        try {
            session.capture.stop();
        } catch {
            // WASAPI може завершити сеанс раніше, якщо програма закрилася.
        }
    }

    function reset() {
        generation++;
        for (const pid of sessions.keys()) stop(pid);
    }

    function handle<T extends unknown[]>(name: string, fn: (...args: T) => unknown) {
        handlers.push(name);
        ipcMain.handle(name, (event: IpcMainInvokeEvent, ...args: T) => {
            if (event.sender !== owner || event.senderFrame !== owner.mainFrame || !owner.getURL().endsWith('#/studio')) {
                throw new Error('Доступно лише у студії LiveCast.');
            }
            return fn(...args);
        });
    }

    async function list() {
        if (!driver.supported()) {
            throw new Error('Потрібна Windows x64, збірка 20348 або новіша.');
        }
        return (await core.audioApps()).filter((a) => a.pid !== process.pid && a.pid !== owner.getOSProcessId());
    }

    handle('studio:audio-apps', list);
    handle('studio:audio-start', async (requested: AudioApp) => {
        const current = generation;
        const app = (await list()).find((a) => a.pid === requested.pid && a.started === requested.started);
        if (current !== generation || !app || !core.audioAppAlive(app.pid, app.started)) throw new Error('Оновіть список програм.');
        if (sessions.size >= MAX_AUDIO_APPS || sessions.has(app.pid)) throw new Error('Канал недоступний.');
        const capture = driver.create();
        const session: Session = { capture, app, chunks: [], bytes: 0 };
        sessions.set(app.pid, session);
        try {
            capture.start(app.pid, (packet) => {
                if (sessions.get(app.pid) !== session || packet.length === 0) return;
                const chunk = packet.subarray(Math.max(0, packet.length - limit));
                session.chunks.push(chunk);
                session.bytes += chunk.length;
                while (session.bytes > limit) session.bytes -= session.chunks.shift()!.length;
            });
        } catch {
            stop(app.pid);
            throw new Error('Не вдалося захопити звук програми.');
        }
    });
    handle('studio:audio-stop', stop);
    // Один запит на всі канали. Коли рендерер зайнятий, черга IPC не росте.
    handle('studio:audio-read', () => Array.from(sessions.values(), (s) => {
        const pcm = Buffer.concat(s.chunks, s.bytes);
        s.chunks = [];
        s.bytes = 0;
        const ended = s.capture.lastError != null;
        if (ended) stop(s.app.pid);
        return { pid: s.app.pid, pcm, ended };
    }));

    const check = setInterval(() => {
        for (const [pid, s] of sessions) {
            if (!core.audioAppAlive(pid, s.app.started)) stop(pid);
        }
    }, 1500);
    owner.on('did-start-loading', reset);
    owner.on('render-process-gone', reset);
    owner.once('destroyed', () => {
        clearInterval(check);
        reset();
        for (const name of handlers) ipcMain.removeHandler(name);
    });
}
