import { describe, expect, it } from 'vitest';
import { kickSlug, outputArgs, parseKickEvent, parseTwitchLine, parseYoutubeChat, rtmpTarget, splitTargets, twitchChannel, youtubeBootstrap, youtubeTarget } from '../src/main/restream-pure';

describe('рестрім: адреси й ffmpeg', () => {
    it('склеює сервер і ключ, відкидає не-RTMP', () => {
        expect(rtmpTarget({ server: 'rtmp://live.twitch.tv/app/', key: 'live_123' })).toBe('rtmp://live.twitch.tv/app/live_123');
        expect(rtmpTarget({ server: 'rtmps://x.example/app', key: '' })).toBe('rtmps://x.example/app');
        expect(rtmpTarget({ server: 'https://evil.example', key: 'k' })).toBeNull();
        expect(rtmpTarget({ server: 'rtmp://', key: 'k' })).toBeNull();
    });

    it('одна адреса — FLV, кілька — tee з onfail=ignore і екрануванням', () => {
        expect(outputArgs(['rtmp://a/app/k'])).toEqual(['-f', 'flv', 'rtmp://a/app/k']);
        const args = outputArgs(['rtmp://a/app/k1', 'rtmp://b/live2/k|2']);
        expect(args).toContain('tee');
        expect(args.at(-1)).toBe('[f=flv:onfail=ignore]rtmp://a/app/k1|[f=flv:onfail=ignore]rtmp://b/live2/k\\|2');
        expect(() => outputArgs([])).toThrow();
    });
});

describe('рестрім: спільний чат', () => {
    it('канали з назв і посилань', () => {
        expect(twitchChannel('https://www.twitch.tv/Shroud')).toBe('shroud');
        expect(twitchChannel('@gamecon_ua')).toBe('gamecon_ua');
        expect(twitchChannel('не канал')).toBeNull();
        expect(kickSlug('kick.com/xQc')).toBe('xqc');
        expect(youtubeTarget('https://youtube.com/live/dQw4w9WgXcQ?feature=share')).toEqual({ video: 'dQw4w9WgXcQ' });
        expect(youtubeTarget('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ video: 'dQw4w9WgXcQ' });
        expect(youtubeTarget('@GameConUA')).toEqual({ handle: '@GameConUA' });
    });

    it('Twitch IRC: повідомлення з тегами, ACTION і службові рядки', () => {
        const line = '@badge-info=;color=#FF4500;display-name=Олег;id=abc-1 :oleg!oleg@oleg.tmi.twitch.tv PRIVMSG #gamecon :привіт, чат!';
        expect(parseTwitchLine(line, 5)).toEqual({ platform: 'twitch', id: 'abc-1', author: 'Олег', color: '#FF4500', text: 'привіт, чат!', at: 5 });
        expect(parseTwitchLine(':u!u@u.tmi.twitch.tv PRIVMSG #c :\u0001ACTION танцює\u0001', 1)?.text).toBe('танцює');
        expect(parseTwitchLine('PING :tmi.twitch.tv')).toBeNull();
    });

    it('YouTube: текст, емодзі, суперчат і наступний крок', () => {
        const json = {
            continuationContents: {
                liveChatContinuation: {
                    continuations: [{ invalidationContinuationData: { continuation: 'NEXT', timeoutMs: 100 } }],
                    actions: [
                        { addChatItemAction: { item: { liveChatTextMessageRenderer: { id: 'y1', authorName: { simpleText: 'Ірина' }, message: { runs: [{ text: 'GG ' }, { emoji: { shortcuts: [':fire:'] } }] }, timestampUsec: '1700000000000000' } } } },
                        { addChatItemAction: { item: { liveChatPaidMessageRenderer: { id: 'y2', authorName: { simpleText: 'Фан' }, message: { runs: [{ text: 'дякую' }] }, purchaseAmountText: { simpleText: '50 ₴' } } } } },
                        { markChatItemAsDeletedAction: {} },
                    ],
                },
            },
        };
        const r = parseYoutubeChat(json);
        expect(r.continuation).toBe('NEXT');
        expect(r.timeoutMs).toBe(1500);
        expect(r.lines.map((l) => l.text)).toEqual(['GG :fire:', '💰 50 ₴ дякую']);
        expect(r.lines[0].at).toBe(1700000000000);
        expect(parseYoutubeChat({}).lines).toEqual([]);
        expect(youtubeBootstrap('"INNERTUBE_API_KEY":"KEY","INNERTUBE_CLIENT_VERSION":"2.2026","continuation":"C1"')).toEqual({ key: 'KEY', version: '2.2026', continuation: 'C1' });
        expect(youtubeBootstrap('<html>')).toBeNull();
    });

    it('Kick: подія чату з емоціями, інше — null', () => {
        const data = JSON.stringify({ id: 'k1', content: 'топ [emote:37226:KEKW]', sender: { username: 'streamfan', identity: { color: '#75FD46' } } });
        expect(parseKickEvent(JSON.stringify({ event: 'App\\Events\\ChatMessageEvent', data }), 9)).toEqual({ platform: 'kick', id: 'k1', author: 'streamfan', color: '#75FD46', text: 'топ KEKW', at: 9 });
        expect(parseKickEvent(JSON.stringify({ event: 'pusher:connection_established', data: '{}' }))).toBeNull();
        expect(parseKickEvent('не json')).toBeNull();
    });
});

describe('вертикальний рестрім', () => {
    it('розкладає адреси на 16:9 і 9:16, вимкнені й биті — пропускає', () => {
        const d = (id: string, server: string, vertical?: boolean, enabled = true) => ({ id, platform: 'custom' as const, server, key: 'k', enabled, chat: '', vertical });
        expect(splitTargets([d('a', 'rtmp://a/app'), d('b', 'rtmp://b/app', true), d('c', 'rtmp://c/app', true, false), d('e', 'http://bad')])).toEqual({ main: ['rtmp://a/app/k'], vertical: ['rtmp://b/app/k'] });
    });
});
