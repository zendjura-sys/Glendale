import { useOnline } from '@/hooks/use-online';
import {
    addToOutbox,
    outboxMessage,
    readOutbox,
    removeFromOutbox,
} from '@/lib/chat-outbox';
import { Link, router, usePage } from '@inertiajs/react';
import { BubblesSkeleton } from '@/components/gc/skeletons';
import {
    CloudOff,
    ArrowDown,
    ArrowUp,
    BellOff,
    ChevronLeft,
    Info,
    Phone,
    PhoneOff,
    Sparkles,
    Settings,
    Tags,
    StickyNote,
    Search,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ChatRolesProvider } from './chat-mentions';
import {
    useCallback,
    useEffect,
    useEffectEvent,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { toast } from 'sonner';
import { holdLinks, MessageRequestBar } from './message-request';
import { RallyBar } from '@/components/families/rally';
import { LookalikeNotice } from '@/components/gc/lookalike-notice';
import { CatchUpCard } from './catch-up';
import { DirectBotBar } from './direct-bot-bar';
import { Lightbox } from '@/components/gc/media-grid';
import { VerifiedBadge } from '@/components/gc/verified-badge';
import { PlusBadge } from '@/components/gc/plus';
import { useRealtime, useResync } from '@/hooks/use-realtime';
import { api, ApiError } from '@/lib/api';
import type { BotResult } from './bot-message';
import { dayLabel, lastSeen, plural } from '@/lib/format';
import { inbox } from '@/lib/inbox';
import { cn } from '@/lib/utils';
import { leaveVoice, startCall, useVoice } from '@/lib/voice';
import type { CallState } from '@/lib/voice';
import type {
    BotCommandItem,
    ChatPin,
    Attachment,
    ChatAttachment,
    ChatHistory,
    ChatGame,
    ChatMessage,
    ConversationDetails,
    ConversationSummary,
    OutgoingMessage,
} from '@/types';
import { Composer } from './composer';
import { ChatMenu } from './chat-menu';
import { ConversationAvatar } from './conversation-avatar';
import { MessageAroundDialog } from './message-around-dialog';
import { useChatPast } from './use-chat-past';
import { MessageBubble, SystemMessage } from './message-bubble';
import {
    ForwardPanel,
    SelectionBar,
    SelectionMark,
    canForward,
    useMessageSelection,
} from './message-selection';
import { RemindDialog } from './remind-dialog';
import { ReportDialog } from './report-dialog';
import { ChatBackdrop, ChatBackgroundDialog } from './chat-background';
import { AiSummaryDialog } from './ai-summary-dialog';
import {
    ChatSearchDialog,
    SmartReplies,
    StreakFlame,
    startChatGame,
} from './chat-fun';
import { BingoStart } from './chat-bingo';
import { ChatBotsDialog } from './chat-bots-dialog';
import { GuestBanDialog } from './guest-ban-dialog';
import { ChatSharedDialog } from './chat-shared-dialog';
import { DocPreviewDialog } from './doc-preview';
import type { PreviewFile } from './doc-preview';
import { RestrictDialog } from './restrict-dialog';
import { NoteDialog, PinnedBar, ThreadPanel } from './chat-extras';
import type { BubbleActions } from './message-bubble';
import { tr } from '@/lib/i18n';
import { formWithUploads } from '@/lib/upload';
import { usePlugin } from '@/lib/plugins';

const EDIT_WINDOW_MS = 24 * 3600 * 1000;
const GROUP_GAP_MS = 5 * 60 * 1000;
const TYPING_TTL_MS = 4000;

type Props = {
    active: ConversationDetails;
    history: ChatHistory;
    conversations: ConversationSummary[];
    draft?: string | null;
    onRead: (conversationId: number) => void;
    onOpenInfo: () => void;
    onTypingChange: (name: string | null) => void;
    /** Бесіда — канал спільноти: свій значок, тема замість кількості учасників, без дій вхідних. */
    channel?: {
        icon: LucideIcon;
        topic: string | null;
        onBack: () => void;
        onSettings?: () => void;
        /** Надіслати повідомлення «реакція — роль» (керівники спільноти). */
        onRolePick?: () => void;
    };
    /** Куди веде «Назад» на телефоні (Хаб повертає до свого списку). */
    backHref?: string;
};

const NO_ROLES: NonNullable<ConversationDetails['mention_roles']> = [];

/** Скільки останніх рядків завжди намальовано: від їхньої висоти залежить «притиснутий» низ чату. */
const LIVE_ROWS = 30;
/** Повернулись униз — старішого за стільки повідомлень у пам’яті не тримаємо, догорнуть — завантажимо. */
const KEEP_ROWS = 120;

/** Паузи перед повторним надсиланням, мс. */
const RETRY_DELAYS = [2_000, 6_000, 15_000];

type Pending = { message: OutgoingMessage; replyTo: number | null };

function TypingDots() {
    return (
        <span className="inline-flex items-center gap-[3px] align-middle">
            {[0, 1, 2].map((i) => (
                <span
                    key={i}
                    className="size-1 animate-bounce rounded-full bg-sky-400"
                    style={{ animationDelay: `${i * 0.15}s` }}
                />
            ))}
        </span>
    );
}

export function ChatView({
    active,
    history,
    conversations,
    draft = null,
    onRead,
    onOpenInfo,
    onTypingChange,
    channel,
    backHref = '/messages',
}: Props) {
    const { auth } = usePage().props;
    const me = auth.user;
    const isGroup = active.type === 'group';
    const canManage = active.my_role === 'owner' || active.my_role === 'admin';

    const voice = useVoice();
    const [call, setCall] = useState<CallState | null>(active.call ?? null);
    useEffect(() => setCall(active.call ?? null), [active.id, active.call]);
    const inThisCall =
        voice.kind === 'call' &&
        voice.conversationId === active.id &&
        voice.status !== 'idle';
    const canCall = Boolean(active.can_call && active.calls_enabled);

    const [messages, setMessages] = useState<ChatMessage[]>(history.messages);
    const [hasMore, setHasMore] = useState(history.has_more);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [farSeen, setFarSeen] = useState(false);
    const [readUpTo, setReadUpTo] = useState(active.read_up_to);
    const [typing, setTyping] = useState<Record<number, string>>({});
    const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
    const [editing, setEditing] = useState<ChatMessage | null>(null);
    const [lightbox, setLightbox] = useState<{
        items: Attachment[];
        index: number;
    } | null>(null);
    const [highlight, setHighlight] = useState<number | null>(null);
    const [around, setAround] = useState<number | null>(null);
    const [reminding, setReminding] = useState<ChatMessage | null>(null);
    const messageLinksOn = usePlugin('message_links');
    const remindersOn = usePlugin('message_reminders');
    const callPlansOn = usePlugin('call_plans');
    // Межа «Нові повідомлення» — така, якою була на мить відкриття; зникає з виходом із чату.
    const [mark] = useState(() => active.unread_mark ?? null);
    const [readAtOpen] = useState(
        () => mark?.after ?? Math.max(0, ...history.messages.map((m) => m.id)),
    );
    const [newBelow, setNewBelow] = useState(
        mark && !mark.far ? mark.count : 0,
    );

    const scrollRef = useRef<HTMLDivElement>(null);
    const cardRef = useRef<HTMLDivElement>(null);
    const stickRef = useRef(true);
    /** Найновіше повідомлення, до якого людина догорнула. */
    const seenRef = useRef(mark?.after ?? 0);
    const openedRef = useRef(!mark || mark.far);
    const seenTimer = useRef<number | undefined>(undefined);
    const anchorRef = useRef<number | null>(null);
    const lastMarkedRef = useRef(0);
    const pendingRef = useRef(new Map<string, Pending>());
    const inFlightRef = useRef(0);
    const sendingRef = useRef(new Set<string>());
    const retryRef = useRef(new Map<string, number>());
    const ownEchoRef = useRef<ChatMessage[]>([]);
    const typingTimers = useRef(new Map<number, number>());
    const lastWhisper = useRef(0);
    const past = useChatPast({
        id: active.id,
        messages,
        setMessages,
        hasMore,
        setHasMore,
        scrollRef,
        stickRef,
        onLive: () => resync(),
    });

    const scrollToBottom = useCallback((smooth = false) => {
        const el = scrollRef.current;
        if (!el) return;
        el.scrollTo({
            top: el.scrollHeight,
            behavior: smooth ? 'smooth' : 'auto',
        });
    }, []);

    useLayoutEffect(() => {
        const el = scrollRef.current;
        if (!el) return;

        if (!openedRef.current) {
            // Перше відкриття: ставимо риску вгорі, під зведенням «Поки вас не було».
            openedRef.current = true;
            const line = el.querySelector<HTMLElement>('[data-unread-mark]');
            if (line) {
                el.scrollTop +=
                    line.getBoundingClientRect().top -
                    el.getBoundingClientRect().top -
                    (cardRef.current?.offsetHeight ?? 0) -
                    40;
                stickRef.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                if (stickRef.current) setNewBelow(0);

                return;
            }
            setNewBelow(0);
        }

        if (past.place()) return;
        if (anchorRef.current !== null) {
            el.scrollTop += el.scrollHeight - anchorRef.current;
            anchorRef.current = null;
        } else if (stickRef.current) {
            el.scrollTop = el.scrollHeight;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messages]);

    useEffect(() => {
        inbox.setActive(active.id);

        return () => inbox.setActive(null);
    }, [active.id]);

    useEffect(() => {
        setReadUpTo((value) => Math.max(value, active.read_up_to));
    }, [active.read_up_to]);

    /** Останнє повідомлення, яке видно цілком (або хоча б його початок, якщо воно вище за екран). */
    const lastVisible = () => {
        const el = scrollRef.current;
        if (!el) return 0;
        const bottom = el.getBoundingClientRect().bottom;
        const rows = el.querySelectorAll<HTMLElement>('[data-row]');
        for (let i = rows.length - 1; i >= 0; i--) {
            const box = rows[i].getBoundingClientRect();
            if (
                box.bottom <= bottom + 8 ||
                (box.height > el.clientHeight && box.top < bottom - 80)
            )
                return Number(rows[i].dataset.row);
        }

        return 0;
    };

    // Прочитаним стає лише те, до чого людина справді догорнула.
    const markRead = useEffectEvent(() => {
        // Відкрито давню дату: на лічильник нового це не впливає.
        if (document.visibilityState !== 'visible' || past.pastRef.current)
            return;

        const incoming = messages.filter(
            (m) => !m.pending && m.id > 0 && m.user?.id !== me.id,
        );
        const newest = incoming[incoming.length - 1]?.id ?? 0;
        const reached = stickRef.current
            ? newest
            : Math.min(newest, lastVisible());
        seenRef.current = Math.max(seenRef.current, reached);
        // Скільки ще чекає нижче — на кнопці «вниз».
        setNewBelow((count) =>
            stickRef.current
                ? 0
                : count === 0
                  ? 0
                  : incoming.filter((m) => m.id > seenRef.current).length,
        );

        // Не вгорі давно прочитаного: позначаємо лише рух уперед.
        const last = incoming.filter((m) => m.id <= reached).pop();
        if (!last || last.id <= lastMarkedRef.current || last.id <= readAtOpen)
            return;
        const previous = lastMarkedRef.current;
        lastMarkedRef.current = last.id;
        if (last.id === newest) onRead(active.id);

        void api<{ unread_total: number }>(
            'POST',
            `/messages/${active.id}/read`,
            { message_id: last.id },
        )
            .then((response) => inbox.setUnread(response.unread_total))
            .catch(() => {
                lastMarkedRef.current = previous;
            });
    });

    useEffect(() => {
        markRead();
    }, [messages]);

    useEffect(() => {
        const onVisible = () => markRead();
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', onVisible);

        return () => {
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', onVisible);
        };
    }, []);

    const typingNames = Object.values(typing);
    const typingLabel = typingNames.length
        ? isGroup
            ? typingNames.length === 1
                ? typingNames[0]
                : tr('{length} учасники', { length: typingNames.length })
            : (active.peer?.first_name ?? '')
        : null;

    useEffect(() => {
        onTypingChange(typingLabel);
    }, [typingLabel, onTypingChange]);

    useEffect(() => {
        const timers = typingTimers.current;

        return () => {
            timers.forEach((timer) => window.clearTimeout(timer));
            window.clearTimeout(seenTimer.current);
        };
    }, []);

    const stopTyping = (userId: number) => {
        window.clearTimeout(typingTimers.current.get(userId));
        typingTimers.current.delete(userId);
        setTyping((current) => {
            if (!(userId in current)) return current;
            const next = { ...current };
            delete next[userId];

            return next;
        });
    };

    const appendIncoming = (message: ChatMessage) => {
        if (!stickRef.current && message.user?.id !== me.id) {
            setNewBelow((count) => count + 1);
        }
        if (past.hold(message)) return;

        setMessages((current) =>
            current.some((m) => m.id === message.id)
                ? current.map((m) => (m.id === message.id ? message : m))
                : [...current, message],
        );
    };

    // Команди «/» ботів, встановлених у цій бесіді.
    const devBotsOn = usePlugin('gc_bots');
    const [botCommands, setBotCommands] = useState<BotCommandItem[]>([]);
    useEffect(() => {
        setBotCommands([]);
        if (!devBotsOn || active.type !== 'group') return;
        let cancelled = false;
        api<{ commands: BotCommandItem[] }>(
            'GET',
            `/messages/${active.id}/commands`,
        )
            .then((data) => !cancelled && setBotCommands(data.commands))
            .catch(() => undefined);

        return () => {
            cancelled = true;
        };
    }, [active.id, active.type, devBotsOn]);

    // Приховані відповіді ботів (бачу лише я) — на особистому каналі.
    useRealtime(`App.Models.User.${me.id}`, {
        'bot.ephemeral': (event: {
            conversation_id: number;
            message: ChatMessage;
        }) => {
            if (event.conversation_id === active.id)
                appendIncoming(event.message);
        },
    });

    const whisper = useRealtime(`conversation.${active.id}`, {
        'message.sent': ({ message }: { message: ChatMessage }) => {
            if (message.user) stopTyping(message.user.id);
            // Відповідь у гілці — лише у вікні гілки, не в основній стрічці.
            if (message.thread_root_id) {
                window.dispatchEvent(
                    new CustomEvent('gc:thread', { detail: message }),
                );

                return;
            }

            // Своє: або відлуння того, що саме надсилаємо, або написане з іншого пристрою.
            // Розберемось, коли сервер відповість (settleOwn) — інакше на мить був би дубль.
            if (message.user?.id === me.id && inFlightRef.current > 0) {
                ownEchoRef.current.push(message);

                return;
            }

            appendIncoming(message);
        },
        'message.updated': ({ message }: { message: ChatMessage }) => {
            setMessages((current) =>
                current.map((m) =>
                    m.id === message.id
                        ? // У трансляції «мій вибір» в опитуванні — того, хто голосував; свій лишаємо.
                          message.poll && m.poll
                            ? {
                                  ...message,
                                  poll: { ...message.poll, mine: m.poll.mine },
                              }
                            : message
                        : m,
                ),
            );
        },
        'message.deleted': ({ id }: { id: number }) => {
            setMessages((current) =>
                current
                    .filter((m) => m.id !== id)
                    .map((m) =>
                        m.reply_to?.id === id
                            ? {
                                  ...m,
                                  reply_to: {
                                      ...m.reply_to,
                                      body: null,
                                      deleted: true,
                                  },
                              }
                            : m,
                    ),
            );
        },
        'conversation.read': (event: {
            user_id: number;
            message_id: number;
        }) => {
            if (event.user_id !== me.id) {
                setReadUpTo((value) => Math.max(value, event.message_id));
            }
        },
        'conversation.updated': () => {
            router.reload({ only: ['active', 'conversations'] });
        },
        'call.updated': (event: {
            conversation_id: number;
            call: CallState | null;
        }) => {
            if (event.conversation_id === active.id) setCall(event.call);
        },
        'client-typing': (event: { user_id: number; name: string }) => {
            if (event.user_id === me.id) return;
            window.clearTimeout(typingTimers.current.get(event.user_id));
            setTyping((current) =>
                current[event.user_id] === event.name
                    ? current
                    : { ...current, [event.user_id]: event.name },
            );
            typingTimers.current.set(
                event.user_id,
                window.setTimeout(
                    () => stopTyping(event.user_id),
                    TYPING_TTL_MS,
                ),
            );
        },
    });

    /** Свіжа сторінка історії поверх показаної: нове, правки й видалення, що сталися без нас. */
    const mergeLatest = (fresh: ChatHistory) => {
        const first = fresh.messages[0];
        // Приховані відповіді ботів мають від’ємні номери, тож беремо найбільший, а не останній.
        const last = Math.max(
            0,
            ...messages.filter((m) => !m.pending).map((m) => m.id),
        );
        // Пропустили більше сторінки — старе не стикується з новим, починаємо зі свіжого.
        const gap = !first || !last || first.id > last;
        if (gap) setHasMore(fresh.has_more);
        const ids = new Set(fresh.messages.map((m) => m.id));
        const added = fresh.messages.filter(
            (m) => m.user?.id !== me.id && m.id > last,
        ).length;
        if (!stickRef.current && added > 0)
            setNewBelow((count) => count + added);
        setMessages((current) => [
            ...(gap || !first
                ? []
                : current.filter((m) => !m.pending && m.id < first.id)),
            ...fresh.messages,
            ...current.filter(
                (m) =>
                    // Свої в дорозі, приховані відповіді ботів і те, що надійшло під час запиту.
                    m.pending || (!ids.has(m.id) && (m.id > last || m.id < 0)),
            ),
        ]);
    };
    const merge = useEffectEvent(mergeLatest);
    const resync = () => {
        if (past.pastRef.current) return;
        void api<ChatHistory>('GET', `/messages/${active.id}/history`)
            .then((fresh) => {
                if (!past.pastRef.current) merge(fresh);
            })
            .catch(() => undefined);
    };
    useResync(resync);

    const dropFar = () => {
        if (messages.length <= KEEP_ROWS * 2) return;
        setMessages((current) => current.slice(-KEEP_ROWS));
        setHasMore(true);
    };

    const settleOwn = () => {
        inFlightRef.current -= 1;
        if (inFlightRef.current > 0) return;
        ownEchoRef.current.splice(0).forEach(appendIncoming);
    };

    const onScroll = () => {
        const el = scrollRef.current;
        if (!el) return;

        const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
        const wasStuck = stickRef.current;
        stickRef.current = fromBottom < 80 && !past.pastRef.current;
        if (fromBottom < 400) past.newer();

        if (stickRef.current && !wasStuck) {
            setNewBelow(0);
            markRead();
            dropFar();
        } else if (!stickRef.current) {
            window.clearTimeout(seenTimer.current);
            seenTimer.current = window.setTimeout(() => markRead(), 250);
        }

        if (el.scrollTop < 160 && hasMore && !loadingOlder) {
            const first = messages.find((m) => !m.pending);
            if (!first) return;
            setLoadingOlder(true);

            void api<ChatHistory>(
                'GET',
                `/messages/${active.id}/history?before=${first.id}`,
            )
                .then((older) => {
                    anchorRef.current = el.scrollHeight;
                    setMessages((current) => {
                        const known = new Set(current.map((m) => m.id));

                        return [
                            ...older.messages.filter((m) => !known.has(m.id)),
                            ...current,
                        ];
                    });
                    setHasMore(older.has_more);
                })
                .finally(() => setLoadingOlder(false));
        }
    };

    const deliver = (localId: string) => {
        const payload = pendingRef.current.get(localId);
        if (!payload) return;
        // Немає мережі — не смикаємо сервер: повідомлення чекає в черзі й піде саме.
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setMessages((current) =>
                current.map((m) =>
                    m.local_id === localId ? { ...m, pending: 'queued' } : m,
                ),
            );

            return;
        }

        // Уже в дорозі (подвійний дотик «Повторити» чи одночасно повернулась мережа).
        if (sendingRef.current.has(localId)) return;
        sendingRef.current.add(localId);
        inFlightRef.current += 1;

        const form = new FormData();
        form.append('client_key', localId);
        const outgoing = payload.message;
        if (payload.replyTo)
            form.append('reply_to_id', String(payload.replyTo));
        switch (outgoing.kind) {
            case 'text':
                if (outgoing.body) form.append('body', outgoing.body);
                if (outgoing.publishAt)
                    form.append('publish_at', outgoing.publishAt);
                if (outgoing.vanish) form.append('disappear', '1');
                if (outgoing.quiet) form.append('quiet', '1');
                if (outgoing.once) form.append('view_once', '1');
                if (outgoing.card?.kind === 'gif') {
                    form.append('gif[url]', outgoing.card.href);
                    form.append('gif[title]', outgoing.card.title);
                } else if (outgoing.card) {
                    form.append('card[kind]', outgoing.card.kind);
                    form.append('card[id]', String(outgoing.card.id));
                }
                outgoing.images.forEach((file) =>
                    form.append('images[]', file),
                );
                outgoing.files.forEach((file) => form.append('files[]', file));
                break;
            case 'sticker':
                form.append('sticker_id', String(outgoing.sticker.id));
                break;
            case 'voice': {
                const ext = outgoing.blob.type.includes('mp4')
                    ? 'm4a'
                    : outgoing.blob.type.includes('ogg')
                      ? 'ogg'
                      : 'webm';
                form.append('voice', outgoing.blob, `voice.${ext}`);
                form.append('voice_duration', String(outgoing.duration));
                form.append(
                    'voice_waveform',
                    JSON.stringify(outgoing.waveform),
                );
                break;
            }
            case 'video_note': {
                const ext = outgoing.blob.type.includes('mp4') ? 'mp4' : 'webm';
                form.append('video_note', outgoing.blob, `note.${ext}`);
                form.append('video_duration', String(outgoing.duration));
                break;
            }
            case 'contact':
                form.append('contact_id', String(outgoing.contact.id));
                break;
        }

        setMessages((current) =>
            current.map((m) =>
                m.local_id === localId ? { ...m, pending: 'sending' } : m,
            ),
        );

        // Великі фото й файли — частинами: обрив не починає надсилання спочатку.
        void formWithUploads(form)
            .then((ready) =>
                api<{ message: ChatMessage }>(
                    'POST',
                    `/messages/${active.id}`,
                    ready,
                ),
            )
            .then(({ message }) => {
                pendingRef.current.delete(localId);
                removeFromOutbox(active.id, localId);
                if (past.hold(message, localId)) return;
                setMessages((current) => {
                    const withoutLocal = current.filter(
                        (m) => m.local_id !== localId,
                    );

                    return withoutLocal.some((m) => m.id === message.id)
                        ? withoutLocal
                        : [...withoutLocal, message];
                });
                // Відповідь приймає запит: бесіда переходить до звичайних.
                if (active.request) router.reload();
            })
            .catch((error: unknown) => {
                // Обрив чи збій сервера — пробуємо ще самі: client_key не дасть створити дубль.
                const tries = retryRef.current.get(localId) ?? 0;
                const later =
                    !(error instanceof ApiError) ||
                    error.status === 0 ||
                    error.status >= 500 ||
                    error.status === 429;
                if (later && tries < RETRY_DELAYS.length) {
                    retryRef.current.set(localId, tries + 1);
                    window.setTimeout(
                        () => deliverLatest(localId),
                        RETRY_DELAYS[tries],
                    );

                    return;
                }
                retryRef.current.delete(localId);
                // Сервер відмовив остаточно — не надсилати знову після перезавантаження.
                if (!later) removeFromOutbox(active.id, localId);
                setMessages((current) =>
                    current.map((m) =>
                        m.local_id === localId
                            ? { ...m, pending: 'failed' }
                            : m,
                    ),
                );
                toast.error(
                    error instanceof ApiError
                        ? (Object.values(error.errors)[0]?.[0] ?? error.message)
                        : tr('Не вдалося надіслати повідомлення.'),
                );
            })
            .finally(() => {
                sendingRef.current.delete(localId);
                settleOwn();
            });
    };
    const deliverLatest = useEffectEvent((localId: string) => deliver(localId));

    const send = (outgoing: OutgoingMessage) => {
        past.leave();
        const localId = `local-${Date.now()}-${Math.random().toString(36).slice(2)}`; // і client_key для сервера
        const reply = replyTo;
        pendingRef.current.set(localId, {
            message: outgoing,
            replyTo: reply?.id ?? null,
        });
        addToOutbox(active.id, {
            localId,
            message: outgoing,
            replyTo: reply?.id ?? null,
            createdAt: new Date().toISOString(),
        });

        let attachmentIndex = 0;
        const localAttachment = (
            file: File | Blob,
            type: ChatAttachment['type'],
            extra: Partial<ChatAttachment> = {},
        ): ChatAttachment => {
            attachmentIndex += 1;

            return {
                id: -attachmentIndex,
                type,
                url: URL.createObjectURL(file),
                width: null,
                height: null,
                name: file instanceof File ? file.name : null,
                mime: file.type,
                size: file.size,
                ...extra,
            };
        };

        const optimistic: ChatMessage = {
            id: Number.MAX_SAFE_INTEGER - pendingRef.current.size,
            local_id: localId,
            pending: 'sending',
            conversation_id: active.id,
            type: outgoing.kind,
            body: outgoing.kind === 'text' ? outgoing.body || null : null,
            user: me,
            sticker: outgoing.kind === 'sticker' ? outgoing.sticker : null,
            contact: outgoing.kind === 'contact' ? outgoing.contact : null,
            reply_to: reply
                ? {
                      id: reply.id,
                      body: reply.body,
                      preview: reply.preview ?? null,
                      author: reply.user?.first_name ?? null,
                      has_attachments: reply.attachments.length > 0,
                      deleted: false,
                  }
                : null,
            attachments:
                outgoing.kind === 'text'
                    ? [
                          ...outgoing.images.map((file) =>
                              localAttachment(file, 'image'),
                          ),
                          ...outgoing.files.map((file) =>
                              localAttachment(file, 'file'),
                          ),
                      ]
                    : outgoing.kind === 'voice'
                      ? [
                            localAttachment(outgoing.blob, 'voice', {
                                duration: outgoing.duration,
                                waveform: outgoing.waveform,
                            }),
                        ]
                      : outgoing.kind === 'video_note'
                        ? [
                              localAttachment(outgoing.blob, 'video_note', {
                                  duration: outgoing.duration,
                              }),
                          ]
                        : [],
            edited_at: null,
            created_at: new Date().toISOString(),
        };

        stickRef.current = true;
        setNewBelow(0);
        setReplyTo(null);
        dropFar();
        setMessages((current) => [...current, optimistic]);
        deliver(localId);
    };

    const saveEdit = (message: ChatMessage, body: string) => {
        setEditing(null);
        setMessages((current) =>
            current.map((m) =>
                m.id === message.id
                    ? { ...m, body, edited_at: new Date().toISOString() }
                    : m,
            ),
        );

        void api<{ message: ChatMessage }>(
            'PATCH',
            `/messages/${active.id}/messages/${message.id}`,
            { body },
        )
            .then(({ message: saved }) =>
                setMessages((current) =>
                    current.map((m) => (m.id === saved.id ? saved : m)),
                ),
            )
            .catch((error: unknown) => {
                setMessages((current) =>
                    current.map((m) => (m.id === message.id ? message : m)),
                );
                toast.error(
                    error instanceof ApiError
                        ? error.message
                        : tr('Не вдалося зберегти зміни.'),
                );
            });
    };

    const isEditable = (message: ChatMessage) =>
        message.type === 'text' &&
        message.user?.id === me.id &&
        !message.pending &&
        !!message.body &&
        Date.now() - new Date(message.created_at).getTime() < EDIT_WINDOW_MS;

    const [reportUrl, setReportUrl] = useState<string | null>(null);
    const mediaPanelOn = usePlugin('chat_media_panel');
    const docPreviewOn = usePlugin('chat_doc_preview');
    const restrictionsOn = usePlugin('chat_restrictions');
    const backgroundsOn = usePlugin('chat_backgrounds');
    const welcomeBotOn = usePlugin('chat_welcome_bot');
    const autoposterOn = usePlugin('chat_autoposter');
    const aiBotOn = usePlugin('ai_chat_bot');
    const aiSummaryOn = usePlugin('ai_summary') && isGroup;
    const botsOn = welcomeBotOn || autoposterOn || aiBotOn;
    const [botsOpen, setBotsOpen] = useState(false);
    const [summaryOpen, setSummaryOpen] = useState(false);
    const [sharedOpen, setSharedOpen] = useState(false);
    // Гілки, закріплені й нотатка до бесіди.
    const threadsOn = usePlugin('chat_threads') && isGroup;
    const pinsOn = usePlugin('chat_pins');
    const notesOn = usePlugin('chat_notes');
    const streaksOn = usePlugin('chat_streaks');
    const smartOn = usePlugin('smart_replies');
    const [searchOpen, setSearchOpen] = useState(false);
    const lastPeer =
        [...messages].reverse().find((m) => !m.pending && m.user) ?? null;
    const replyTarget =
        lastPeer && lastPeer.user?.id !== me.id && lastPeer.type === 'text'
            ? lastPeer
            : null;
    const [bingoOpen, setBingoOpen] = useState(false);
    const playGame = async (
        kind: ChatGame['kind'],
        extra: { set?: string; phrases?: string[] } = {},
    ) => {
        // Для бінго спершу обирають фрази.
        if (kind === 'bingo' && !extra.set && !extra.phrases)
            return setBingoOpen(true);
        const message = await startChatGame(active.id, kind, extra);
        if (message) {
            appendIncoming(message);
            setBingoOpen(false);
        }
    };
    const [pins, setPins] = useState<ChatPin[]>(active.pins ?? []);
    useEffect(() => setPins(active.pins ?? []), [active.id, active.pins]);
    const [thread, setThread] = useState<ChatMessage | null>(null);
    useEffect(() => setThread(null), [active.id]);
    const [note, setNote] = useState<string | null>(active.note ?? null);
    useEffect(() => setNote(active.note ?? null), [active.id, active.note]);
    const [noteOpen, setNoteOpen] = useState(false);
    const [backgroundOpen, setBackgroundOpen] = useState(false);
    const [restricting, setRestricting] = useState<ChatMessage['user']>(null);
    const ipBansOn = usePlugin('ip_bans');
    const [banningGuest, setBanningGuest] = useState<ChatMessage | null>(null);
    const [previewing, setPreviewing] = useState<PreviewFile | null>(null);
    const canModerate =
        isGroup && (active.my_role === 'owner' || active.my_role === 'admin');
    // Тайм-аут: поле вводу замінює пояснення, до коли не можна писати.
    const timeoutText = active.timeout_until
        ? tr('Адміністратори заборонили вам писати тут до {time}.', {
              time: (() => {
                  const d = new Date(active.timeout_until);
                  const two = (n: number) => String(n).padStart(2, '0');

                  return `${two(d.getDate())}.${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
              })(),
          })
        : null;
    // Черга з минулого візиту (сторінку закрили без мережі): показуємо й надсилаємо, коли можна.
    const restoreOutbox = useEffectEvent(() => {
        const queued = readOutbox(active.id);
        if (queued.length === 0) return;
        queued.forEach((item) =>
            pendingRef.current.set(item.localId, {
                message: item.message,
                replyTo: item.replyTo,
            }),
        );
        setMessages((current) => [
            ...current,
            ...queued
                .filter(
                    (item) => !current.some((m) => m.local_id === item.localId),
                )
                .map((item) => outboxMessage(item, active.id, me)),
        ]);
        window.setTimeout(
            () => queued.forEach((item) => deliver(item.localId)),
            300,
        );
    });
    useEffect(() => restoreOutbox(), [active.id]);
    const online = useOnline();
    const selection = useMessageSelection(messages);
    const [forwarding, setForwarding] = useState<ChatMessage[] | null>(null);
    const [folderOpen, setFolderOpen] = useState(false);
    const [folderName, setFolderName] = useState(active.folder ?? '');
    // Мережа повернулась — повторюємо повідомлення, які не пішли офлайн.
    useEffect(() => {
        const retry = () =>
            messages
                .filter(
                    (m) =>
                        (m.pending === 'failed' || m.pending === 'queued') &&
                        m.local_id,
                )
                .forEach((m) => deliver(m.local_id as string));
        window.addEventListener('online', retry);

        return () => window.removeEventListener('online', retry);
    });

    const forwardOn = usePlugin('forward_message');
    const canRemove = (message: ChatMessage) =>
        !message.pending &&
        (message.user?.id === me.id || (isGroup && canManage));
    const removePicked = (picked: ChatMessage[]) => {
        const ids = picked.map((m) => m.id);
        void api<{ deleted: number[] }>(
            'POST',
            `/messages/${active.id}/delete`,
            { ids },
        )
            .then(({ deleted }) => {
                selection.clear();
                setMessages((current) =>
                    current.filter((m) => !deleted.includes(m.id)),
                );
                toast.success(
                    tr('Видалено повідомлень: {count}', {
                        count: deleted.length,
                    }),
                );
            })
            .catch((error: Error) => toast.error(error.message));
    };

    const actions: BubbleActions = {
        onBotResult: (result) => {
            if (result.ephemeral) appendIncoming(result.ephemeral);
        },
        onReplace: (message) =>
            setMessages((current) =>
                current.map((m) => (m.id === message.id ? message : m)),
            ),
        canClosePoll: (message) =>
            message.user?.id === me.id || (isGroup && !!active.can_pin),
        onThread: threadsOn ? (message) => setThread(message) : undefined,
        onPin:
            pinsOn && (active.can_pin ?? !isGroup)
                ? (message) =>
                      void api<{ pins: ChatPin[] }>(
                          'POST',
                          `/messages/${active.id}/messages/${message.id}/pin`,
                      )
                          .then((data) => setPins(data.pins))
                          .catch((e) => toast.error((e as Error).message))
                : undefined,
        isPinned: (message) => pins.some((p) => p.id === message.id),
        onReply: (message) => {
            setEditing(null);
            setReplyTo(message);
        },
        onEdit: (message) => {
            setReplyTo(null);
            setEditing(message);
        },
        onDelete: (message) => {
            const snapshot = messages;
            setMessages((current) =>
                current.filter((m) => m.id !== message.id),
            );

            void api('DELETE', `/messages/${active.id}/messages/${message.id}`)
                .then(() => toast.success(tr('Повідомлення видалено.')))
                .catch(() => {
                    setMessages(snapshot);
                    toast.error(tr('Не вдалося видалити повідомлення.'));
                });
        },
        onReport: (message) =>
            setReportUrl(
                `/messages/${active.id}/messages/${message.id}/report`,
            ),
        onRetry: (message) => message.local_id && deliver(message.local_id),
        onCopy: (message) => {
            void navigator.clipboard
                ?.writeText(message.body ?? '')
                .then(() => toast.success(tr('Скопійовано.')));
        },
        onCopyLink: messageLinksOn
            ? (message) => {
                  void navigator.clipboard
                      ?.writeText(
                          `${window.location.origin}/messages/${active.id}?m=${message.id}`,
                      )
                      .then(() => toast.success(tr('Посилання скопійовано.')));
              }
            : undefined,
        onForward: (message) => setForwarding([message]),
        canForward,
        onSelect: selection.toggle,
        onReact: (message, emoji) => {
            void api<{ message: ChatMessage }>(
                'POST',
                `/messages/${active.id}/messages/${message.id}/react`,
                { emoji },
            )
                .then(({ message: updated }) =>
                    setMessages((current) =>
                        current.map((item) =>
                            item.id === updated.id
                                ? { ...updated, starred: item.starred }
                                : item,
                        ),
                    ),
                )
                .catch(() => toast.error(tr('Не вдалося поставити реакцію.')));
        },
        onStar: (message) => {
            void api<{ starred: boolean }>(
                'POST',
                `/messages/${active.id}/messages/${message.id}/favorite`,
            )
                .then(({ starred }) =>
                    setMessages((current) =>
                        current.map((item) =>
                            item.id === message.id
                                ? { ...item, starred }
                                : item,
                        ),
                    ),
                )
                .catch(() => toast.error(tr('Не вдалося зберегти.')));
        },
        onJump: (id) => {
            const node = document.getElementById(`message-${id}`);
            if (!node) {
                // Далеко в історії — показуємо його разом із розмовою навколо.
                setAround(id);

                return;
            }
            // Гортаємо саму стрічку, а не сторінку: інакше на телефоні шапка чату ховається під верхню панель.
            const list = scrollRef.current;
            const box = node.getBoundingClientRect();
            if (list)
                list.scrollTo({
                    top:
                        list.scrollTop +
                        box.top -
                        list.getBoundingClientRect().top -
                        Math.max(48, (list.clientHeight - box.height) / 2),
                    behavior: 'smooth',
                });
            setHighlight(id);
            window.setTimeout(() => setHighlight(null), 2000);
        },
        onRemind: remindersOn ? setReminding : undefined,
        onOpenImage: (items: ChatAttachment[], index) =>
            setLightbox({
                items: items.map((item) => ({ ...item, type: 'image' })),
                index,
            }),
        onMediaLoad: () => {
            if (stickRef.current) scrollToBottom();
        },
        onPreview: docPreviewOn
            ? (attachment) => setPreviewing(attachment)
            : undefined,
        onRestrict:
            restrictionsOn && canModerate
                ? (message) => setRestricting(message.user)
                : undefined,
        onBanGuest:
            ipBansOn && (canModerate || me.is_admin)
                ? (message) => setBanningGuest(message)
                : undefined,
    };

    // «?m=…» зі сповіщення чи обраного: одразу до потрібного повідомлення.
    const target = Number(
        new URLSearchParams(usePage().url.split('?')[1] ?? '').get('m'),
    );
    const jumpRef = useRef(actions.onJump);
    jumpRef.current = actions.onJump;
    useEffect(() => {
        if (!target) return;
        const timer = window.setTimeout(() => jumpRef.current(target), 250);

        return () => window.clearTimeout(timer);
    }, [target, active.id]);

    const onTyping = () => {
        // Запит ще не прийнято — незнайомець не має бачити, що ви друкуєте.
        if (active.request) return;
        const now = Date.now();
        if (now - lastWhisper.current < 2500) return;
        lastWhisper.current = now;
        whisper('typing', { user_id: me.id, name: me.first_name });
    };

    const onEditLast = () => {
        const last = [...messages].reverse().find(isEditable);
        if (last) actions.onEdit(last);
    };

    const subtitle = typingLabel ? (
        <span className="flex items-center gap-1.5 text-sky-400">
            {isGroup
                ? tr('{typingLabel} друкує', { typingLabel })
                : tr('друкує')}{' '}
            <TypingDots />
        </span>
    ) : channel?.topic ? (
        channel.topic
    ) : isGroup ? (
        `${active.members_count} ${plural(active.members_count, ['учасник', 'учасники', 'учасників'])}`
    ) : active.peer?.is_online ? (
        <span className="text-emerald-300">{tr('в мережі')}</span>
    ) : (
        lastSeen(active.peer?.last_seen_at ?? null, active.peer?.gender)
    );

    return (
        <ChatRolesProvider value={active.mention_roles ?? NO_ROLES}>
            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                <header className="flex items-center gap-1 px-2 py-2 sm:gap-2 sm:px-4">
                    {channel ? (
                        <button
                            type="button"
                            onClick={channel.onBack}
                            className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-white/70 hover:bg-[var(--gc-l3)] md:hidden"
                            aria-label={tr('Канали')}
                        >
                            <ChevronLeft className="size-5" />
                        </button>
                    ) : (
                        <Link
                            href={backHref}
                            className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-white/70 hover:bg-[var(--gc-l3)] md:hidden"
                            aria-label={tr('Назад')}
                        >
                            <ChevronLeft className="size-5" />
                        </Link>
                    )}
                    <button
                        type="button"
                        onClick={() =>
                            channel
                                ? channel.onSettings?.()
                                : isGroup
                                  ? onOpenInfo()
                                  : active.peer &&
                                    router.visit(`/${active.peer.username}`)
                        }
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                        {channel ? (
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-sky-400">
                                <channel.icon className="size-[18px]" />
                            </span>
                        ) : (
                            <ConversationAvatar
                                conversation={active}
                                size="sm"
                            />
                        )}
                        <span className="min-w-0">
                            <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold text-white">
                                <span className="truncate">{active.title}</span>
                                {active.is_muted && (
                                    <BellOff
                                        className="size-3.5 shrink-0 text-white/45"
                                        aria-label={tr('Сповіщення вимкнено')}
                                    />
                                )}
                                {streaksOn && !isGroup && !channel && (
                                    <StreakFlame
                                        conversationId={active.id}
                                        lastId={lastPeer?.id ?? 0}
                                    />
                                )}
                                {active.peer?.is_verified && (
                                    <VerifiedBadge
                                        kind={active.peer?.verified_kind}
                                        className="size-3.5 shrink-0"
                                    />
                                )}
                                {active.peer?.plus && (
                                    <PlusBadge className="size-3.5" />
                                )}
                            </span>
                            <span className="block truncate text-xs text-white/45">
                                {subtitle}
                            </span>
                        </span>
                    </button>
                    {(canCall || inThisCall) && !channel && (
                        <button
                            type="button"
                            onClick={() =>
                                inThisCall
                                    ? void leaveVoice()
                                    : void startCall({
                                          id: active.id,
                                          title: active.title,
                                      })
                            }
                            className={cn(
                                'flex h-11 w-10 shrink-0 items-center justify-center rounded-xl transition',
                                inThisCall
                                    ? 'bg-red-500 text-white hover:bg-red-500/85'
                                    : 'text-white/60 hover:bg-[var(--gc-l3)] hover:text-white',
                            )}
                            aria-label={
                                inThisCall
                                    ? tr('Покласти слухавку')
                                    : call
                                      ? tr('Приєднатися до дзвінка')
                                      : tr('Зателефонувати')
                            }
                            title={
                                inThisCall
                                    ? tr('Покласти слухавку')
                                    : call
                                      ? tr('Приєднатися до дзвінка')
                                      : tr('Зателефонувати')
                            }
                        >
                            {inThisCall ? (
                                <PhoneOff className="size-[18px]" />
                            ) : (
                                <Phone className="size-[18px]" />
                            )}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setSearchOpen(true)}
                        className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-white/60 transition hover:bg-[var(--gc-l3)] hover:text-white"
                        aria-label={tr('Пошук у чаті')}
                        title={tr('Пошук у чаті')}
                    >
                        <Search className="size-[18px]" />
                    </button>
                    <ChatMenu
                        active={active}
                        inChannel={Boolean(channel)}
                        hasNote={Boolean(note)}
                        onFolder={() => setFolderOpen(true)}
                        onShared={() => setSharedOpen(true)}
                        onBackground={() => setBackgroundOpen(true)}
                        onNote={() => setNoteOpen(true)}
                        onGame={(kind) => void playGame(kind)}
                        onSummary={
                            aiSummaryOn ? () => setSummaryOpen(true) : undefined
                        }
                        onBots={
                            canModerate && botsOn
                                ? () => setBotsOpen(true)
                                : undefined
                        }
                    />
                    {channel?.onRolePick && (
                        <button
                            type="button"
                            onClick={channel.onRolePick}
                            className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-white/60 transition hover:bg-[var(--gc-l3)] hover:text-white"
                            aria-label={tr('Ролі за реакцією')}
                            title={tr('Ролі за реакцією')}
                        >
                            <Tags className="size-[18px]" />
                        </button>
                    )}
                    {channel?.onSettings && (
                        <button
                            type="button"
                            onClick={channel.onSettings}
                            className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-white/60 transition hover:bg-[var(--gc-l3)] hover:text-white"
                            aria-label={tr('Налаштування каналу')}
                            title={tr('Налаштування каналу')}
                        >
                            <Settings className="size-[18px]" />
                        </button>
                    )}
                    {isGroup && !channel && (
                        <button
                            type="button"
                            onClick={onOpenInfo}
                            className="hidden h-11 w-10 items-center justify-center rounded-xl text-white/60 transition hover:bg-[var(--gc-l3)] hover:text-white sm:flex"
                            aria-label={tr('Інформація про чат')}
                            title={tr('Інформація про чат')}
                        >
                            <Info className="size-[18px]" />
                        </button>
                    )}
                </header>

                {call && !inThisCall && call.joined.length > 0 && (
                    <div className="flex items-center gap-3 bg-emerald-400/[0.07] px-3 py-2 sm:px-4">
                        <Phone className="size-4 shrink-0 text-emerald-300" />
                        <span className="min-w-0 flex-1 truncate text-sm text-white/80">
                            {isGroup
                                ? tr('Іде груповий дзвінок')
                                : tr('Іде дзвінок')}{' '}
                            · {call.joined.map((p) => p.name).join(', ')}
                        </span>
                        {canCall && (
                            <button
                                type="button"
                                onClick={() =>
                                    void startCall({
                                        id: active.id,
                                        title: active.title,
                                    })
                                }
                                className="inline-flex h-8 shrink-0 items-center rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-white transition hover:bg-emerald-500/85"
                            >
                                {tr('Приєднатися')}
                            </button>
                        )}
                    </div>
                )}

                {pinsOn && <PinnedBar pins={pins} onJump={actions.onJump} />}
                {active.rally_family && (
                    <RallyBar
                        key={active.rally_family.id}
                        familyId={active.rally_family.id}
                        slug={active.rally_family.slug}
                        className="mx-3 mt-2 sm:mx-4"
                    />
                )}
                {active.lookalike && active.peer && (
                    <LookalikeNotice
                        lookalike={active.lookalike}
                        person={active.peer}
                        className="mx-3 mt-2 sm:mx-4"
                    />
                )}
                {notesOn && note && (
                    <button
                        type="button"
                        onClick={() => setNoteOpen(true)}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-white/55 sm:px-4"
                    >
                        <StickyNote className="size-3.5 shrink-0 text-amber-300" />
                        <span className="truncate">{note}</span>
                    </button>
                )}

                <div className="relative min-h-0 flex-1">
                    {thread && (
                        <ThreadPanel
                            conversationId={active.id}
                            root={thread}
                            onClose={() => setThread(null)}
                        />
                    )}
                    {backgroundsOn && (
                        <ChatBackdrop background={active.background} />
                    )}
                    {active.catch_up && (
                        <CatchUpCard
                            data={active.catch_up}
                            cardRef={cardRef}
                            atFirst={!!mark && !mark.far}
                            conversationId={active.id}
                            onJump={actions.onJump}
                        />
                    )}
                    <div
                        ref={scrollRef}
                        onScroll={onScroll}
                        onClickCapture={active.request ? holdLinks : undefined}
                        onAuxClickCapture={
                            active.request ? holdLinks : undefined
                        }
                        className="absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain py-3"
                    >
                        {loadingOlder && (
                            <div className="py-2">
                                <BubblesSkeleton />
                            </div>
                        )}

                        {!hasMore && messages.length > 0 && (
                            <div className="flex flex-col items-center px-6 pt-6 pb-4 text-center">
                                <ConversationAvatar
                                    conversation={active}
                                    size="lg"
                                    className="mb-3"
                                />
                                <p className="font-display text-base font-semibold text-white">
                                    {active.title}
                                </p>
                                <p className="text-xs text-white/40">
                                    {tr('Початок історії повідомлень')}
                                </p>
                            </div>
                        )}

                        {messages.length === 0 && (
                            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                                <div className="relative mb-5">
                                    <div className="absolute inset-0 rounded-full bg-gc-indigo/40 blur-2xl" />
                                    <ConversationAvatar
                                        conversation={active}
                                        size="lg"
                                        className="relative"
                                    />
                                </div>
                                <p className="font-display text-lg font-semibold text-white">
                                    {active.title}
                                </p>
                                <p className="mt-1 max-w-xs text-sm text-white/45">
                                    {tr(
                                        'Тут ще порожньо. Надішліть перше повідомлення — привітайтесь!',
                                    )}
                                </p>
                                {active.can_write && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            send({
                                                kind: 'text',
                                                body: '👋',
                                                images: [],
                                                files: [],
                                            })
                                        }
                                        className="gc-solid mt-5 inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium text-white transition hover:border-white/20"
                                    >
                                        <Sparkles className="size-4 text-gc-gold" />
                                        {tr('Надіслати 👋')}
                                    </button>
                                )}
                            </div>
                        )}

                        {messages.map((message, index) => {
                            const prev = messages[index - 1];
                            const next = messages[index + 1];
                            // Далекі рядки браузер не малює, доки до них не догортали.
                            const rowClass =
                                index < messages.length - LIVE_ROWS
                                    ? 'gc-chat-far'
                                    : undefined;
                            const newDay =
                                !prev ||
                                new Date(prev.created_at).toDateString() !==
                                    new Date(message.created_at).toDateString();

                            const unreadHere =
                                !!mark &&
                                !mark.far &&
                                message.id >= mark.first_id &&
                                !(prev && prev.id >= mark.first_id);

                            if (message.type === 'system') {
                                return (
                                    <div
                                        key={message.local_id ?? message.id}
                                        data-row={message.id}
                                        className={rowClass}
                                    >
                                        {unreadHere && (
                                            <UnreadLine count={mark.count} />
                                        )}
                                        {newDay && (
                                            <DaySeparator
                                                iso={message.created_at}
                                                onPick={past.pick}
                                            />
                                        )}
                                        <SystemMessage message={message} />
                                    </div>
                                );
                            }

                            const sameAsPrev =
                                !newDay &&
                                !unreadHere &&
                                prev?.type !== 'system' &&
                                prev?.user?.id === message.user?.id &&
                                prev?.guest?.name === message.guest?.name &&
                                prev?.bot?.name === message.bot?.name &&
                                new Date(message.created_at).getTime() -
                                    new Date(prev.created_at).getTime() <
                                    GROUP_GAP_MS;
                            const nextNewDay =
                                !next ||
                                new Date(next.created_at).toDateString() !==
                                    new Date(message.created_at).toDateString();
                            const sameAsNext =
                                !nextNewDay &&
                                next?.type !== 'system' &&
                                next?.user?.id === message.user?.id &&
                                next?.guest?.name === message.guest?.name &&
                                next?.bot?.name === message.bot?.name &&
                                new Date(next.created_at).getTime() -
                                    new Date(message.created_at).getTime() <
                                    GROUP_GAP_MS;
                            const own = message.user?.id === me.id;

                            return (
                                <div
                                    key={message.local_id ?? message.id}
                                    data-row={message.id}
                                    role="presentation"
                                    style={
                                        selection.has(message)
                                            ? {
                                                  background:
                                                      'rgb(47 93 240 / 0.1)',
                                              }
                                            : undefined
                                    }
                                    onClickCapture={
                                        selection.active
                                            ? (event) => {
                                                  event.preventDefault();
                                                  event.stopPropagation();
                                                  selection.toggle(
                                                      message,
                                                      event.shiftKey,
                                                  );
                                              }
                                            : undefined
                                    }
                                    className={cn(
                                        rowClass,
                                        selection.active &&
                                            'relative cursor-pointer pl-8 select-none [&_.gc-msg-tools]:hidden',
                                    )}
                                >
                                    {selection.active &&
                                        selection.pickable(message) && (
                                            <SelectionMark
                                                checked={selection.has(message)}
                                                label={tr('Обрати: {text}', {
                                                    text:
                                                        message.body?.slice(
                                                            0,
                                                            60,
                                                        ) || tr('повідомлення'),
                                                })}
                                            />
                                        )}
                                    {unreadHere && (
                                        <UnreadLine count={mark.count} />
                                    )}
                                    {newDay && (
                                        <DaySeparator
                                            iso={message.created_at}
                                            onPick={past.pick}
                                        />
                                    )}
                                    <MessageBubble
                                        message={message}
                                        own={own}
                                        read={
                                            !message.pending &&
                                            message.id <= readUpTo
                                        }
                                        showAuthor={
                                            isGroup && !own && !sameAsPrev
                                        }
                                        showAvatar={isGroup && !sameAsNext}
                                        groupStart={!sameAsPrev}
                                        groupEnd={!sameAsNext}
                                        canEdit={isEditable(message)}
                                        canDelete={
                                            !message.pending &&
                                            (own || (isGroup && canManage))
                                        }
                                        highlighted={highlight === message.id}
                                        veilPhotos={
                                            Array.isArray(active.photos_from) &&
                                            !active.photos_from.includes(
                                                message.user?.id ?? 0,
                                            )
                                        }
                                        actions={actions}
                                    />
                                </div>
                            );
                        })}
                    </div>

                    {mark?.far && !active.catch_up && !farSeen && (
                        <button
                            type="button"
                            onClick={() => {
                                setFarSeen(true);
                                actions.onJump(mark.first_id);
                            }}
                            className="gc-float-menu absolute top-3 left-1/2 z-10 flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-control bg-[var(--gc-l2)] px-4 text-xs font-semibold text-white"
                        >
                            <ArrowUp className="size-3.5" />
                            {tr('До першого непрочитаного')}
                        </button>
                    )}

                    {past.field}
                    {past.past && (
                        <button
                            type="button"
                            onClick={() => {
                                past.leave();
                                setNewBelow(0);
                            }}
                            className="gc-float-menu absolute bottom-4 left-1/2 z-10 flex h-11 -translate-x-1/2 items-center gap-1.5 rounded-control bg-[var(--gc-l2)] px-4 text-sm font-semibold whitespace-nowrap text-white"
                        >
                            <ArrowDown className="size-4" />
                            {tr('До останніх')}
                            {newBelow > 0 && ` · ${newBelow}`}
                        </button>
                    )}

                    {!past.past && newBelow > 0 && (
                        <button
                            type="button"
                            onClick={() => {
                                stickRef.current = true;
                                setNewBelow(0);
                                scrollToBottom(true);
                            }}
                            className="absolute bottom-4 left-1/2 flex -translate-x-1/2 animate-rise items-center gap-1.5 rounded-control bg-sky-500 px-4 py-2 text-xs font-semibold whitespace-nowrap text-white"
                        >
                            <ArrowDown className="size-3.5" />
                            {newBelow}{' '}
                            {plural(newBelow, [
                                'нове повідомлення',
                                'нові повідомлення',
                                'нових повідомлень',
                            ])}
                        </button>
                    )}
                </div>

                {folderOpen && (
                    <form
                        className="flex items-center gap-2 px-4 py-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            router.put(
                                `/messages/${active.id}/folder`,
                                { folder: folderName },
                                {
                                    preserveScroll: true,
                                    preserveState: true,
                                    only: ['active', 'conversations'],
                                    onSuccess: () => setFolderOpen(false),
                                },
                            );
                        }}
                    >
                        <input
                            value={folderName}
                            onChange={(event) =>
                                setFolderName(event.target.value)
                            }
                            maxLength={24}
                            placeholder={tr('Назва папки')}
                            className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 text-sm text-white"
                        />
                        <button
                            type="submit"
                            className="h-10 rounded-xl bg-white px-3 text-sm font-semibold text-gc-ink"
                        >
                            {tr('Зберегти')}
                        </button>
                    </form>
                )}
                {forwarding && (
                    <ForwardPanel
                        conversationId={active.id}
                        messages={forwarding}
                        conversations={conversations}
                        onClose={() => setForwarding(null)}
                        onDone={selection.clear}
                    />
                )}

                {!online && (
                    <div
                        role="status"
                        className="mx-3 mb-2 flex items-center gap-2 rounded-xl bg-amber-500/12 px-3 py-2 text-xs text-amber-200"
                    >
                        <CloudOff className="size-4 shrink-0" />
                        {tr(
                            'Немає з’єднання. Пишіть далі — повідомлення надішлються, щойно мережа повернеться.',
                        )}
                    </div>
                )}
                {active.bot && (
                    <DirectBotBar conversationId={active.id} bot={active.bot} />
                )}
                {active.request && (
                    <MessageRequestBar
                        conversationId={active.id}
                        name={active.title}
                    />
                )}
                {smartOn && active.can_write && !active.request && (
                    <SmartReplies
                        conversationId={active.id}
                        last={replyTarget}
                        onPick={(text) =>
                            send({
                                kind: 'text',
                                body: text,
                                images: [],
                                files: [],
                            })
                        }
                    />
                )}
                <ChatSearchDialog
                    onJump={actions.onJump}
                    conversationId={active.id}
                    open={searchOpen}
                    onOpenChange={setSearchOpen}
                />
                {bingoOpen && (
                    <BingoStart
                        onStart={(extra) => void playGame('bingo', extra)}
                        onClose={() => setBingoOpen(false)}
                    />
                )}
                {selection.active && (
                    <SelectionBar
                        picked={selection.picked}
                        canDelete={canRemove}
                        forwardOn={forwardOn}
                        onForward={setForwarding}
                        onDelete={removePicked}
                        onClose={selection.clear}
                    />
                )}
                <div className={selection.active ? 'hidden' : 'contents'}>
                    <Composer
                        pollConversationId={isGroup ? active.id : null}
                        onPollCreated={appendIncoming}
                        callConversationId={
                            canCall && !channel && callPlansOn
                                ? active.id
                                : null
                        }
                        canWrite={active.can_write && timeoutText === null}
                        lockedText={timeoutText ?? active.locked_text ?? null}
                        draft={draft}
                        draftKey={`chat:${active.id}`}
                        replyTo={replyTo}
                        editing={editing}
                        onCancel={() => {
                            setReplyTo(null);
                            setEditing(null);
                        }}
                        onSend={send}
                        onEdit={saveEdit}
                        onTyping={onTyping}
                        onEditLast={onEditLast}
                        people={active.members}
                        roles={active.mention_roles}
                        botCommands={botCommands}
                        onBotCommand={(command, values) =>
                            void api<BotResult>(
                                'POST',
                                `/messages/${active.id}/commands/${command.id}`,
                                { options: values },
                            )
                                .then((result) => {
                                    if (result.ephemeral)
                                        appendIncoming(result.ephemeral);
                                    else if (result.pending)
                                        toast(
                                            tr('{name} обробляє команду…', {
                                                name: command.bot.name,
                                            }),
                                        );
                                })
                                .catch((e) => toast.error((e as Error).message))
                        }
                    />
                </div>

                {lightbox && (
                    <Lightbox
                        items={lightbox.items}
                        index={lightbox.index}
                        onClose={() => setLightbox(null)}
                    />
                )}
                <ReportDialog
                    url={reportUrl}
                    onClose={() => setReportUrl(null)}
                />
                <MessageAroundDialog
                    conversationId={active.id}
                    messageId={around}
                    onClose={() => setAround(null)}
                />
                <RemindDialog
                    conversationId={active.id}
                    message={reminding}
                    onClose={() => setReminding(null)}
                />
                {mediaPanelOn && (
                    <ChatSharedDialog
                        conversationId={active.id}
                        open={sharedOpen}
                        onOpenChange={setSharedOpen}
                        onJump={actions.onJump}
                    />
                )}
                {backgroundsOn && (
                    <ChatBackgroundDialog
                        conversationId={active.id}
                        open={backgroundOpen}
                        onOpenChange={setBackgroundOpen}
                        current={active.my_background ?? null}
                        shared={active.shared_background ?? null}
                        canShare={canModerate}
                    />
                )}
                {aiSummaryOn && (
                    <AiSummaryDialog
                        conversationId={active.id}
                        open={summaryOpen}
                        onOpenChange={setSummaryOpen}
                    />
                )}
                {canModerate && botsOn && (
                    <ChatBotsDialog
                        conversationId={active.id}
                        open={botsOpen}
                        onOpenChange={setBotsOpen}
                    />
                )}
                <GuestBanDialog
                    conversationId={active.id}
                    message={banningGuest}
                    canBanEverywhere={me.is_admin}
                    onClose={() => setBanningGuest(null)}
                    onBanned={(banned) =>
                        setMessages((current) =>
                            current.filter((m) => m.id !== banned.id),
                        )
                    }
                />
                <RestrictDialog
                    conversationId={active.id}
                    user={restricting}
                    onClose={() => setRestricting(null)}
                />
                <DocPreviewDialog
                    file={previewing}
                    onClose={() => setPreviewing(null)}
                />
                {noteOpen && (
                    <NoteDialog
                        conversationId={active.id}
                        note={note}
                        onClose={() => setNoteOpen(false)}
                        onSaved={setNote}
                    />
                )}
            </section>
        </ChatRolesProvider>
    );
}

function UnreadLine({ count }: { count: number }) {
    return (
        <div
            data-unread-mark
            className="flex items-center gap-3 px-4 py-2 text-xs font-semibold text-[#2f5df0] dark:text-[#7ea2ff]"
        >
            <span className="h-px flex-1 bg-current opacity-40" />
            {tr('Нові повідомлення')} · {count}
            <span className="h-px flex-1 bg-current opacity-40" />
        </div>
    );
}

function DaySeparator({
    iso,
    onPick,
}: {
    iso: string;
    onPick: (iso: string) => void;
}) {
    return (
        <div className="pointer-events-none sticky top-1 z-10 flex justify-center py-2">
            <button
                type="button"
                onClick={() => onPick(iso)}
                title={tr('Перейти до дати')}
                aria-label={tr('{day}. Перейти до дати', {
                    day: dayLabel(iso),
                })}
                className="gc-float-menu pointer-events-auto relative rounded-chip bg-[var(--gc-l2)] px-3 py-1 text-xs font-medium text-white/60 transition-colors after:absolute after:-inset-x-2 after:-inset-y-2.5 hover:text-white"
            >
                {dayLabel(iso)}
            </button>
        </div>
    );
}
