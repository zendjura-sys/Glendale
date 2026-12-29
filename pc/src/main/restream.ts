import { ipcMain, type WebContents } from 'electron';
import { pushRemoteChat } from './remote';
import { type ChatLine, kickSlug, parseKickEvent, parseTwitchLine, parseYoutubeChat, type Platform, twitchChannel, youtubeBootstrap, youtubeTarget } from './restream-pure';

/**
 * Спільний чат рестріму (група 8C): читаємо публічні чати Twitch, YouTube і Kick без ключів
 * і шлемо в студію однією стрічкою. Мережа — тут, у головному процесі (CSP рендерера її не пускає).
 */
type Source = { platform: Platform; channel: string };
type Status = { platform: Platform; state: 'connecting' | 'live' | 'error'; message?: string };

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

class ChatHub {
    private stops: (() => void)[] = [];
    private seen = new Set<string>();

    constructor(private readonly sender: WebContents) {}

    private emit(line: ChatLine): void {
        const key = `${line.platform}:${line.id}`;
        if (this.seen.has(key)) return;
        this.seen.add(key);
        if (this.seen.size > 2000) this.seen = new Set([...this.seen].slice(-1000));
        pushRemoteChat({ platform: line.platform, author: line.author, text: line.text, at: line.at });
        if (!this.sender.isDestroyed()) this.sender.send('chat:message', line);
    }

    private status(s: Status): void {
        if (!this.sender.isDestroyed()) this.sender.send('chat:status', s);
    }

    start(sources: Source[]): void {
        for (const s of sources.slice(0, 6)) {
            this.status({ platform: s.platform, state: 'connecting' });
            const fail = (e: unknown): void => this.status({ platform: s.platform, state: 'error', message: e instanceof Error ? e.message : String(e) });
            try {
                if (s.platform === 'twitch') this.stops.push(this.twitch(s.channel));
                else if (s.platform === 'kick') void this.kick(s.channel).then((stop) => this.stops.push(stop), fail);
                else if (s.platform === 'youtube') this.stops.push(this.youtube(s.channel, fail));
            } catch (e) {
                fail(e);
            }
        }
    }

    stop(): void {
        for (const s of this.stops) s();
        this.stops = [];
    }

    /** Twitch: анонімний вхід в IRC по WebSocket (justinfan), лише читання. */
    private twitch(input: string): () => void {
        const channel = twitchChannel(input);
        if (!channel) throw new Error('Невідомий канал Twitch.');
        let closed = false;
        let ws: WebSocket | null = null;
        const connect = (): void => {
            ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
            ws.onopen = () => {
                ws?.send('CAP REQ :twitch.tv/tags');
                ws?.send('PASS SCHMOOPIIE');
                ws?.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
                ws?.send(`JOIN #${channel}`);
                this.status({ platform: 'twitch', state: 'live' });
            };
            ws.onmessage = (ev) => {
                for (const line of String(ev.data).split('\r\n')) {
                    if (line.startsWith('PING')) ws?.send(line.replace('PING', 'PONG'));
                    const msg = parseTwitchLine(line);
                    if (msg) this.emit(msg);
                }
            };
            ws.onclose = () => {
                if (!closed) setTimeout(connect, 5000);
            };
        };
        connect();

        return () => {
            closed = true;
            ws?.close();
        };
    }

    /** Kick: id чат-кімнати з публічного API, далі — Pusher. */
    private async kick(input: string): Promise<() => void> {
        const slug = kickSlug(input);
        if (!slug) throw new Error('Невідомий канал Kick.');
        const res = await fetch(`https://kick.com/api/v2/channels/${slug}`, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
        const room = ((await res.json()) as { chatroom?: { id?: number } }).chatroom?.id;
        if (!room) throw new Error('Канал Kick не знайдено.');
        let closed = false;
        let ws: WebSocket | null = null;
        const connect = (): void => {
            ws = new WebSocket('wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0&flash=false');
            ws.onopen = () => {
                ws?.send(JSON.stringify({ event: 'pusher:subscribe', data: { auth: '', channel: `chatrooms.${room}.v2` } }));
                this.status({ platform: 'kick', state: 'live' });
            };
            ws.onmessage = (ev) => {
                const raw = String(ev.data);
                if (raw.includes('pusher:ping')) ws?.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
                const msg = parseKickEvent(raw);
                if (msg) this.emit(msg);
            };
            ws.onclose = () => {
                if (!closed) setTimeout(connect, 5000);
            };
        };
        connect();

        return () => {
            closed = true;
            ws?.close();
        };
    }

    /** YouTube: сторінка live_chat дає ключ і перший крок, далі опитуємо get_live_chat. */
    private youtube(input: string, fail: (e: unknown) => void): () => void {
        const target = youtubeTarget(input);
        if (!target) throw new Error('Невідомий ефір YouTube.');
        let closed = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        const run = async (): Promise<void> => {
            let video = 'video' in target ? target.video : null;
            if (!video && 'handle' in target) {
                const html = await (await fetch(`https://www.youtube.com/${target.handle}/live`, { headers: { 'User-Agent': UA } })).text();
                video = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/)?.[1] ?? null;
            }
            if (!video) throw new Error('Зараз на каналі немає ефіру.');
            const page = await (await fetch(`https://www.youtube.com/live_chat?is_popout=1&v=${video}`, { headers: { 'User-Agent': UA } })).text();
            const boot = youtubeBootstrap(page);
            if (!boot) throw new Error('Чат ефіру YouTube недоступний.');
            this.status({ platform: 'youtube', state: 'live' });
            let continuation: string | null = boot.continuation;
            const poll = async (): Promise<void> => {
                if (closed || !continuation) return;
                try {
                    const res = await fetch(`https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=${boot.key}`, {
                        method: 'POST',
                        headers: { 'User-Agent': UA, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: boot.version } }, continuation }),
                    });
                    const r = parseYoutubeChat(await res.json());
                    r.lines.forEach((l) => this.emit(l));
                    continuation = r.continuation ?? continuation;
                    timer = setTimeout(() => void poll(), r.timeoutMs);
                } catch {
                    timer = setTimeout(() => void poll(), 8000);
                }
            };
            await poll();
        };
        run().catch(fail);

        return () => {
            closed = true;
            if (timer) clearTimeout(timer);
        };
    }
}

export function registerChatHub(): void {
    let hub: ChatHub | null = null;
    ipcMain.handle('chat:start', (e, sources: Source[]) => {
        hub?.stop();
        hub = new ChatHub(e.sender);
        hub.start(Array.isArray(sources) ? sources.filter((s) => s && typeof s.channel === 'string' && s.channel.trim() !== '') : []);
    });
    ipcMain.handle('chat:stop', () => {
        hub?.stop();
        hub = null;
    });
}
