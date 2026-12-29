import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { networkInterfaces } from 'node:os';
import { ipcMain, type WebContents } from 'electron';
import QRCode from 'qrcode';
import { lanAddresses, REMOTE_PORT, remoteAction, remotePage, type RemoteChat, type RemoteState, tokenOk } from './remote-pure';

/** Останні повідомлення спільного чату — для пульта (наповнює ChatHub у restream.ts). */
export const remoteChat: RemoteChat[] = [];
export function pushRemoteChat(line: RemoteChat): void {
    remoteChat.push(line);
    if (remoteChat.length > 60) remoteChat.splice(0, remoteChat.length - 60);
}

/**
 * Пульт студії з телефона: HTTP-сервер у локальній мережі з одноразовим токеном у посиланні (QR).
 * Дії йдуть у студію тим самим каналом, що й гарячі клавіші; стан студія надсилає сама.
 * Сервер живе, поки пульт увімкнено й вікно студії відкрите.
 */
export function registerRemote(): void {
    let server: Server | null = null;
    let owner: WebContents | null = null;
    let generation = 0;
    let state: RemoteState | null = null;
    const stop = (): void => {
        generation++;
        server?.close();
        server = null;
        owner?.off('destroyed', stop);
        owner = null;
        state = null;
    };

    ipcMain.on('studio:remote-state', (e, next: RemoteState) => {
        if (e.sender === owner) state = next;
    });

    ipcMain.handle('studio:remote', async (e, on: boolean) => {
        stop();
        if (!on) return null;
        const [address] = lanAddresses(networkInterfaces());
        if (!address) return { ok: false, message: 'ПК не в локальній мережі — підключіться до Wi-Fi чи кабелю.' };
        const session = generation;
        owner = e.sender;
        owner.once('destroyed', stop);
        const token = randomBytes(16).toString('hex');
        const srv = createServer((req, res) => {
            const send = (code: number, body: string, type = 'text/plain; charset=utf-8'): void => {
                res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
                res.end(body);
            };
            if (generation !== session || !tokenOk(req.url, token)) return send(403, 'Посилання застаріло — відскануйте QR у студії ще раз.');
            const path = new URL(req.url ?? '/', 'http://x').pathname;
            if (req.method === 'GET' && path === '/') return send(200, remotePage(token), 'text/html; charset=utf-8');
            if (req.method === 'GET' && path === '/state') return send(200, JSON.stringify({ state, chat: remoteChat.slice(-30) }), 'application/json');
            if (req.method === 'POST' && path === '/action') {
                let body = '';
                req.on('data', (c: Buffer) => {
                    body += c.toString();
                    if (body.length > 256) req.destroy();
                });
                req.on('end', () => {
                    const action = remoteAction(body);
                    if (generation !== session || !action || !owner || owner.isDestroyed()) return send(400, 'Невідома дія.');
                    owner.send('studio:hotkey', action);
                    send(204, '');
                });
                return;
            }
            send(404, 'Не знайдено.');
        });
        // Слухаємо лише адресу з QR. Якщо порт зайнятий, ОС вибере вільний.
        const listen = (port: number) => new Promise<number>((resolve, reject) => {
            const failed = (err: Error) => {
                srv.off('listening', ready);
                reject(err);
            };
            const ready = () => {
                srv.off('error', failed);
                resolve((srv.address() as { port: number }).port);
            };
            srv.once('error', failed);
            srv.once('listening', ready);
            srv.listen(port, address);
        });
        try {
            const port = await listen(REMOTE_PORT).catch((err: NodeJS.ErrnoException) => {
                if (err.code !== 'EADDRINUSE') throw err;
                return listen(0);
            });
            if (generation !== session) {
                srv.close();
                return null;
            }
            server = srv;
            const url = `http://${address}:${port}/?t=${token}`;
            const qr = await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#131313', light: '#ffffff' } });
            return generation === session ? { ok: true, url, qr } : null;
        } catch {
            if (generation === session) stop();
            return { ok: false, message: 'Не вдалося запустити пульт. Перевірте підключення ПК до локальної мережі.' };
        }
    });
}
