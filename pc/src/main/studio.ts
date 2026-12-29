import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { appendFile, copyFile, mkdir, mkdtemp, rename, rm, statfs, writeFile } from 'node:fs/promises';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, session, shell, type WebContents } from 'electron';
import { registerChatHub } from './restream';
import { registerRemote } from './remote';
import { outputArgs } from './restream-pure';
import { MAX_AUDIO_APPS, TRACKS, finalFormat, muxArgs, type RecordFormat, recordName } from './record-pure';
import { ENCODERS, type EncoderId, encoderOf, parseEncoders, presetOf, probeArgs, uploadKbps, videoArgs } from './encoders';
import { API_ROOT } from './session';
import { STUDIO_HOTKEYS } from './studio-hotkeys';
import { cpuPercent, cpuTimes } from './pure';

/**
 * Студія LiveCast (як OBS): захоплення екранів і вікон, запис у файл і трансляція по RTMP
 * (Twitch, YouTube, свій сервер) через ffmpeg — поруч із публікацією в LiveCast (LiveKit, у рендерері).
 */
export function registerStudio(openStudio: () => void): void {
    // Камера, мікрофон і захоплення екрана — лише для сторінок самої програми.
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
        const own = wc.getURL().startsWith('file://') || wc.getURL().startsWith(process.env.ELECTRON_RENDERER_URL ?? '\u0000');
        callback(own && ['media', 'display-capture', 'mediaKeySystem', 'clipboard-sanitized-write', 'fullscreen', 'screen-wake-lock'].includes(permission));
    });

    ipcMain.handle('studio:open', () => openStudio());

    // Панель статистики: завантаження процесора з минулого запиту й вільне місце там, куди пишеться запис.
    let prevCpu = cpuTimes(cpus());
    ipcMain.handle('studio:system', async () => {
        const next = cpuTimes(cpus());
        const cpu = cpuPercent(prevCpu, next);
        prevCpu = next;
        const disk = await statfs(app.getPath('videos')).catch(() => null);
        return { cpu, diskFreeGb: disk ? (disk.bavail * disk.bsize) / 1024 ** 3 : null };
    });

    // Гарячі клавіші студії (Ctrl+Alt+…): діють і з гри, але лише поки студія відкрита й їх увімкнено.
    let hotkeysOwner: WebContents | null = null;
    const releaseHotkeys = (): void => {
        for (const h of STUDIO_HOTKEYS) if (globalShortcut.isRegistered(h.accelerator)) globalShortcut.unregister(h.accelerator);
        hotkeysOwner = null;
    };
    ipcMain.handle('studio:hotkeys', (e, on: boolean) => {
        releaseHotkeys();
        if (!on) return [];
        const owner = e.sender;
        hotkeysOwner = owner;
        owner.once('destroyed', () => hotkeysOwner === owner && releaseHotkeys());
        // Зайняті іншою програмою клавіші пропускаємо — повертаємо, які спрацюють.
        return STUDIO_HOTKEYS.filter((h) => globalShortcut.register(h.accelerator, () => owner.isDestroyed() || owner.send('studio:hotkey', h.action))).map((h) => h.accelerator);
    });

    // Екрани й вікна для джерела «Захоплення» (з мініатюрами для вибору).
    ipcMain.handle('capture:sources', async () => {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
        return sources.map((s) => ({ id: s.id, name: s.name, kind: s.id.startsWith('screen') ? 'screen' : 'window', thumbnail: s.thumbnail.toDataURL(), icon: s.appIcon?.toDataURL() ?? null }));
    });

    // Запис: зберегти готовий файл (webm) — у «Відео» або куди обере людина.
    ipcMain.handle('studio:save', async (e, bytes: ArrayBuffer, name: string) => {
        const win = BrowserWindow.fromWebContents(e.sender);
        const target = await dialog.showSaveDialog(win!, {
            title: 'Зберегти запис',
            defaultPath: join(app.getPath('videos'), name.replace(/[^\w.\-а-яіїєґА-ЯІЇЄҐ ]+/g, '_')),
            filters: [{ name: 'Відео WebM', extensions: ['webm'] }],
        });
        if (target.canceled || !target.filePath) return null;
        await writeFile(target.filePath, Buffer.from(bytes));
        return target.filePath;
    });

    // Запис потоком на диск (годинні записи не тримаємо в пам’яті): 0 — відео з міксом, далі — окремі доріжки звуку.
    // Після зупинки ffmpeg без перекодування відео складає MKV/MP4 з названими доріжками.
    const recDir = (folder?: string): string => folder || join(app.getPath('videos'), 'GameCon');
    const recordings = new Map<string, { dir: string; files: string[]; queue: Promise<unknown> }>();
    ipcMain.handle('studio:rec-open', async (_e, tracks: number) => {
        const dir = await mkdtemp(join(tmpdir(), 'gamecon-rec-'));
        const id = dir.slice(-12);
        recordings.set(id, { dir, files: Array.from({ length: 1 + Math.max(0, Math.min(TRACKS.length + MAX_AUDIO_APPS, tracks)) }, (_, i) => join(dir, `${i}.webm`)), queue: Promise.resolve() });
        return id;
    });
    ipcMain.on('studio:rec-chunk', (_e, id: string, track: number, bytes: ArrayBuffer) => {
        const r = recordings.get(id);
        const file = r?.files[track];
        if (!r || !file) return;
        r.queue = r.queue.then(() => appendFile(file, Buffer.from(bytes))).catch(() => undefined);
    });
    ipcMain.handle('studio:rec-close', async (_e, id: string, o: { format: RecordFormat; titles: string[]; startedAt: number; part: number; folder?: string }) => {
        const r = recordings.get(id);
        if (!r) return { ok: false, path: null, message: 'Запис не знайдено.' };
        recordings.delete(id);
        await r.queue;
        const extra = r.files.slice(1).map((path, i) => ({ path, title: o.titles[i] ?? `Доріжка ${i + 2}` }));
        const format = finalFormat(o.format, extra.length);
        const dir = recDir(o.folder);
        await mkdir(dir, { recursive: true });
        const out = join(dir, recordName(new Date(o.startedAt), o.part, format));
        const mux = format === 'webm' ? Promise.resolve(false) : new Promise<boolean>((resolve) => {
            const p = spawn(ffmpegPath(), muxArgs(r.files[0], extra, format, out), { windowsHide: true });
            p.on('error', () => resolve(false));
            p.on('close', (code) => resolve(code === 0));
        });
        let ok = await mux;
        let path = out;
        if (!ok) {
            // WebM або ffmpeg не впорався — зберігаємо сире відео, щоб запис не пропав.
            path = format === 'webm' ? out : out.replace(/\.\w+$/, '.webm');
            ok = await rename(r.files[0], path).then(() => true, () => copyFile(r.files[0], path).then(() => true, () => false));
        }
        await rm(r.dir, { recursive: true, force: true }).catch(() => undefined);
        return ok ? { ok: true, path, message: path.endsWith(`.${format}`) ? undefined : 'Не вдалося перепакувати — збережено як WebM.' } : { ok: false, path: null, message: 'Не вдалося зберегти запис.' };
    });
    ipcMain.handle('studio:rec-folder', async (e, current?: string) => {
        const win = BrowserWindow.fromWebContents(e.sender);
        const r = await dialog.showOpenDialog(win!, { title: 'Куди зберігати записи', defaultPath: recDir(current), properties: ['openDirectory', 'createDirectory'] });
        return r.canceled ? null : (r.filePaths[0] ?? null);
    });
    ipcMain.handle('studio:rec-show', async (_e, folder?: string) => {
        await mkdir(recDir(folder), { recursive: true }).catch(() => undefined);
        await shell.openPath(recDir(folder));
    });

    // RTMP: рендерер шле шматки webm (MediaRecorder), ffmpeg перепаковує в FLV/H.264+AAC для сервера.
    const ffmpegPath = (): string => {
        const bin = (require('ffmpeg-static') as string | null) ?? 'ffmpeg';
        return app.isPackaged ? bin.replace('app.asar', 'app.asar.unpacked') : bin;
    };
    // Одна адреса чи кілька (рестрім: Twitch, YouTube, Kick… одночасно через tee-муксер).
    // Які кодувальники справді працюють на цьому ПК: є у ffmpeg і кодують пробний кадр (драйвер, відеокарта).
    let encoders: Promise<EncoderId[]> | null = null;
    const run = (args: string[], ms: number): Promise<{ code: number | null; out: string }> =>
        new Promise((resolve) => {
            let out = '';
            const p = spawn(ffmpegPath(), args, { windowsHide: true });
            const t = setTimeout(() => p.kill(), ms);
            p.stdout.on('data', (c: Buffer) => (out += c.toString()));
            p.on('error', () => (clearTimeout(t), resolve({ code: -1, out })));
            p.on('close', (code) => (clearTimeout(t), resolve({ code, out })));
        });
    ipcMain.handle('studio:encoders', () => {
        encoders ??= run(['-hide_banner', '-encoders'], 8000).then(async ({ out }) => {
            const listed = parseEncoders(out);
            const works = await Promise.all(listed.map(async (id) => (id === 'x264' || (await run(probeArgs(id), 8000)).code === 0 ? id : null)));
            const ok = works.filter((id): id is EncoderId => id !== null);
            return ok.length > 0 ? ok : ['x264'];
        });
        return encoders.then((ids) => ENCODERS.filter((e) => ids.includes(e.id)).map(({ id, label }) => ({ id, label })));
    });

    // Тест швидкості: вивантажуємо 4 МБ на сервер GameCon і міряємо час — для поради бітрейту.
    ipcMain.handle('studio:speedtest', async () => {
        const body = new Uint8Array(4 * 1024 * 1024);
        for (let i = 0; i < body.length; i += 4096) body[i] = (i * 31) & 255;
        const started = performance.now();
        try {
            const res = await fetch(`${API_ROOT}/api/v1/pc/speedtest`, { method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' }, signal: AbortSignal.timeout(30000) });
            if (!res.ok) return { ok: false, message: res.status === 429 ? 'Забагато тестів — спробуйте за хвилину.' : 'Сервер не прийняв тест.' };
            return { ok: true, kbps: uploadKbps(body.length, performance.now() - started) };
        } catch {
            return { ok: false, message: 'Немає з’єднання із сервером або занадто повільно.' };
        }
    });

    // Дві «смуги» рестріму: основний вихід 16:9 і вертикальний 9:16 — кожна свій ffmpeg і свої адреси.
    const lanes = new Map<string, ChildProcessWithoutNullStreams>();
    const laneOf = (lane: unknown): 'main' | 'vertical' => (lane === 'vertical' ? 'vertical' : 'main');
    ipcMain.handle('rtmp:start', (e, urls: string | string[], bitrate: number, fps: number, codec?: { encoder?: string; preset?: string }, laneRaw?: string) => {
        const lane = laneOf(laneRaw);
        if (lanes.has(lane)) return { ok: false, message: 'Трансляція вже йде.' };
        const targets = (Array.isArray(urls) ? urls : [urls]).filter((u) => typeof u === 'string').slice(0, 8);
        if (targets.length === 0 || targets.some((u) => !/^rtmps?:\/\//.test(u))) return { ok: false, message: 'Адреса сервера має починатися з rtmp:// або rtmps://.' };
        const kbps = Math.max(1000, Math.min(12000, Math.round(bitrate)));
        const proc = spawn(ffmpegPath(), [
            '-hide_banner', '-loglevel', 'error',
            '-i', 'pipe:0',
            ...videoArgs(encoderOf(codec?.encoder), presetOf(codec?.preset), kbps, Math.max(10, Math.min(120, Math.round(fps)))),
            '-c:a', 'aac', '-b:a', '160k', '-ar', '48000',
            ...outputArgs(targets),
        ]);
        lanes.set(lane, proc);
        const sender = e.sender;
        proc.stderr.on('data', (chunk: Buffer) => {
            if (!sender.isDestroyed()) sender.send('rtmp:log', chunk.toString(), lane);
        });
        proc.on('close', (code) => {
            if (lanes.get(lane) === proc) lanes.delete(lane);
            if (!sender.isDestroyed()) sender.send('rtmp:closed', code, lane);
        });
        return { ok: true };
    });
    ipcMain.on('rtmp:chunk', (_e, bytes: ArrayBuffer, lane?: string) => {
        lanes.get(laneOf(lane))?.stdin.write(Buffer.from(bytes));
    });
    ipcMain.handle('rtmp:stop', (_e, lane?: string) => {
        const key = laneOf(lane);
        lanes.get(key)?.stdin.end();
        lanes.delete(key);
    });

    registerChatHub();
    registerRemote();
}
