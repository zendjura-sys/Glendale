import { useEffect, useRef, useState } from 'react';
import type { ChatLine, ChatStatus } from '../../../preload';
import { type Platform, PLATFORM_NAMES } from '../../../main/restream-pure';
import { PLATFORM_COLORS } from '@/pages/live/CoStream';
import { HostExtras } from '@/pages/live/LiveExtras';
import { api } from '@/lib/api';

type ChatMsg = { id: number; body: string | null; gift: { emoji: string; label: string } | null; user: { id: number; name: string } | null };

/** Права колонка під час ефіру: спільний чат або керування (цілі, «Ставка», гості, спільний ефір, рейд). */
export function LivePanel({ id, host, onRaid }: { id: number | null; host: boolean; onRaid: () => void }) {
    const [tab, setTab] = useState<'chat' | 'control'>('chat');
    const tabs = [
        ['chat', 'Чат'],
        ['control', 'Керування ефіром'],
    ] as const;
    const control = id !== null && host;
    return (
        <div className="flex min-h-0 flex-col gap-1.5">
            {control && (
                <div className="flex gap-1 text-xs">
                    {tabs.map(([k, label]) => (
                        <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg px-2.5 py-1 ${tab === k ? 'bg-gc-accent/20 text-ink ring-1 ring-gc-accent/40' : 'text-ink/70 hover:bg-ink/5'}`}>
                            {label}
                        </button>
                    ))}
                </div>
            )}
            {control && tab === 'control' ? <HostExtras id={id} onRaid={onRaid} /> : <LiveChat id={id} />}
        </div>
    );
}

type Line = { key: string; platform: 'gamecon' | Platform; author: string; color: string | null; text: string; gift: boolean };

const SHORT: Record<Line['platform'], string> = { gamecon: 'GC', twitch: 'TW', youtube: 'YT', kick: 'K', facebook: 'FB', custom: 'RT' };

/**
 * Спільний чат просто в Студії: глядачі GameCon (з подарунками) і чати Twitch, YouTube, Kick
 * з рестріму — однією стрічкою з позначкою платформи. Відповідь іде в чат GameCon.
 */
function LiveChat({ id }: { id: number | null }) {
    const [lines, setLines] = useState<Line[]>([]);
    const [statuses, setStatuses] = useState<Record<string, ChatStatus>>({});
    const [stats, setStats] = useState({ viewers: 0, likes: 0 });
    const [body, setBody] = useState('');
    const box = useRef<HTMLDivElement>(null);
    const seen = useRef(new Set<number>());
    const push = (add: Line[]): void => {
        if (add.length) setLines((l) => [...l, ...add].slice(-300));
    };
    const absorb = (msgs: ChatMsg[]): void =>
        push(
            msgs
                .filter((m) => !seen.current.has(m.id) && seen.current.add(m.id))
                .map((m) => ({ key: `gc${m.id}`, platform: 'gamecon', author: m.user?.name ?? '', color: null, text: m.gift ? `${m.gift.emoji} «${m.gift.label}»` : (m.body ?? ''), gift: m.gift !== null })),
        );
    useEffect(() => {
        const offMsg = window.gamecon.studio.onChatMessage((m: ChatLine) => push([{ key: `${m.platform}${m.id}`, platform: m.platform, author: m.author, color: m.color, text: m.text, gift: m.text.startsWith('💰') }]));
        const offStatus = window.gamecon.studio.onChatStatus((st: ChatStatus) => setStatuses((x) => ({ ...x, [st.platform]: st })));
        return () => {
            offMsg();
            offStatus();
        };
    }, []);
    useEffect(() => {
        if (id === null) return;
        let stop = false;
        const tick = async (): Promise<void> => {
            const s = await api<{ messages: ChatMsg[]; broadcast: { viewers: number; likes: number } }>('GET', `/api/v1/site/livecast/${id}/state`).catch(() => null);
            if (!s || stop) return;
            absorb(s.messages);
            setStats({ viewers: s.broadcast.viewers, likes: s.broadcast.likes });
        };
        void tick();
        const t = window.setInterval(tick, 3000);
        return () => {
            stop = true;
            window.clearInterval(t);
        };
    }, [id]);
    useEffect(() => box.current?.scrollTo({ top: box.current.scrollHeight }), [lines.length]);
    const send = async (): Promise<void> => {
        if (!body.trim() || id === null) return;
        const s = await api<{ messages: ChatMsg[] }>('POST', `/api/v1/site/livecast/${id}/messages`, { body: body.trim() }).catch(() => null);
        if (s) absorb(s.messages);
        setBody('');
    };
    return (
        <div className="flex min-h-0 flex-col rounded-2xl bg-gc-glass ring-1 ring-ink/10">
            <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2.5 pb-2 text-xs">
                <span className="font-semibold tracking-wide text-ink/65 uppercase">Спільний чат</span>
                {Object.values(statuses).map((st) => (
                    <span key={st.platform} title={st.message ?? (st.state === 'live' ? 'Чат підключено' : 'Підключаємо…')} className={`rounded px-1 text-[11px] font-bold ${st.state === 'error' ? 'text-rose-300 line-through' : st.state === 'live' ? 'text-ink' : 'text-ink/65'}`} style={{ background: `${PLATFORM_COLORS[st.platform]}33` }}>
                        {PLATFORM_NAMES[st.platform]}
                    </span>
                ))}
                {id !== null && <span className="ml-auto text-ink/65">👁 {stats.viewers} · ♥ {stats.likes}</span>}
            </div>
            <div ref={box} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 text-[13px]">
                {lines.length === 0 && <p className="py-4 text-center text-xs text-ink/65">Глядачі всіх платформ напишуть тут.</p>}
                {lines.map((m) => (
                    <p key={m.key} className={`break-words ${m.gift ? 'rounded-md bg-gc-accent/15 px-1.5 py-0.5' : ''}`}>
                        <span className="mr-1 rounded px-1 align-[1px] text-[11px] font-bold text-ink" style={{ background: PLATFORM_COLORS[m.platform] }} title={m.platform === 'gamecon' ? 'GameCon' : PLATFORM_NAMES[m.platform]}>
                            {SHORT[m.platform]}
                        </span>
                        <b style={{ color: m.color ?? '#7ea2ff' }}>{m.author}</b> <span className="text-ink/80">{m.text}</span>
                    </p>
                ))}
            </div>
            {id !== null && (
                <form
                    className="flex gap-1.5 p-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void send();
                    }}
                >
                    <input value={body} maxLength={280} onChange={(e) => setBody(e.target.value)} placeholder="Відповісти глядачам GameCon…" className="min-w-0 flex-1 rounded-lg bg-ink/5 px-2 py-1.5 text-sm outline-none ring-1 ring-ink/10 focus:ring-gc-accent/50" />
                    <button type="submit" className="rounded-lg bg-gc-accent/20 px-2.5 text-sm ring-1 ring-gc-accent/40 hover:bg-gc-accent/30">→</button>
                </form>
            )}
        </div>
    );
}
