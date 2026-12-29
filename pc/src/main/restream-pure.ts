/**
 * Рестрім ПК-студії (група 8C): чиста логіка без Electron і мережі, щоб її перевіряли тести.
 * Один ефір — на кілька RTMP одразу (ffmpeg tee), чати Twitch, YouTube і Kick — однією стрічкою.
 */

export type Platform = 'twitch' | 'youtube' | 'kick' | 'facebook' | 'custom';

export type Destination = {
    id: string;
    platform: Platform;
    /** Адреса сервера (rtmp:// чи rtmps://), без ключа. */
    server: string;
    key: string;
    enabled: boolean;
    /** Звідки читати чат: канал Twitch, @канал чи посилання на ефір YouTube, канал Kick. */
    chat: string;
    /** Сюди йде вертикальний вихід 9:16 (Shorts, TikTok), а не основний 16:9. */
    vertical?: boolean;
};

/** Увімкнені адреси, розкладені на основний вихід і вертикальний 9:16. */
export function splitTargets(dests: Destination[]): { main: string[]; vertical: string[] } {
    const out = { main: [] as string[], vertical: [] as string[] };
    for (const d of dests) {
        const t = d.enabled ? rtmpTarget(d) : null;
        if (t) (d.vertical ? out.vertical : out.main).push(t);
    }
    return out;
}

export type ChatLine = { platform: Platform; id: string; author: string; color: string | null; text: string; at: number };

/** Сервери за замовчуванням — людина вставляє лише ключ. */
export const DEFAULT_SERVERS: Record<Platform, string> = {
    twitch: 'rtmp://live.twitch.tv/app',
    youtube: 'rtmp://a.rtmp.youtube.com/live2',
    kick: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app',
    facebook: 'rtmps://live-api-s.facebook.com:443/rtmp',
    custom: '',
};

export const PLATFORM_NAMES: Record<Platform, string> = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', facebook: 'Facebook', custom: 'RTMP' };

/** Повна адреса виходу: сервер + ключ. Неправильна адреса — null. */
export function rtmpTarget(d: Pick<Destination, 'server' | 'key'>): string | null {
    const server = d.server.trim();
    if (!/^rtmps?:\/\/[^\s/]+/i.test(server)) return null;
    const key = d.key.trim();

    return key ? `${server.replace(/\/+$/, '')}/${key}` : server;
}

/** У tee-муксері ffmpeg «|», «[», «]» і «\» мають особливий зміст — екрануємо. */
const teeEscape = (url: string): string => url.replace(/[\\|[\]]/g, (c) => `\\${c}`);

/**
 * Аргументи виходу ffmpeg: одна адреса — просто FLV; кілька — tee-муксер, де падіння одного
 * сервера (onfail=ignore) не зупиняє решту.
 */
export function outputArgs(targets: string[]): string[] {
    if (targets.length === 0) throw new Error('Немає куди транслювати.');
    if (targets.length === 1) return ['-f', 'flv', targets[0]];

    return ['-map', '0:v', '-map', '0:a?', '-flags', '+global_header', '-f', 'tee', targets.map((t) => `[f=flv:onfail=ignore]${teeEscape(t)}`).join('|')];
}

/** Канал Twitch з назви чи посилання twitch.tv/канал. */
export function twitchChannel(input: string): string | null {
    const m = input.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:twitch\.tv\/)?@?([A-Za-z0-9_]{3,25})\/?$/);

    return m ? m[1].toLowerCase() : null;
}

/** Канал Kick з назви чи посилання kick.com/канал. */
export function kickSlug(input: string): string | null {
    const m = input.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:kick\.com\/)?@?([A-Za-z0-9_-]{2,40})\/?$/);

    return m ? m[1].toLowerCase() : null;
}

/** YouTube: id відео з посилання чи сам id; @канал — повертаємо як handle (знайдемо поточний ефір). */
export function youtubeTarget(input: string): { video: string } | { handle: string } | null {
    const s = input.trim();
    const id = s.match(/(?:v=|youtu\.be\/|\/live\/|\/shorts\/)([A-Za-z0-9_-]{11})/)?.[1] ?? (/^[A-Za-z0-9_-]{11}$/.test(s) ? s : null);
    if (id) return { video: id };
    const handle = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/)?(@[A-Za-z0-9_.-]{3,30})/)?.[1];

    return handle ? { handle } : null;
}

/** Рядок IRC Twitch (з тегами) → повідомлення чату; PING і службові — null. */
export function parseTwitchLine(line: string, now = Date.now()): ChatLine | null {
    const m = line.match(/^(?:@(\S+) )?:(\w+)!\S+ PRIVMSG #\w+ :(.*)$/);
    if (!m) return null;
    const tags = Object.fromEntries((m[1] ?? '').split(';').filter(Boolean).map((t) => t.split('=') as [string, string]));
    const text = m[3].replace(/^\u0001ACTION (.*)\u0001$/, '$1');

    return { platform: 'twitch', id: tags.id || `${now}-${m[2]}`, author: tags['display-name'] || m[2], color: tags.color || null, text, at: now };
}

type YtRun = { text?: string; emoji?: { shortcuts?: string[]; emojiId?: string } };
type YtAction = {
    addChatItemAction?: {
        item?: {
            liveChatTextMessageRenderer?: { id?: string; authorName?: { simpleText?: string }; message?: { runs?: YtRun[] }; timestampUsec?: string };
            liveChatPaidMessageRenderer?: { id?: string; authorName?: { simpleText?: string }; message?: { runs?: YtRun[] }; purchaseAmountText?: { simpleText?: string }; timestampUsec?: string };
        };
    };
};

/** Відповідь YouTube live_chat → нові повідомлення (текст, емодзі, суперчати) і наступний крок опитування. */
export function parseYoutubeChat(json: unknown): { lines: ChatLine[]; continuation: string | null; timeoutMs: number } {
    const root = (json as { continuationContents?: { liveChatContinuation?: { actions?: YtAction[]; continuations?: Record<string, { continuation?: string; timeoutMs?: number }>[] } } })
        ?.continuationContents?.liveChatContinuation;
    const lines: ChatLine[] = [];
    for (const a of root?.actions ?? []) {
        const item = a.addChatItemAction?.item;
        const r = item?.liveChatTextMessageRenderer ?? item?.liveChatPaidMessageRenderer;
        if (!r) continue;
        const text = (r.message?.runs ?? []).map((x) => x.text ?? x.emoji?.shortcuts?.[0] ?? x.emoji?.emojiId ?? '').join('');
        const paid = item?.liveChatPaidMessageRenderer?.purchaseAmountText?.simpleText;
        lines.push({
            platform: 'youtube',
            id: r.id ?? `${r.timestampUsec}`,
            author: r.authorName?.simpleText ?? 'YouTube',
            color: paid ? '#f59e0b' : null,
            text: paid ? `💰 ${paid} ${text}`.trim() : text,
            at: r.timestampUsec ? Math.floor(Number(r.timestampUsec) / 1000) : Date.now(),
        });
    }
    const next = root?.continuations?.[0];
    const c = next ? Object.values(next)[0] : undefined;

    return { lines, continuation: c?.continuation ?? null, timeoutMs: Math.max(1500, Math.min(10_000, c?.timeoutMs ?? 4000)) };
}

/** Зі сторінки live_chat YouTube: ключ API, версія клієнта й перший крок опитування. */
export function youtubeBootstrap(html: string): { key: string; version: string; continuation: string } | null {
    const key = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
    const version = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] ?? html.match(/"clientVersion":"([^"]+)"/)?.[1];
    const continuation = html.match(/"continuation":"([^"]+)"/)?.[1];

    return key && version && continuation ? { key, version, continuation } : null;
}

/** Подія Pusher чату Kick → повідомлення; інші події — null. */
export function parseKickEvent(raw: string, now = Date.now()): ChatLine | null {
    let msg: { event?: string; data?: unknown };
    try {
        msg = JSON.parse(raw) as { event?: string; data?: unknown };
    } catch {
        return null;
    }
    if (msg.event !== 'App\\Events\\ChatMessageEvent' || typeof msg.data !== 'string') return null;
    let data: { id?: string; content?: string; sender?: { username?: string; identity?: { color?: string } } };
    try {
        data = JSON.parse(msg.data) as typeof data;
    } catch {
        return null;
    }
    if (!data.content) return null;
    // Емоції Kick приходять як [emote:123:назва] — лишаємо назву.
    const text = data.content.replace(/\[emote:\d+:([^\]]+)\]/g, '$1');

    return { platform: 'kick', id: data.id ?? `${now}`, author: data.sender?.username ?? 'Kick', color: data.sender?.identity?.color ?? null, text, at: now };
}
