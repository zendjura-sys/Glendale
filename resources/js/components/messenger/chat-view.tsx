import type { ChatViewProps } from './chat-view-types';
import { useOnline } from '@/hooks/use-online';
import {
    addToOutbox,
    outboxMessage,
    readOutbox,
    removeFromOutbox,
} from '@/lib/chat-outbox';
import { router, usePage } from '@inertiajs/react';
import { CloudOff, ArrowDown, ArrowUp } from 'lucide-react';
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
import { MessageRequestBar } from './message-request';
import { CatchUpCard } from './catch-up';
import { DirectBotBar } from './direct-bot-bar';
import { useRealtime, useResync } from '@/hooks/use-realtime';
import { api, ApiError } from '@/lib/api';
import type { BotResult } from './bot-message';
import { lastSeen, plural } from '@/lib/format';
import { inbox } from '@/lib/inbox';
import { useVoice } from '@/lib/voice';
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
    OutgoingMessage,
} from '@/types';
import { Composer } from './composer';
import { useChatPast } from './use-chat-past';
import {
    ForwardPanel,
    SelectionBar,
    canForward,
    useMessageSelection,
} from './message-selection';
import { ChatBackdrop } from './chat-background';
import { ChatSearchDialog, SmartReplies, startChatGame } from './chat-fun';
import { BingoStart } from './chat-bingo';
import type { PreviewFile } from './doc-preview';
import { ThreadPanel } from './chat-extras';
import type { BubbleActions } from './message-bubble';
import { tr } from '@/lib/i18n';
import { formWithUploads } from '@/lib/upload';
import { usePlugin } from '@/lib/plugins';
import { ChatMessages } from '@/components/messenger/chat-messages';
import { ChatHeader } from '@/components/messenger/chat-header';
import { ChatDialogs } from '@/components/messenger/chat-dialogs';
import { ChatNotices } from '@/components/messenger/chat-notices';

const EDIT_WINDOW_MS = 24 * 3600 * 1000;
const TYPING_TTL_MS = 4000;

const NO_ROLES: NonNullable<ConversationDetails['mention_roles']> = [];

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
}: ChatViewProps) {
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
                .catch((e: Error) => toast.error(e.message))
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
                <ChatHeader
                    channel={channel}
                    backHref={backHref}
                    isGroup={isGroup}
                    onOpenInfo={onOpenInfo}
                    active={active}
                    streaksOn={streaksOn}
                    lastPeer={lastPeer}
                    subtitle={subtitle}
                    canCall={canCall}
                    inThisCall={inThisCall}
                    call={call}
                    setSearchOpen={setSearchOpen}
                    note={note}
                    setFolderOpen={setFolderOpen}
                    setSharedOpen={setSharedOpen}
                    setBackgroundOpen={setBackgroundOpen}
                    setNoteOpen={setNoteOpen}
                    playGame={playGame}
                    aiSummaryOn={aiSummaryOn}
                    setSummaryOpen={setSummaryOpen}
                    canModerate={canModerate}
                    botsOn={botsOn}
                    setBotsOpen={setBotsOpen}
                />

                <ChatNotices
                    call={call}
                    inThisCall={inThisCall}
                    isGroup={isGroup}
                    canCall={canCall}
                    active={active}
                    pinsOn={pinsOn}
                    pins={pins}
                    actions={actions}
                    notesOn={notesOn}
                    note={note}
                    setNoteOpen={setNoteOpen}
                />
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
                    <ChatMessages
                        scrollRef={scrollRef}
                        onScroll={onScroll}
                        active={active}
                        loadingOlder={loadingOlder}
                        hasMore={hasMore}
                        messages={messages}
                        send={send}
                        mark={mark}
                        past={past}
                        me={me}
                        selection={selection}
                        readUpTo={readUpTo}
                        isGroup={isGroup}
                        isEditable={isEditable}
                        canManage={canManage}
                        highlight={highlight}
                        actions={actions}
                    />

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

                <ChatDialogs
                    lightbox={lightbox}
                    setLightbox={setLightbox}
                    reportUrl={reportUrl}
                    setReportUrl={setReportUrl}
                    active={active}
                    around={around}
                    setAround={setAround}
                    reminding={reminding}
                    setReminding={setReminding}
                    mediaPanelOn={mediaPanelOn}
                    sharedOpen={sharedOpen}
                    setSharedOpen={setSharedOpen}
                    actions={actions}
                    backgroundsOn={backgroundsOn}
                    backgroundOpen={backgroundOpen}
                    setBackgroundOpen={setBackgroundOpen}
                    canModerate={canModerate}
                    aiSummaryOn={aiSummaryOn}
                    summaryOpen={summaryOpen}
                    setSummaryOpen={setSummaryOpen}
                    botsOn={botsOn}
                    botsOpen={botsOpen}
                    setBotsOpen={setBotsOpen}
                    banningGuest={banningGuest}
                    me={me}
                    setBanningGuest={setBanningGuest}
                    setMessages={setMessages}
                    restricting={restricting}
                    setRestricting={setRestricting}
                    previewing={previewing}
                    setPreviewing={setPreviewing}
                    noteOpen={noteOpen}
                    note={note}
                    setNoteOpen={setNoteOpen}
                    setNote={setNote}
                />
            </section>
        </ChatRolesProvider>
    );
}
