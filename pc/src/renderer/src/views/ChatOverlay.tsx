import { Crown, MessageCircle, Send, Swords } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { chatLine } from '../../../main/pure';
import type { ChatKind, ChatOverlayLine, ChatOverlaySettings } from '../../../preload';

const ICONS: Record<ChatKind, typeof Crown> = { family: Crown, clan: Swords, direct: MessageCircle };
type Shown = { id: number; kind: ChatKind; from: string; where: string | null; text: string };

/** Повідомлення чатів у куті гри: з’являються, самі зникають, миші й клавіатури не чіпають. */
export function ChatOverlayView() {
    const [lines, setLines] = useState<Shown[]>([]);
    const [corner, setCorner] = useState<ChatOverlaySettings['corner']>('tl');
    useEffect(
        () =>
            window.gamecon.chatOverlay.onLines(({ lines: fresh, settings, streaming }) => {
                setCorner(settings.corner);
                const ids = new Set(fresh.map((l) => l.id));
                setLines((old) => [...old.filter((l) => !ids.has(l.id)), ...fresh.map((l) => ({ id: l.id, kind: l.kind, ...chatLine(l, settings, streaming) }))].slice(-4));
                window.setTimeout(() => setLines((old) => old.filter((l) => !ids.has(l.id))), settings.seconds * 1000);
            }),
        [],
    );
    return (
        <div className={`pointer-events-none flex h-full w-full flex-col gap-1.5 overflow-hidden p-1 ${corner.startsWith('b') ? 'justify-end' : ''} ${corner.endsWith('r') ? 'items-end' : 'items-start'}`}>
            {lines.map((l) => {
                const Icon = ICONS[l.kind];
                return (
                    <div key={l.id} className="flex max-w-full gap-2.5 rounded-xl bg-[#10131d] px-3 py-2 text-[13px] leading-snug text-white ring-1 ring-white/15 motion-safe:animate-[gc-pop_.2s_ease-out]">
                        <Icon size={15} className="mt-0.5 shrink-0 text-[#6b8afd]" />
                        <div className="min-w-0">
                            <div className="truncate font-semibold">
                                {l.from}
                                {l.where && <span className="font-normal text-white/60"> · {l.where}</span>}
                            </div>
                            <div className="line-clamp-2 break-words text-white/85">{l.text}</div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

/** Швидка відповідь (Ctrl+Shift+Y): кому, рядок і Enter. Esc або клацання в гру закривають вікно. */
export function QuickReplyView() {
    const [targets, setTargets] = useState<ChatOverlayLine[] | null>(null);
    const [to, setTo] = useState<number | null>(null);
    const [text, setText] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const close = (): void => void window.gamecon.chatOverlay.closeReply();

    useEffect(() => {
        void window.gamecon.chatOverlay.targets().then((list) => {
            setTargets(list);
            setTo(list[0]?.conversation_id ?? null);
        });
        const key = (e: KeyboardEvent): void => {
            if (e.key === 'Escape') close();
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, []);
    useEffect(() => input.current?.focus(), [to]);

    const send = async (): Promise<void> => {
        const body = text.trim();
        if (!body || to === null || busy) return;
        setBusy(true);
        setError(null);
        const res = await window.gamecon.request('POST', `/api/v1/messages/${to}`, { body });
        setBusy(false);
        if (!res.ok) {
            setError(res.message);
            return;
        }
        window.gamecon.sync.emit('messages', { conversation_id: to });
        close();
    };
    // Tab і Shift+Tab перемикають чат, не відриваючи рук від клавіатури.
    const next = (by: number): void => {
        if (!targets?.length) return;
        const i = targets.findIndex((t) => t.conversation_id === to);
        setTo(targets[(i + by + targets.length) % targets.length].conversation_id);
    };

    return (
        <div className="flex h-full flex-col gap-2.5 rounded-[20px] bg-[#10131d] p-4 text-white ring-1 ring-white/15">
            <p className="text-sm font-semibold">Швидка відповідь</p>
            {targets === null ? null : targets.length === 0 ? (
                <p className="flex-1 text-sm text-white/65">Поки нема кому відповідати: тут з’являться чати, що написали вам під час цієї гри. У режимі стримера список порожній.</p>
            ) : (
                <>
                    <div className="flex gap-1.5 overflow-x-auto" role="radiogroup" aria-label="Кому">
                        {targets.map((t) => (
                            <button
                                key={t.conversation_id}
                                type="button"
                                role="radio"
                                aria-checked={to === t.conversation_id}
                                tabIndex={-1}
                                onClick={() => setTo(t.conversation_id)}
                                className={`h-8 max-w-44 shrink-0 truncate rounded-xl px-3 text-[13px] font-medium ${to === t.conversation_id ? 'bg-[#4263eb] text-white' : 'bg-white/[0.07] text-white/75 hover:bg-white/10'}`}
                            >
                                {t.title ?? t.author}
                            </button>
                        ))}
                    </div>
                    <form
                        className="flex gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void send();
                        }}
                    >
                        <input
                            ref={input}
                            value={text}
                            maxLength={1000}
                            aria-label="Повідомлення"
                            placeholder="Повідомлення"
                            onChange={(e) => setText(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key !== 'Tab') return;
                                e.preventDefault();
                                next(e.shiftKey ? -1 : 1);
                            }}
                            className="h-11 min-w-0 flex-1 rounded-xl bg-white/[0.07] px-3 text-sm ring-1 ring-white/10 outline-none focus:ring-[#6b8afd]"
                        />
                        <button type="submit" disabled={busy || !text.trim()} aria-label="Надіслати" className="grid size-11 place-items-center rounded-xl bg-[#4263eb] disabled:opacity-40">
                            <Send size={17} />
                        </button>
                    </form>
                </>
            )}
            {error && <p className="truncate text-xs text-rose-300">{error}</p>}
            <p className="mt-auto text-xs text-white/50">Enter: надіслати · Tab: інший чат · Esc: назад у гру</p>
        </div>
    );
}
