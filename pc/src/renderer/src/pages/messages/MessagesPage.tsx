import { ChatSound } from '@/components/ChatSound';
import type { NotifySound } from '@/lib/sounds';
import { MissedCallVoice } from '@/components/MissedCallVoice';
import { ArrowDown, ArrowLeft, Ban, Bell, BellOff, CalendarCheck, CalendarClock, Check, CircleCheck, MailQuestion, Clapperboard, Gamepad2, Phone, Video, Volume2, CornerUpLeft, Download, ExternalLink, FileText, ImagePlus, Megaphone, MessageSquarePlus, PenLine, Link2, Pencil, Pin, Search, SendHorizontal, ShieldAlert, Smile, Sticker, Trash2, X } from 'lucide-react';
import { OPEN_CHAT } from '@/components/ChatSwitcher';
import { chatDraft, chatOpened, keepDraft } from '@/lib/recent-chats';
import { Fragment, type DragEvent, type ReactNode, type KeyboardEvent, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, Loading, Modal, PageHeader, SmartImage, downloadFile, useToast, when } from '@/components/kit';
import { pace, useSaving } from '@/lib/power';
import { useSnip } from '@/lib/snip';
import { ScreenshotEditor } from '@/components/ScreenshotEditor';
import { CARD_KINDS, type CardKind, type ChatCard, ChatCardBlock, ChatCardPicker } from '@/components/ChatCards';
import { IncomingCall, useConversationCall } from '@/components/ConversationCall';
import { Reactors } from '@/components/Reactors';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { useMe } from '@/lib/me';
import { type ChatGame, ChatSearch, EmojiText, GameCard, GamePicker, SmartReplies, StreakFlame } from '@/components/ChatFun';
import { lazyPage } from '@/lib/lazy-page';
import type { CallPlan } from '@/lib/call-plan';
import { CallPlanCard, CallPlanDialog } from './CallPlan';
import type { TimePoll } from '@/lib/time-poll';
import { TimePollCard, TimePollDialog } from './TimePoll';
import { askRally, RallyBar } from '../family/Rally';
import { DayMark, type DayWindow, newDay } from './ChatDay';
import { PICK_LIMIT, SelectionBar, canPick, nextPick } from './Selection';
import { useEscape } from '@/lib/escape';

const DirectCall = lazyPage(() => import('@/components/DirectCall'), 'DirectCall');

type Conversation = { id: number; type: string; title: string; avatar_url: string | null; peer?: User | null; members_count?: number; unread: number; is_muted: boolean; pinned?: boolean; last_message?: { body?: string | null; preview?: string | null; is_own?: boolean; created_at?: string } | null };
type Attachment = { id: number; type: string; url: string | null; width: number | null; height: number | null; name: string | null; mime: string | null; size: number | null; duration: number | null; view_once?: boolean };
type Message = {
    id: number;
    missed_call?: number | null;
    type: string;
    body: string | null;
    preview?: string | null;
    user: User | null;
    reply_to: { id: number; body: string | null; preview: string | null; author: string | null; deleted: boolean } | null;
    attachments: Attachment[];
    sticker: { id: number; url: string; emoji: string | null; group?: { name: string } | null } | null;
    game?: ChatGame | null;
    emoji?: Record<string, string> | null;
    call_plan?: CallPlan | null;
    time_poll?: TimePoll | null;
    /** Блок кіно, музики, гри чи розділу замість посилання. */
    card?: ChatCard | null;
    /** Схоже на шахрайство: пояснення, отримувач бачить розмитим. */
    scam?: string | null;
    reactions: { emoji: string; count: number; user_ids: number[] }[];
    edited_at: string | null;
    /** Надіслано без звуку. */
    quiet?: boolean;
    expires_at?: string | null;
    publish_at?: string | null;
    created_at: string;
};
/** Підлітку: фото від незнайомого дорослого видно лише після згоди. */
function StrangerPhotoGate({ veiled, children }: { veiled: boolean; children: ReactNode }) {
    const [shown, setShown] = useState(false);
    if (!veiled || shown) return <>{children}</>;
    return (
        <button type="button" onClick={() => setShown(true)} className="my-1 rounded-xl bg-ink/[0.08] px-4 py-6 text-sm text-ink/80">
            Фото від людини, яка вам не друг. <b className="underline">Показати</b>
        </button>
    );
}

/** Запит на листування: рішення над полем вводу. Відповісти — те саме, що прийняти. */
function RequestBar({ id, name, onAccepted, onGone }: { id: number; name: string; onAccepted: () => Promise<void>; onGone: () => void }) {
    const toast = useToast();
    const act = (method: 'POST' | 'DELETE', path: string, done: string): void => {
        void api(method, `/api/v1/site/messages/${id}/request${path}`).then(
            () => {
                toast(done);
                if (method === 'POST' && !path) void onAccepted();
                else onGone();
            },
            (e: Error) => toast(e.message, 'error'),
        );
    };
    return (
        <section aria-label="Запит на листування" className="mx-3 mb-2 rounded-2xl bg-ink/[0.06] p-3">
            <p className="text-sm text-ink/80">{name} хоче написати вам. Поки ви не відповісте й не приймете, людина не дізнається, що ви це бачили.</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
                <Button tone="primary" onClick={() => act('POST', '', 'Запит прийнято')}>
                    <Check size={16} /> Прийняти
                </Button>
                <Button onClick={() => act('DELETE', '', 'Запит видалено')}>
                    <Trash2 size={16} /> Видалити
                </Button>
                <Button onClick={() => act('POST', '/block', 'Людину заблоковано')}>
                    <Ban size={16} /> Заблокувати
                </Button>
            </div>
        </section>
    );
}

type Detail = { conversation: { id: number; type: string; title: string; avatar_url: string | null; peer?: User | null; can_write: boolean; sound?: NotifySound | null; photos_from?: number[] | null; request?: boolean; unread_mark?: { after: number; first_id: number; count: number; far: boolean } | null; is_muted: boolean; members_count: number; can_pin: boolean; can_call?: boolean; calls_enabled?: boolean; community_channel_id?: number | null; my_role?: string; rally_family?: { id: number; slug: string } | null; pins: { id: number; body: string | null; preview?: string | null }[]; members: User[] }; history: { messages: Message[]; has_more: boolean } };
type Packs = { packs: { id: number; name: string; stickers: { id: number; url: string; emoji: string }[]; locked: boolean }[] };

const EMOJI = ['👍', '❤️', '🔥', '😂', '😮', '😢', '🎉', '👎'];
const size = (n: number | null): string => (!n ? '' : n > 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.ceil(n / 1024)} КБ`);

/** «Повідомлення» в програмі: бесіди з пошуком, чат з фото, файлами, стікерами, голосовими, відповідями, реакціями, правками й закріпленими. */
export function MessagesPage({ initial, answer, move, message }: { initial?: number; answer?: number; move?: boolean; message?: number }) {
    const [list, setList] = useState<Conversation[] | null>(null);
    const [open, setOpen] = useState<number | null>(initial ?? null);
    const [requests, setRequests] = useState<Conversation[]>([]);
    const [asked, setAsked] = useState(false);
    const [q, setQ] = useState('');
    const [creating, setCreating] = useState(false);
    // Без зарядки список чатів оновлюється рідше; відкритий чат — як завжди.
    const period = pace(8000, useSaving());
    const load = useCallback(async () => {
        try {
            const r = await api<{ conversations: Conversation[]; requests?: Conversation[] }>('GET', '/api/v1/messages');
            setList(r.conversations);
            setRequests(r.requests ?? []);
        } catch {
            // мережа — спробуємо за кілька секунд
        }
    }, []);
    useEffect(() => {
        void load();
        const t = window.setInterval(() => !document.hidden && void load(), period);
        const off = window.gamecon.sync.on((e) => e.topic === 'messages' && void load());
        return () => {
            window.clearInterval(t);
            off();
        };
    }, [load, period]);
    // Ctrl+Tab: чат міняється на місці, без нової сторінки.
    useEffect(() => {
        const onPick = (e: Event): void => {
            e.preventDefault();
            setOpen((e as CustomEvent<number>).detail);
        };
        window.addEventListener(OPEN_CHAT, onPick);
        return () => window.removeEventListener(OPEN_CHAT, onPick);
    }, []);
    const showRequests = asked && requests.length > 0;
    const shown = (showRequests ? requests : (list ?? [])).filter((c) => !q || c.title.toLowerCase().includes(q.toLowerCase()));
    return (
        <div className="flex h-full flex-col">
            <PageHeader title="Повідомлення" subtitle="Особисті й групові чати" />
            <div className="grid min-h-0 flex-1 grid-cols-[320px_1fr] gap-4 px-5 pb-5">
                <aside className="flex min-h-0 flex-col rounded-2xl bg-ink/[0.03] ring-1 ring-ink/[0.07]">
                    <div className="flex gap-2 p-3">
                        <div className="relative flex-1">
                            <Search size={15} className="absolute top-3 left-3 text-ink/65" />
                            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Пошук чатів" className="pl-9" />
                        </div>
                        <button type="button" onClick={() => setCreating(true)} aria-label="Новий чат" title="Новий чат" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-ink/10 hover:bg-ink/10">
                            <MessageSquarePlus size={18} />
                        </button>
                    </div>
                    {requests.length > 0 && (
                        <button type="button" aria-pressed={showRequests} onClick={() => setAsked(!showRequests)} className="mx-2 mb-1 flex h-10 items-center gap-2.5 rounded-xl px-2.5 text-left text-sm font-medium hover:bg-ink/[0.05]">
                            {showRequests ? <ArrowLeft size={17} className="text-ink/70" /> : <MailQuestion size={17} className="text-ink/70" />}
                            <span className="min-w-0 flex-1 truncate">{showRequests ? 'До всіх чатів' : 'Запити на листування'}</span>
                            {!showRequests && <span className="text-ink/65 tabular-nums">{requests.length}</span>}
                        </button>
                    )}
                    <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                        {list === null && <Loading id="messages.MessagesPage" like="chats" />}
                        {shown.map((c) => (
                            <li key={c.id}>
                                <button type="button" onClick={() => setOpen(c.id)} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition ${open === c.id ? 'bg-ink/10 ring-1 ring-gc-accent/30' : 'hover:bg-ink/[0.05]'}`}>
                                    <Avatar user={{ name: c.title, avatar_url: c.avatar_url ?? c.peer?.avatar_url }} size={42} dot={c.peer?.is_online ? 'online' : null} />
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-1.5">
                                            <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{c.title}</span>
                                            {c.is_muted && <BellOff size={12} className="text-ink/65" />}
                                            <span className="text-[11px] text-ink/65">{c.last_message?.created_at ? when(c.last_message.created_at) : ''}</span>
                                        </span>
                                        <span className="flex items-center gap-2">
                                            <span data-private className="min-w-0 flex-1 truncate text-[13px] text-ink/65">
                                                {c.last_message?.is_own ? 'Ви: ' : ''}
                                                {c.last_message?.preview ?? c.last_message?.body ?? ''}
                                            </span>
                                            {c.unread > 0 && <span className="rounded-full bg-gc-action px-1.5 text-[11px] font-bold">{c.unread}</span>}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </aside>
                <section className="relative min-h-0 rounded-2xl bg-ink/[0.03] ring-1 ring-ink/[0.07]">
                    {open ? <Chat key={open} id={open} onGone={() => (setOpen(null), void load())} onChanged={load} onDetach={() => setOpen(null)} answer={open === initial ? answer : undefined} move={move} message={open === initial ? message : undefined} /> : <div className="grid h-full place-items-center text-sm text-ink/65">Оберіть чат ліворуч</div>}
                </section>
            </div>
            {creating && (
                <NewChat
                    onClose={() => setCreating(false)}
                    onOpen={async (id) => {
                        setCreating(false);
                        await load();
                        setOpen(id);
                    }}
                />
            )}
        </div>
    );
}

/** onDetach — чат винесли в окреме вікно; без нього чат уже в окремому вікні й кнопки не показує. */
export function Chat({ id, onGone, onChanged, onDetach, answer, move, message }: { id: number; onGone: () => void; onChanged: () => Promise<void>; onDetach?: () => void; answer?: number; move?: boolean; message?: number }) {
    const { me, plugins, sections } = useMe();
    const cardKinds = CARD_KINDS.filter((k) => !sections || sections.includes(k.module));
    const canEdit = plugins?.screenshot_editor !== false;
    const toast = useToast();
    const [detail, setDetail] = useState<Detail | null>(null);
    const [live, setMessages] = useState<Message[]>([]);
    const [liveMore, setHasMore] = useState(false);
    // Відкрито давню дату: показуємо її вікно, а жива стрічка оновлюється під ним.
    const [past, setPast] = useState<{ items: Message[]; more: boolean } | null>(null);
    const messages = past?.items ?? live;
    const hasMore = past?.more ?? liveMore;
    const focusDay = useRef<number | null>(null);
    const loadingNewer = useRef(false);
    const [text, setText] = useState(() => chatDraft(id)?.text ?? '');
    const [files, setFiles] = useState<File[]>(() => chatDraft(id)?.files ?? []);
    const [editing, setEditing] = useState<Message | null>(null);
    const [reply, setReply] = useState<Message | null>(() => chatDraft<Message>(id)?.reply ?? null);
    useEffect(() => chatOpened(id), [id]);
    useEffect(() => {
        if (!editing) keepDraft(id, { text, files, reply });
    }, [id, text, files, reply, editing]);
    useSnip(detail?.conversation.can_write === true, files.length, (file) => setFiles((f) => [...f, file].slice(0, 10)));
    const [shotEdit, setShotEdit] = useState<number | null>(null);
    const [stickers, setStickers] = useState<Packs | null>(null);
    const [showStickers, setShowStickers] = useState(false);
    const [cardMenu, setCardMenu] = useState(false);
    const [cardKind, setCardKind] = useState<CardKind | null>(null);
    const [zoom, setZoom] = useState<string | null>(null);
    useEscape(() => setZoom(null), zoom !== null);
    const [sending, setSending] = useState(false);
    const [searching, setSearching] = useState(false);
    const [picking, setPicking] = useState(false);
    const [picked, setPicked] = useState<number[] | null>(null);
    const lastPick = useRef<number | null>(null);
    const stopPicking = useCallback(() => setPicked(null), []);
    const choose = (m: Message, range = false): void => {
        if (!canPick(m)) return;
        const next = nextPick(messages, picked ?? [], lastPick.current, m.id, range);
        if (!next) return toast(`За раз — до ${PICK_LIMIT} повідомлень.`, 'error');
        lastPick.current = m.id;
        setPicked(next);
    };
    const scroller = useRef<HTMLDivElement>(null);
    const stick = useRef(true);
    // Межа «Нові повідомлення» на мить відкриття; прочитаним стає лише те, до чого догорнули.
    const [mark, setMark] = useState<Detail['conversation']['unread_mark']>(null);
    const [below, setBelow] = useState(0);
    const opened = useRef(false);
    const seen = useRef(0);
    const sent = useRef(0);
    const { call, refresh: refreshCall } = useConversationCall(id);
    /** Відкрите вікно запланованого дзвінка: новий чи зміна наявного. */
    const [askingTime, setAskingTime] = useState(false);
    const [planning, setPlanning] = useState<{ message?: Message } | null>(null);
    const [inCall, setInCall] = useState<{ mode: 'start' | 'join'; callId?: number; video?: boolean; move?: boolean; plan?: number } | null>(answer ? { mode: 'join', callId: answer, move } : null);

    const load = useCallback(async () => {
        try {
            const first = !opened.current;
            const d = await api<Detail>('GET', `/api/v1/messages/${id}${first ? '?opening=1' : ''}`);
            if (first && !opened.current) {
                opened.current = true;
                const m = d.conversation.unread_mark ?? null;
                setMark(m);
                seen.current = m?.after ?? d.history.messages[d.history.messages.length - 1]?.id ?? 0;
                if (m && !m.far) stick.current = false;
            }
            setDetail(d);
            setMessages((prev) => {
                // Свіжі повідомлення поверх уже підвантажених старих.
                const fresh = d.history.messages;
                const older = prev.filter((m) => m.id < (fresh[0]?.id ?? 0));
                return [...older, ...fresh];
            });
            setHasMore((h) => h || d.history.has_more);
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    }, [id, toast]);
    useEffect(() => {
        void load();
        const t = window.setInterval(() => !document.hidden && void load(), 4000);
        // Той самий чат відкрито й в іншому вікні програми — надіслане там з’являється одразу.
        const off = window.gamecon.sync.on((e) => e.topic === 'messages' && !document.hidden && void load());
        return () => {
            window.clearInterval(t);
            off();
        };
    }, [load]);
    const placed = useRef(false);
    const trail = useEffectEvent(() => {
        const el = scroller.current;
        const newest = messages[messages.length - 1]?.id ?? 0;
        if (!el || !newest) return;
        if (past) return setBelow(live.filter((m) => m.id > seen.current && m.user?.id !== me?.id).length);
        let reached = stick.current ? newest : 0;
        if (!reached) {
            const bottom = el.getBoundingClientRect().bottom;
            const rows = el.querySelectorAll<HTMLElement>('[data-row]');
            for (let i = rows.length - 1; i >= 0 && !reached; i--) {
                const box = rows[i].getBoundingClientRect();
                if (box.bottom <= bottom + 8 || (box.height > el.clientHeight && box.top < bottom - 80)) reached = Number(rows[i].dataset.row);
            }
        }
        seen.current = Math.max(seen.current, reached);
        setBelow(messages.filter((m) => m.id > seen.current && m.user?.id !== me?.id).length);
        // Згорнуте чи сховане вікно нічого не «прочитує»: надішлемо, коли його відкриють.
        if (document.hidden) return;
        if (seen.current <= sent.current || (mark && seen.current <= mark.after)) return;
        sent.current = seen.current;
        void api('POST', `/api/v1/messages/${id}/read`, { message_id: seen.current }).then(() => onChanged(), () => undefined);
    });
    useLayoutEffect(() => {
        const el = scroller.current;
        if (!el || messages.length === 0) return;
        if (focusDay.current !== null) {
            const row = el.querySelector<HTMLElement>(`[data-row="${focusDay.current}"]`);
            focusDay.current = null;
            if (row) el.scrollTop += row.getBoundingClientRect().top - el.getBoundingClientRect().top - 48;
            return trail();
        }
        const line = placed.current ? null : el.querySelector<HTMLElement>('[data-unread-mark]');
        placed.current = true;
        if (line) {
            el.scrollTop += line.getBoundingClientRect().top - el.getBoundingClientRect().top - 48;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        } else if (stick.current) el.scrollTo({ top: el.scrollHeight });
        trail();
    }, [messages.length, messages[0]?.id, live.length]);
    useEffect(() => {
        const back = (): void => {
            if (document.hidden) return;
            trail();
            void load();
        };
        document.addEventListener('visibilitychange', back);
        return () => document.removeEventListener('visibilitychange', back);
    }, [load]);
    const detach = async (): Promise<void> => {
        if (await window.gamecon.conversation.open(id)) onDetach?.();
        else toast('Окремих вікон уже чотири. Закрийте одне з них і спробуйте ще раз.', 'error');
    };
    const settle = useRef(0);
    useEffect(() => () => window.clearTimeout(settle.current), []);

    const older = async (): Promise<void> => {
        const first = messages[0]?.id;
        if (!first) return;
        const h = await api<{ messages: Message[]; has_more: boolean }>('GET', `/api/v1/messages/${id}/history?before=${first}`);
        stick.current = false;
        if (past) return setPast((p) => p && { items: [...h.messages, ...p.items], more: h.has_more });
        setMessages((m) => [...h.messages, ...m]);
        setHasMore(h.has_more);
    };

    const openDay = async (date: string): Promise<void> => {
        try {
            const day = await api<DayWindow<Message>>('GET', `/api/v1/site/messages/${id}/day?date=${date}`);
            if (day.message_id === null) return toast('Після цієї дати повідомлень немає.');
            stick.current = false;
            focusDay.current = day.message_id;
            if (day.has_newer) return setPast({ items: day.messages, more: day.has_more });
            settleLive(day.messages, day.has_more);
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    };
    // Повідомлення, до якого перейшли: з посилання чи з цитати.
    const [flash, setFlash] = useState<number | null>(null);
    const flashTimer = useRef(0);
    useEffect(() => () => window.clearTimeout(flashTimer.current), []);
    const jump = async (target: number): Promise<void> => {
        const light = (): void => {
            setFlash(target);
            window.clearTimeout(flashTimer.current);
            flashTimer.current = window.setTimeout(() => setFlash(null), 2000);
        };
        const row = scroller.current?.querySelector<HTMLElement>(`[data-row="${target}"]`);
        if (row) {
            stick.current = false;
            row.scrollIntoView({ block: 'center' });
            return light();
        }
        try {
            const near = await api<{ messages: Message[] }>('GET', `/api/v1/site/messages/${id}/around/${target}`);
            stick.current = false;
            focusDay.current = target;
            setPast({ items: near.messages, more: true });
            light();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    };
    const arrive = useEffectEvent(() => void (message && jump(message)));
    useEffect(() => {
        if (detail) arrive();
    }, [detail !== null]);
    const copyLink = async (m: Message): Promise<void> => {
        await navigator.clipboard.writeText(`https://gamecon.online/messages/${id}?m=${m.id}`);
        toast('Посилання скопійовано.', 'ok');
    };
    /** Вікно дійшло до кінця чату — далі це звичайна жива стрічка. */
    const settleLive = (items: Message[], more: boolean): void => {
        setPast(null);
        setMessages((now) => [...items, ...now.filter((m) => m.id > (items[items.length - 1]?.id ?? 0))]);
        setHasMore(more);
    };
    const newer = async (): Promise<void> => {
        if (!past || loadingNewer.current) return;
        loadingNewer.current = true;
        try {
            const page = await api<{ messages: Message[]; has_newer: boolean }>('GET', `/api/v1/site/messages/${id}/history?after=${past.items[past.items.length - 1].id}`);
            const items = [...past.items, ...page.messages];
            if (page.has_newer) setPast({ ...past, items });
            else settleLive(items, past.more);
        } catch {
            // Немає зв’язку — наступне гортання спробує знову.
        } finally {
            loadingNewer.current = false;
        }
    };
    const toLast = (): void => {
        stick.current = true;
        setPast(null);
    };

    const [sendMenu, setSendMenu] = useState(false);
    const send = async (extra: Record<string, unknown> = {}): Promise<void> => {
        setSendMenu(false);
        if (sending) return;
        const body = text.trim();
        if (editing) {
            if (!body) return;
            setSending(true);
            try {
                await api('PATCH', `/api/v1/site/messages/${id}/messages/${editing.id}`, { body });
                setEditing(null);
                setText('');
                await load();
            } catch (e) {
                toast((e as Error).message, 'error');
            }
            setSending(false);
            return;
        }
        if (!body && files.length === 0 && !extra.sticker_id && !extra['card[kind]']) return;
        setSending(true);
        try {
            const images = files.filter((f) => f.type.startsWith('image/'));
            const other = files.filter((f) => !f.type.startsWith('image/'));
            const upload = await Promise.all([...images.map((f) => ['images[]', f] as const), ...other.map((f) => ['files[]', f] as const)].map(async ([field, f]) => ({ field, name: f.name, type: f.type || 'application/octet-stream', data: await f.arrayBuffer() })));
            await api('POST', `/api/v1/messages/${id}`, { __form: true, fields: { body: body || null, reply_to_id: reply?.id ?? null, ...extra }, files: upload });
            setText('');
            setFiles([]);
            setReply(null);
            toLast();
            window.gamecon.sync.emit('messages');
            await load();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setSending(false);
    };

    const react = async (m: Message, emoji: string): Promise<void> => {
        const mine = m.reactions.find((r) => r.emoji === emoji)?.user_ids.includes(me?.id ?? -1);
        const done = await api<{ message?: Message }>('POST', `/api/v1/site/messages/${id}/messages/${m.id}/react`, { emoji: mine ? null : emoji }).catch((e: Error) => void toast(e.message, 'error'));
        const updated = done?.message;
        if (updated) setPast((p) => p && { ...p, items: p.items.map((x) => (x.id === m.id ? updated : x)) });
        await load();
    };
    const remove = async (m: Message): Promise<void> => {
        if (!window.confirm('Видалити повідомлення?')) return;
        await api('DELETE', `/api/v1/site/messages/${id}/messages/${m.id}`).catch((e: Error) => toast(e.message, 'error'));
        setMessages((x) => x.filter((y) => y.id !== m.id));
        setPast((p) => p && { ...p, items: p.items.filter((x) => x.id !== m.id) });
    };
    const pin = async (m: Message): Promise<void> => {
        await api('POST', `/api/v1/site/messages/${id}/messages/${m.id}/pin`).then(() => toast('Закріплено.'), (e: Error) => toast(e.message, 'error'));
        await load();
    };
    const [soundOpen, setSoundOpen] = useState(false);
    const mute = async (): Promise<void> => {
        await api('POST', `/api/v1/messages/${id}/mute`, { muted: !detail?.conversation.is_muted }).catch(() => undefined);
        await load();
        await onChanged();
    };

    const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send();
        }
        if (e.key === 'Escape') {
            setReply(null);
            setEditing(null);
        }
        if (e.key === 'ArrowUp' && !text) {
            const mine = [...messages].reverse().find((m) => m.user?.id === me?.id && m.type === 'text');
            if (mine) {
                setEditing(mine);
                setText(mine.body ?? '');
            }
        }
    };
    const drop = (e: DragEvent): void => {
        e.preventDefault();
        setFiles((f) => [...f, ...Array.from(e.dataTransfer.files)].slice(0, 10));
    };
    const pick = (): void => {
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.onchange = () => setFiles((f) => [...f, ...Array.from(input.files ?? [])].slice(0, 10));
        input.click();
    };
    const openStickers = async (): Promise<void> => {
        setShowStickers((v) => !v);
        if (!stickers) setStickers(await api<Packs>('GET', '/api/v1/messages/stickers').catch(() => ({ packs: [] })));
    };

    const grouped = useMemo(() => messages, [messages]);
    if (!detail) return <Loading id="messages.Chat" like="bubbles" />;
    const c = detail.conversation;
    const muteLabel = c.is_muted ? 'Увімкнути сповіщення' : 'Без звуку';
    // Підписи кнопок — лише де їм є місце; вузьке окреме вікно показує самі значки.
    const wide = 'hidden @[620px]:inline';
    return (
        <div className="@container relative flex h-full flex-col" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
            <header className="flex items-center gap-3 border-b border-ink/5 px-4 py-3">
                <Avatar user={{ name: c.title, avatar_url: c.avatar_url ?? c.peer?.avatar_url }} size={40} dot={c.peer?.is_online ? 'online' : null} />
                <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{c.title}</div>
                    <div className="truncate text-xs text-ink/65">{c.peer ? (c.peer.is_online ? 'у мережі' : 'не в мережі') : `${c.members_count} учасників`}</div>
                </div>
                {call && !inCall && !call.invited?.includes(me?.id ?? -1) ? (
                    <Button small tone="primary" onClick={() => setInCall({ mode: 'join', callId: call.id })}>
                        <Phone size={14} /> <span>Приєднатися<span className={wide}> до дзвінка</span></span>
                    </Button>
                ) : (
                    <>
                        <Button small title="Дзвінок" onClick={() => setInCall({ mode: 'start' })}>
                            <Phone size={14} /> <span className={wide}>Дзвінок</span>
                        </Button>
                        <Button small title="Відеодзвінок" onClick={() => setInCall({ mode: 'start', video: true })}>
                            <Video size={14} />
                        </Button>
                    </>
                )}
                {c.type === 'direct' && plugins?.chat_streaks !== false && <StreakFlame conversationId={id} />}
                <Button small title="Пошук у чаті" onClick={() => setSearching(true)}>
                    <Search size={14} />
                </Button>
                {plugins?.chat_games !== false && c.can_write && (
                    <Button small title="Гра" onClick={() => setPicking(true)}>
                        <Gamepad2 size={14} /> <span className={wide}>Гра</span>
                    </Button>
                )}
                {c.rally_family && (
                    <Button small title="Терміновий збір" onClick={() => c.rally_family && askRally(c.rally_family.slug)}>
                        <Megaphone size={14} /> <span className={wide}>Збір</span>
                    </Button>
                )}
                <Button small title={muteLabel} onClick={() => void mute()}>
                    {c.is_muted ? <Bell size={14} /> : <BellOff size={14} />} <span className={wide}>{muteLabel}</span>
                </Button>
                {!c.is_muted && plugins?.chat_sounds !== false && (
                    <Button small title="Звук чату" onClick={() => setSoundOpen(true)}>
                        <Volume2 size={14} />
                    </Button>
                )}
                {onDetach && !inCall && (
                    <Button small title="Відкрити в окремому вікні" onClick={() => void detach()}>
                        <ExternalLink size={14} />
                    </Button>
                )}
            </header>
            {soundOpen && <ChatSound conversationId={id} value={c.sound ?? null} onSaved={() => void load()} onClose={() => setSoundOpen(false)} />}
            {call && !inCall && call.invited?.includes(me?.id ?? -1) && (
                <IncomingCall
                    call={call}
                    onAccept={() => setInCall({ mode: 'join', callId: call.id })}
                    onDecline={() => void api('POST', `/api/v1/calls/${call.id}/decline`).then(refreshCall, () => undefined)}
                />
            )}
            {inCall && <DirectCall conversationId={id} callId={inCall.callId} mode={inCall.mode} video={inCall.video} move={inCall.move} plan={inCall.plan} title={c.title} peer={c.peer} onEnd={() => (setInCall(null), void refreshCall(), void load())} />}
            {c.rally_family && (
                <div className="px-4 pt-2 empty:hidden">
                    <RallyBar key={c.rally_family.slug} slug={c.rally_family.slug} />
                </div>
            )}
            {c.pins.length > 0 && (
                <div className="flex items-center gap-2 border-b border-ink/5 bg-gc-accent/[0.06] px-4 py-2 text-sm">
                    <Pin size={14} className="text-gc-accent" />
                    <span className="truncate">{c.pins[c.pins.length - 1].body ?? c.pins[c.pins.length - 1].preview}</span>
                </div>
            )}
            <div
                ref={scroller}
                onScroll={(e) => {
                    const el = e.currentTarget;
                    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                    stick.current = !past && bottom < 80;
                    if (past && bottom < 400) void newer();
                    window.clearTimeout(settle.current);
                    settle.current = window.setTimeout(() => trail(), 200);
                }}
                onClickCapture={(e) => {
                    if (!c.request || !(e.target as Element).closest('a, [data-link]')) return;
                    e.preventDefault();
                    e.stopPropagation();
                    toast('Прийміть запит, щоб відкривати посилання й файли.');
                }}
                className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-3"
            >
                {hasMore && (
                    <div className="pb-2 text-center">
                        <Button small onClick={() => void older()}>
                            Попередні повідомлення
                        </Button>
                    </div>
                )}
                {grouped.map((m, i) => {
                    const line = mark && !mark.far && m.id >= mark.first_id && !(grouped[i - 1] && grouped[i - 1].id >= mark.first_id) && (
                        <div data-unread-mark className="flex items-center gap-3 py-2 text-xs font-semibold text-gc-accent">
                            <span className="h-px flex-1 bg-current opacity-40" />
                            Нові повідомлення · {mark.count}
                            <span className="h-px flex-1 bg-current opacity-40" />
                        </div>
                    );
                    const day = newDay(m.created_at, grouped[i - 1]?.created_at) && <DayMark iso={m.created_at} onOpen={(date) => void openDay(date)} />;
                    if (m.type === 'system') return <Fragment key={m.id}>{day}{line}<div data-row={m.id} className="flex flex-col items-center gap-1.5 py-2 text-xs text-ink/65"><p>{m.body ?? m.preview}</p>{m.missed_call != null && m.missed_call === me?.id && !grouped.slice(i + 1).some((x) => x.user?.id === me.id && x.type !== 'system') && <MissedCallVoice conversationId={id} onSent={() => void load()} />}</div></Fragment>;
                    const mine = m.user?.id === me?.id;
                    const head = !!line || !!day || grouped[i - 1]?.user?.id !== m.user?.id;
                    return (
                        <Fragment key={m.id}>
                        {day}
                        {line}
                        <div
                            data-row={m.id}
                            onClickCapture={
                                picked
                                    ? (e) => {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          choose(m, e.shiftKey);
                                      }
                                    : undefined
                            }
                            className={`group relative ${picked ? 'cursor-pointer pl-9 select-none' : ''} ${picked?.includes(m.id) || flash === m.id ? 'rounded-xl bg-[#2f5df0]/15' : ''} flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${head ? 'pt-2' : ''}`}>
                            {picked && canPick(m) && (
                                <button type="button" role="checkbox" aria-checked={picked.includes(m.id)} aria-label={`Обрати: ${m.body?.slice(0, 60) || 'повідомлення'}`} className="absolute inset-y-0 left-0 flex w-9 items-center justify-center">
                                    {picked.includes(m.id) ? <CircleCheck size={20} className="text-gc-accent" /> : <span className="h-[18px] w-[18px] rounded-full border-2 border-ink/40" />}
                                </button>
                            )}
                            <span className="w-8 shrink-0">{!mine && head && <Avatar user={m.user} size={32} />}</span>
                            <div className={`flex max-w-[68%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                                {!mine && head && c.type !== 'direct' && <span className="mb-0.5 px-1 text-xs text-gc-accent">{m.user?.name}</span>}
                                <div className={`rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed ${m.sticker ? 'bg-transparent p-0' : mine ? 'bg-ink/[0.07]' : 'bg-ink/[0.08]'}`}>
                                    {m.reply_to && (
                                        <button type="button" disabled={m.reply_to.deleted} onClick={() => m.reply_to && void jump(m.reply_to.id)} className="mb-1.5 block w-full border-l-2 border-ink/40 pl-2 text-left text-xs text-ink/70 enabled:hover:text-ink">
                                            <b>{m.reply_to.author}</b> {m.reply_to.deleted ? 'видалене повідомлення' : (m.reply_to.body ?? m.reply_to.preview)}
                                        </button>
                                    )}
                                    {m.sticker && <img src={m.sticker.url} alt={m.sticker.emoji ?? ''} className="h-32 w-32 object-contain" />}
                                    {m.sticker?.group && <span className="block text-[11px] text-gc-accent">{m.sticker.group.name}</span>}
                                    {m.type === 'game' && m.game && <GameCard conversationId={id} messageId={m.id} game={m.game} me={me?.id ?? 0} />}
                                    {m.time_poll && <TimePollCard conversationId={id} message={m} me={me?.id ?? 0} canClose={mine || (c.type === 'group' && !!c.can_pin)} onChange={() => void load()} />}
                                    {m.type === 'call_plan' && m.call_plan && (
                                        <CallPlanCard
                                            conversationId={id}
                                            message={m}
                                            me={me?.id ?? 0}
                                            canManage={mine || (c.type === 'group' && c.can_pin)}
                                            inCall={!!inCall}
                                            onEnter={() => setInCall({ mode: 'start', plan: m.id })}
                                            onChange={() => void load()}
                                            onEdit={() => setPlanning({ message: m })}
                                        />
                                    )}
                                    {m.attachments.map((a) =>
                                        a.type === 'image' && a.url ? (
                                            <StrangerPhotoGate key={a.id} veiled={!mine && Array.isArray(c.photos_from) && !c.photos_from.includes(m.user?.id ?? 0)}>
                                                <SmartImage src={a.url} onClick={setZoom} className="mb-1 max-h-72 max-w-full rounded-xl object-cover" />
                                            </StrangerPhotoGate>
                                        ) : a.type === 'voice' && a.url ? (
                                            <SmartAudio key={a.id} src={a.url} />
                                        ) : a.url ? (
                                            <button key={a.id} type="button" data-link onClick={() => void downloadFile(a.url!, a.name ?? 'файл')} className="my-1 flex items-center gap-2 rounded-xl bg-black/20 px-3 py-2 text-left">
                                                <FileText size={18} />
                                                <span className="min-w-0">
                                                    <span className="block truncate text-sm">{a.name}</span>
                                                    <span className="text-[11px] text-ink/65">{size(a.size)}</span>
                                                </span>
                                                <Download size={15} className="text-ink/70" />
                                            </button>
                                        ) : null,
                                    )}
                                    {m.card && <div data-link><ChatCardBlock card={m.card} conversationId={id} onJump={(to) => void jump(to)} /></div>}
                                    {m.body && m.type !== 'game' && !m.call_plan && !m.time_poll && (
                                        <ScamGate warning={mine ? null : (m.scam ?? null)}>
                                            <p className="break-words whitespace-pre-wrap">
                                                <EmojiText text={m.body} emoji={m.emoji} />
                                            </p>
                                        </ScamGate>
                                    )}
                                    {!m.body && !m.sticker && !m.card && m.attachments.length === 0 && <p className="text-ink/70">{m.preview}</p>}
                                    <span className="mt-0.5 block text-right text-[11px] text-ink/65">
                                        {m.quiet && <BellOff size={11} role="img" aria-label="Надіслано без звуку" className="mr-1 inline align-[-1px]" />}
                                        {m.edited_at ? 'змінено · ' : ''}
                                        {new Date(m.created_at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                </div>
                                {m.reactions.length > 0 && (
                                    <div className="mt-1 flex gap-1">
                                        {m.reactions.map((r) => (
                                            <Reactors key={r.emoji} path={`/messages/${id}/messages/${m.id}/reactions`} reaction={r.emoji}>
                                                <button type="button" onClick={() => void react(m, r.emoji)} className={`rounded-full px-2 py-0.5 text-xs ring-1 ${r.user_ids.includes(me?.id ?? -1) ? 'bg-gc-accent/15 ring-gc-accent/50' : 'bg-ink/[0.05] ring-ink/10'}`}>
                                                    {r.emoji} {r.count}
                                                </button>
                                            </Reactors>
                                        ))}
                                    </div>
                                )}
                            </div>
                            {/* Дії при наведенні. */}
                            <div className={`flex items-center gap-0.5 self-center opacity-0 transition ${picked ? 'invisible' : 'group-hover:opacity-100'}`}>
                                <Reacts onPick={(e) => void react(m, e)} />
                                <MsgAction label="Відповісти" onClick={() => (setReply(m), setEditing(null))}>
                                    <CornerUpLeft size={15} />
                                </MsgAction>
                                {mine && m.type === 'text' && (
                                    <MsgAction label="Редагувати" onClick={() => (setEditing(m), setText(m.body ?? ''), setReply(null))}>
                                        <Pencil size={14} />
                                    </MsgAction>
                                )}
                                {plugins?.message_links !== false && (
                                    <MsgAction label="Копіювати посилання" onClick={() => void copyLink(m)}>
                                        <Link2 size={15} />
                                    </MsgAction>
                                )}
                                <MsgAction label="Обрати" onClick={() => choose(m)}>
                                    <CircleCheck size={15} />
                                </MsgAction>
                                {c.can_pin && (
                                    <MsgAction label="Закріпити" onClick={() => void pin(m)}>
                                        <Pin size={14} />
                                    </MsgAction>
                                )}
                                {mine && (
                                    <MsgAction label="Видалити" onClick={() => void remove(m)}>
                                        <Trash2 size={14} />
                                    </MsgAction>
                                )}
                            </div>
                        </div>
                        </Fragment>
                    );
                })}
            </div>
            {past && (
                <div className="relative">
                    <button type="button" onClick={toLast} className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 h-9 items-center gap-1.5 rounded-xl bg-[#2f5df0] px-4 text-xs font-semibold text-white">
                        <ArrowDown size={14} />
                        До останніх{below > 0 && ` · ${below}`}
                    </button>
                </div>
            )}
            {!past && below > 0 && (
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => {
                            stick.current = true;
                            scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
                            trail();
                        }}
                        className="absolute right-4 bottom-3 z-10 flex h-9 items-center gap-1.5 rounded-xl bg-[#2f5df0] px-4 text-xs font-semibold text-white"
                    >
                        <ArrowDown size={14} />
                        Нових: {below}
                    </button>
                </div>
            )}
            {c.request && <RequestBar id={id} name={c.title} onAccepted={load} onGone={onGone} />}
            {/* Поле вводу. */}
            {picked && (
                <SelectionBar
                    conversationId={id}
                    picked={messages.filter((m) => picked.includes(m.id))}
                    me={me?.id ?? 0}
                    manager={c.type === 'group' && (c.my_role === 'owner' || c.my_role === 'admin')}
                    forwardOn={plugins?.forward_message !== false}
                    onClose={stopPicking}
                    onDeleted={(ids) => {
                        setMessages((x) => x.filter((m) => !ids.includes(m.id)));
                        setPast((p) => p && { ...p, items: p.items.filter((m) => !ids.includes(m.id)) });
                        setPicked(null);
                    }}
                />
            )}
            {picked ? null : c.can_write ? (
                <div className="border-t border-ink/5 p-3">
                    {(reply || editing) && (
                        <div className="mb-2 flex items-center gap-2 rounded-xl bg-ink/[0.05] px-3 py-2 text-sm">
                            {editing ? <Pencil size={14} className="text-gc-accent" /> : <CornerUpLeft size={14} className="text-gc-accent" />}
                            <span className="min-w-0 flex-1 truncate text-ink/70">{editing ? 'Редагування' : `Відповідь ${reply?.user?.name ?? ''}: ${reply?.body ?? reply?.preview ?? ''}`}</span>
                            <button type="button" aria-label="Скасувати" onClick={() => (setReply(null), setEditing(null), editing && setText(''))} className="text-ink/65 hover:text-ink">
                                <X size={15} />
                            </button>
                        </div>
                    )}
                    {files.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-2">
                            {files.map((f, i) => (
                                <span key={i} className="relative flex items-center gap-2 rounded-xl bg-ink/[0.05] p-1.5 pr-7 text-xs">
                                    {f.type.startsWith('image/') ? <img src={URL.createObjectURL(f)} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <FileText size={18} />}
                                    <span className="max-w-32 truncate">{f.name}</span>
                                    <button type="button" aria-label="Прибрати" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="absolute top-1 right-1 text-ink/65 hover:text-ink">
                                        <X size={13} />
                                    </button>
                                    {canEdit && f.type.startsWith('image/') && (
                                        <button type="button" aria-label="Редагувати скриншот" title="Розмити, стрілки, текст, обрізка" onClick={() => setShotEdit(i)} className="absolute right-1 bottom-1 text-ink/65 hover:text-ink">
                                            <PenLine size={13} />
                                        </button>
                                    )}
                                </span>
                            ))}
                        </div>
                    )}
                    {shotEdit !== null && files[shotEdit] && (
                        <ScreenshotEditor
                            file={files[shotEdit]}
                            onClose={() => setShotEdit(null)}
                            onDone={(edited) => {
                                setFiles((x) => x.map((f, j) => (j === shotEdit ? edited : f)));
                                setShotEdit(null);
                            }}
                        />
                    )}
                    {showStickers && stickers && (
                        <div className="mb-2 max-h-56 overflow-y-auto rounded-xl bg-ink/[0.04] p-2">
                            {stickers.packs
                                .filter((p) => !p.locked)
                                .map((p) => (
                                    <div key={p.id} className="mb-2">
                                        <p className="mb-1 text-xs text-ink/65">{p.name}</p>
                                        <div className="flex flex-wrap gap-1">
                                            {p.stickers.map((s) => (
                                                <button key={s.id} type="button" onClick={() => (setShowStickers(false), void send({ sticker_id: s.id }))} className="rounded-lg p-1 hover:bg-ink/10">
                                                    <img src={s.url} alt={s.emoji} className="h-12 w-12 object-contain" />
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                        </div>
                    )}
                    {plugins?.smart_replies !== false && <SmartReplies conversationId={id} lastId={[...messages].reverse().find((m) => m.user && m.user.id !== me?.id && m.type !== 'system')?.id ?? 0} onPick={setText} />}
                    <div className="relative">
                        {cardKind && (
                            <ChatCardPicker
                                kind={cardKind}
                                onClose={() => setCardKind(null)}
                                onPick={(c) => {
                                    setCardKind(null);
                                    void send({ 'card[kind]': c.kind, 'card[id]': c.id });
                                }}
                            />
                        )}
                        {cardMenu && !cardKind && (
                            <div className="absolute bottom-2 left-12 z-10 w-40 rounded-xl bg-gc-pop p-1 shadow-xl ring-1 ring-ink/10">
                                {cardKinds.map((k) => (
                                    <button
                                        key={k.kind}
                                        type="button"
                                        onClick={() => {
                                            setCardMenu(false);
                                            setCardKind(k.kind);
                                        }}
                                        className="block w-full rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-ink/5"
                                    >
                                        {k.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <div className="flex items-end gap-2">
                        <ComposerButton label="Фото чи файл" onClick={pick}>
                            <ImagePlus size={19} />
                        </ComposerButton>
                        {cardKinds.length > 0 && (
                            <ComposerButton label="Кіно, музика чи гра" onClick={() => (setCardKind(null), setCardMenu((v) => !v))}>
                                <Clapperboard size={19} />
                            </ComposerButton>
                        )}
                        {plugins?.call_plans !== false && c.can_call && c.calls_enabled && !c.community_channel_id && (
                            <ComposerButton label="Запланувати дзвінок" onClick={() => setPlanning({})}>
                                <CalendarClock size={19} />
                            </ComposerButton>
                        )}
                        {plugins?.time_polls && c.type === 'group' && (
                            <ComposerButton label="Коли всім зручно" onClick={() => setAskingTime(true)}>
                                <CalendarCheck size={19} />
                            </ComposerButton>
                        )}
                        <ComposerButton label="Стікери" onClick={() => void openStickers()}>
                            <Sticker size={19} />
                        </ComposerButton>
                        <textarea
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            onKeyDown={onKey}
                            onPaste={(e) => {
                                const pasted = Array.from(e.clipboardData.files);
                                if (pasted.length) setFiles((f) => [...f, ...pasted].slice(0, 10));
                            }}
                            rows={Math.min(6, Math.max(1, text.split('\n').length))}
                            placeholder="Повідомлення…"
                            className="max-h-40 min-h-11 flex-1 resize-none rounded-2xl bg-ink/[0.06] px-4 py-2.5 text-[14px] outline-none ring-1 ring-ink/10 placeholder:text-ink/55 focus:ring-gc-accent/50"
                        />
                        {sendMenu && (
                            <>
                                <button type="button" aria-label="Закрити меню" className="fixed inset-0 z-30 cursor-default" onClick={() => setSendMenu(false)} />
                                <button type="button" autoFocus onClick={() => void send({ quiet: '1' })} onKeyDown={(e) => e.key === 'Escape' && setSendMenu(false)} className="absolute right-0 bottom-14 z-40 flex items-center gap-2.5 rounded-xl bg-gc-pop px-3.5 py-2.5 text-sm text-ink shadow-xl ring-1 ring-ink/10 hover:bg-ink/10">
                                    <BellOff size={16} /> Надіслати без звуку
                                </button>
                            </>
                        )}
                        <button type="button" disabled={sending} onClick={() => void send()} onContextMenu={(e) => {
                                e.preventDefault();
                                if (!editing && plugins?.quiet_messages !== false && (text.trim() || files.length)) setSendMenu(true);
                            }} aria-label="Надіслати" title={editing || plugins?.quiet_messages === false ? 'Надіслати' : 'Надіслати · правий клік — без звуку'} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gc-action text-ink disabled:opacity-40">
                            {editing ? <Check size={19} /> : <SendHorizontal size={19} />}
                        </button>
                    </div>
                </div>
            ) : (
                <p className="border-t border-ink/5 p-4 text-center text-sm text-ink/65">У цьому чаті писати не можна.</p>
            )}
            {askingTime && <TimePollDialog conversationId={id} onClose={() => setAskingTime(false)} onSaved={() => void load()} />}
            {planning && <CallPlanDialog conversationId={id} message={planning.message} onClose={() => setPlanning(null)} onSaved={() => void load()} />}
            {searching && <ChatSearch conversationId={id} onClose={() => setSearching(false)} />}
            {picking && <GamePicker conversationId={id} onSent={() => void load()} onClose={() => setPicking(false)} />}
            {zoom && (
                <div className="absolute inset-0 z-50 grid place-items-center rounded-2xl bg-black/85 p-6" onClick={() => setZoom(null)}>
                    <img src={zoom} alt="" className="max-h-full max-w-full rounded-lg" />
                </div>
            )}
        </div>
    );
}

function MsgAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" aria-label={label} title={label} onClick={onClick} className="grid h-8 w-8 place-items-center rounded-lg text-ink/70 hover:bg-ink/10 hover:text-ink">
            {children}
        </button>
    );
}

function ComposerButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" aria-label={label} title={label} onClick={onClick} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/65 ring-1 ring-ink/10 hover:bg-ink/10 hover:text-ink">
            {children}
        </button>
    );
}

function Reacts({ onPick }: { onPick: (emoji: string) => void }) {
    const [open, setOpen] = useState(false);
    return (
        <span className="relative">
            <MsgAction label="Реакція" onClick={() => setOpen((v) => !v)}>
                <Smile size={15} />
            </MsgAction>
            {open && (
                <span className="absolute bottom-9 left-1/2 z-20 flex -translate-x-1/2 gap-0.5 rounded-full bg-gc-pop px-1.5 py-1 shadow-xl ring-1 ring-ink/10">
                    {EMOJI.map((e) => (
                        <button key={e} type="button" onClick={() => (setOpen(false), onPick(e))} className="rounded-full px-1 text-lg hover:scale-125">
                            {e}
                        </button>
                    ))}
                </span>
            )}
        </span>
    );
}

/** Новий чат: друзі й контакти, пошук за іменем. */
function NewChat({ onClose, onOpen }: { onClose: () => void; onOpen: (id: number) => Promise<void> }) {
    const [users, setUsers] = useState<User[] | null>(null);
    const [q, setQ] = useState('');
    useEffect(() => {
        void api<{ users: User[] }>('GET', '/api/v1/messages/contacts').then((r) => setUsers(r.users), () => setUsers([]));
    }, []);
    const start = async (u: User): Promise<void> => {
        const r = await api<{ conversation?: { id: number }; id?: number }>('POST', `/api/v1/messages/with/${u.id}`);
        await onOpen(r.conversation?.id ?? r.id ?? 0);
    };
    return (
        <Modal title="Новий чат" onClose={onClose}>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ім’я" autoFocus />
            <ul className="mt-3 max-h-96 overflow-y-auto">
                {users === null && <Loading id="messages.NewChat" like="rows" />}
                {users
                    ?.filter((u) => !q || u.name.toLowerCase().includes(q.toLowerCase()))
                    .map((u) => (
                        <li key={u.id}>
                            <button type="button" onClick={() => void start(u)} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-ink/5">
                                <Avatar user={u} size={36} dot={u.is_online ? 'online' : null} />
                                <span className="text-sm">{u.name}</span>
                            </button>
                        </li>
                    ))}
            </ul>
        </Modal>
    );
}

/** Голосове: публічне — напряму, приватне — через Main з токеном. */
function SmartAudio({ src }: { src: string }) {
    const [url, setUrl] = useState<string | null>(src.startsWith('http') ? src : null);
    useEffect(() => {
        if (!src.startsWith('http')) void window.gamecon.blob(src.startsWith('/api/') ? src : `/api/v1${src}`).then(setUrl);
    }, [src]);
    return url ? <audio controls src={url} className="my-1 h-9" /> : <span className="text-xs text-ink/65">Голосове…</span>;
}

/** Повідомлення, схоже на шахрайство: розмите з поясненням, відкривається на вимогу. */
function ScamGate({ warning, children }: { warning: string | null; children: ReactNode }) {
    const [shown, setShown] = useState(false);
    if (!warning || shown) return <>{children}</>;
    return (
        <div className="max-w-80 space-y-1.5">
            <p className="flex items-start gap-1.5 text-[13px] font-medium text-amber-200">
                <ShieldAlert size={15} className="mt-0.5 shrink-0" /> Схоже на шахрайство: {warning}
            </p>
            <div aria-hidden className="pointer-events-none blur-sm select-none">
                {children}
            </div>
            <button type="button" onClick={() => setShown(true)} className="text-xs text-ink/70 underline hover:text-ink">
                Однаково показати
            </button>
        </div>
    );
}
