// gamecon.js — клієнт ботів GameCon без залежностей: шлюз реального часу (WebSocket), REST-запити,
// підпис взаємодій і вебхуків. Аналог discord.js для GameCon.
import { createHmac, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { EventEmitter } from 'node:events';

export const API = process.env.GAMECON_API ?? 'https://gamecon.online/api/bot/v10';

/** Ed25519: X-Signature-Ed25519 від (X-Signature-Timestamp + сире тіло), ключ — з порталу (hex). */
export function verifyInteraction(rawBody, signature, timestamp, publicKeyHex) {
    if (!signature || !timestamp || !publicKeyHex) return false;
    try {
        const key = createPublicKey({
            key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKeyHex, 'hex')]),
            format: 'der',
            type: 'spki',
        });
        return verify(null, Buffer.concat([Buffer.from(timestamp), rawBody]), key, Buffer.from(signature, 'hex'));
    } catch {
        return false;
    }
}

/** Вебхук подій: X-GameCon-Signature = "sha256=" + HMAC-SHA256(секрет, "timestamp.тіло"). */
export function verifyWebhook(rawBody, signature, timestamp, secret) {
    if (!signature || !timestamp || !secret) return false;
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false; // захист від повторів
    const expected = 'sha256=' + createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
}

/** REST-запит від імені бота. reason — причина для журналу групи (модерація). */
export function api(method, path, body, reason) {
    return request(API, process.env.GAMECON_TOKEN, method, path, body, reason);
}

async function request(base, token, method, path, body, reason) {
    const headers = { Authorization: `Bot ${token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(reason);
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.status === 429) {
        const wait = Number(res.headers.get('Retry-After') ?? 1);
        await new Promise((r) => setTimeout(r, wait * 1000));
        return request(base, token, method, path, body, reason);
    }
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
}

/** Надіслати повідомлення в канал у будь-який час (не у відповідь на взаємодію). */
export const send = (channelId, message) =>
    api('POST', `/channels/${channelId}/messages`, typeof message === 'string' ? { content: message } : message);

/** Типи відповідей на взаємодію. */
export const Reply = { PONG: 1, MESSAGE: 4, DEFER: 5, ACK_BUTTON: 6, UPDATE: 7 };

/** Прапорець «бачить лише той, хто викликав». */
export const EPHEMERAL = 64;

/** MESSAGE_CREATE → messageCreate */
const eventName = (t) => t.toLowerCase().replace(/_([a-z])/g, (_, c) => c.toUpperCase());

/** Взаємодія зі шлюзу: відповісти, відкласти, дописати чи змінити повідомлення з кнопкою. */
export class Interaction {
    constructor(client, raw) {
        Object.assign(this, raw);
        Object.defineProperty(this, 'client', { value: client });
    }

    get author() {
        return this.member?.user ?? this.user;
    }

    option(name) {
        return this.data?.options?.find((o) => o.name === name)?.value;
    }

    /** Будь-яка відповідь у форматі Discord: { type, data }. */
    respond(response) {
        return fetch(`${this.client.apiUrl}/interactions/${this.id}/${this.token}/callback`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(response),
        }).then((res) => {
            if (!res.ok) throw new Error(`callback: ${res.status}`);
        });
    }

    reply(message) {
        return this.respond({ type: Reply.MESSAGE, data: typeof message === 'string' ? { content: message } : message });
    }

    defer(ephemeral = false) {
        return this.respond({ type: Reply.DEFER, data: ephemeral ? { flags: EPHEMERAL } : {} });
    }

    update(message) {
        return this.respond({ type: Reply.UPDATE, data: typeof message === 'string' ? { content: message } : message });
    }

    followUp(message) {
        return fetch(`${this.client.apiUrl}/webhooks/${this.application_id}/${this.token}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(typeof message === 'string' ? { content: message } : message),
        }).then((res) => res.json());
    }
}

/**
 * Клієнт шлюзу: тримає WebSocket із GameCon і перетворює події на виклики on(...).
 *
 *   const client = new Client();
 *   client.on('ready', (me) => console.log('Увійшов як', me.username));
 *   client.on('messageCreate', (m) => m.content === '!ping' && client.send(m.channel_id, 'Понг!'));
 *   client.on('interaction', (i) => i.reply('Привіт!'));
 *   client.login();
 *
 * Події: ready, raw, interaction, messageCreate, messageUpdate, messageDelete, guildCreate, guildDelete,
 * reconnecting, error. Після обриву клієнт сам перепідключається й дочитує пропущене (до 24 годин).
 */
export class Client extends EventEmitter {
    constructor({ token = process.env.GAMECON_TOKEN, apiUrl = API } = {}) {
        super();
        this.token = token;
        this.apiUrl = apiUrl;
        this.seq = 0;
        this.user = null;
        this.attempt = 0;
        this.closed = false;
        this.queue = Promise.resolve();
    }

    rest(method, path, body, reason) {
        return request(this.apiUrl, this.token, method, path, body, reason);
    }

    send(channelId, message) {
        return this.rest('POST', `/channels/${channelId}/messages`, typeof message === 'string' ? { content: message } : message);
    }

    /** Відповісти на повідомлення людини (з цитатою). */
    reply(message, content) {
        const body = typeof content === 'string' ? { content } : content;
        return this.send(message.channel_id, { ...body, message_reference: { message_id: message.id } });
    }

    async login() {
        if (typeof WebSocket !== 'function') throw new Error('gamecon.js: потрібен Node.js 22+ (вбудований WebSocket).');
        this.user = await this.rest('GET', '/users/@me');
        this.gateway = await this.rest('GET', '/gateway/bot');
        if (!this.seq) this.seq = this.gateway.seq;
        this.connect();
        return this;
    }

    destroy() {
        this.closed = true;
        clearInterval(this.pinger);
        this.ws?.close();
    }

    connect() {
        const ws = new WebSocket(this.gateway.url);
        this.ws = ws;
        this.alive = true;
        ws.addEventListener('message', (event) => {
            this.alive = true;
            let msg;
            try {
                msg = JSON.parse(event.data);
            } catch {
                return;
            }
            this.queue = this.queue.then(() => this.frame(msg)).catch((error) => this.emit('error', error));
        });
        ws.addEventListener('close', () => this.reconnect());
        ws.addEventListener('error', () => {});
    }

    reconnect() {
        clearInterval(this.pinger);
        if (this.closed) return;
        const delay = Math.min(30_000, 1000 * 2 ** this.attempt++) + Math.random() * 1000;
        this.emit('reconnecting', Math.round(delay));
        setTimeout(() => !this.closed && this.connect(), delay);
    }

    async frame(msg) {
        const data = typeof msg.data === 'string' ? JSON.parse(msg.data) : msg.data;
        switch (msg.event) {
            case 'pusher:connection_established': {
                const auth = await this.rest('POST', '/gateway/auth', { socket_id: data.socket_id, channel_name: this.gateway.channel });
                this.ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { channel: this.gateway.channel, auth: auth.auth } }));
                // Серцебиття: якщо за activity_timeout нічого не прийшло — пінг; без відповіді — перепідключення.
                const every = Math.max(10, Number(data.activity_timeout ?? 30)) * 1000;
                clearInterval(this.pinger);
                this.pinger = setInterval(() => {
                    if (!this.alive) return this.ws.close();
                    this.alive = false;
                    this.ws.send(JSON.stringify({ event: 'pusher:ping', data: {} }));
                }, every);
                break;
            }
            case 'pusher_internal:subscription_succeeded': {
                const first = this.attempt === 0 && !this.readyOnce;
                this.attempt = 0;
                await this.resume();
                if (first) {
                    this.readyOnce = true;
                    this.emit('ready', this.user);
                }
                break;
            }
            case 'pusher:ping':
                this.ws.send(JSON.stringify({ event: 'pusher:pong', data: {} }));
                break;
            case 'pusher:error':
                this.emit('error', new Error(`gateway: ${data?.message ?? 'помилка'}`));
                break;
            case 'dispatch':
                await this.dispatch(data);
                break;
        }
    }

    async dispatch(frame) {
        if (frame.s <= this.seq) return;
        if (frame.s > this.seq + 1 || frame.partial) {
            // Пропустили щось або кадр завеликий — дочитуємо з REST по порядку.
            await this.resume();
            return;
        }
        this.seq = frame.s;
        this.deliver(frame.t, frame.d);
    }

    async resume() {
        for (;;) {
            const page = await this.rest('GET', `/gateway/events?after=${this.seq}`);
            for (const event of page.events) {
                this.seq = event.s;
                this.deliver(event.t, event.d);
            }
            if (!page.more || page.events.length === 0) return;
        }
    }

    deliver(t, d) {
        this.emit('raw', { t, d });
        if (t === 'INTERACTION_CREATE') {
            this.emit('interaction', new Interaction(this, d));
            return;
        }
        this.emit(eventName(t), d);
    }
}
