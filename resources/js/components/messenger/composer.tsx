import { zoned } from '@/lib/event-time';
import { usePage } from '@inertiajs/react';
import {
    MentionMenu,
    mentionInsert,
    mentionOptions,
    mentionQuery,
    useChatRooms,
} from './chat-mentions';
import type { MentionOption } from './chat-mentions';
import type { MentionRole } from '@/types/messenger';
import { SlashForm, SlashMenu, slashMatches } from './slash-commands';
import type { SlashValues } from './slash-commands';
import type { BotCommandItem } from '@/types/messenger';
import { GifPicker } from '@/components/gc/gif-picker';
import {
    BarChart3,
    BellOff,
    Eye,
    CalendarCheck,
    CalendarClock,
    Camera,
    Clock,
    FileUp,
    ImagePlus,
    Clapperboard,
    Gamepad2,
    LayoutGrid,
    Music2,
    Lock,
    Mic,
    Paperclip,
    Pencil,
    Reply,
    SendHorizonal,
    Smile,
    Timer,
    Trash2,
    UserRound,
    X,
    PenLine,
} from 'lucide-react';
import {
    lazy,
    Suspense,
    useCallback,
    useEffect,
    useEffectEvent,
    useMemo,
    useRef,
    useState,
} from 'react';
import { FlyingSendIcon } from '@/components/gc/animated-icons';
import { toast } from 'sonner';
import { RECORD_VOICE, useVoiceRecorder } from '@/hooks/use-voice-recorder';
import { api } from '@/lib/api';
import { formatBytes, formatDuration } from '@/lib/format';
import { usePlayer } from '@/lib/player';
import { fitTextarea } from '@/lib/textarea';
import { cn, dockedAboveNav } from '@/lib/utils';
import type { ChatMessage, OutgoingMessage, UserCard } from '@/types';
import { CallPlanDialog } from './chat-call-plan';
import { TimePollDialog } from './chat-time-poll';
import { CreatePollDialog } from './chat-poll';
import { ContactShareDialog } from './contact-share-dialog';
import { AiWriter } from './ai-writer';
import { EmojiPanel } from './emoji-panel';
import { VideoNoteRecorder } from './video-note';
import { useDraft, writeDraft } from '@/lib/drafts';
import { LOCALE, tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';

/** Вікно правки кадру вантажимо, лише коли його відкрили. */
const ScreenshotEditor = lazy(() =>
    import('@/components/gc/screenshot-editor').then((module) => ({
        default: module.ScreenshotEditor,
    })),
);

const MAX_ATTACHMENTS = 10;
const MAX_LENGTH = 4096;

function chatImmersive(): boolean {
    if (typeof document === 'undefined') return false;

    return document.documentElement.classList.contains('gc-chat-immersive');
}

type Props = {
    canWrite: boolean;
    /** Чому писати не можна (за замовчуванням — обмеження в особистих). */
    lockedText?: string | null;
    replyTo: ChatMessage | null;
    editing: ChatMessage | null;
    onCancel: () => void;
    onSend: (message: OutgoingMessage) => void;
    onEdit: (message: ChatMessage, body: string) => void;
    onTyping: () => void;
    onEditLast: () => void;
    draft?: string | null;
    /** Ключ чернетки незакінченого повідомлення (на цьому пристрої). */
    draftKey?: string | null;
    /** Групова бесіда, де можна створити опитування (null — пункт ховається). */
    pollConversationId?: number | null;
    onPollCreated?: (message: ChatMessage) => void;
    /** Бесіда, у якій можна запланувати дзвінок. */
    callConversationId?: number | null;
    /** Учасники бесіди — підказки після @. */
    people?: UserCard[];
    /** Ролі спільноти для @ (канал спільноти). */
    roles?: MentionRole[];
    /** Команди ботів бесіди (меню після «/»). */
    botCommands?: BotCommandItem[];
    onBotCommand?: (command: BotCommandItem, values: SlashValues) => void;
};

function useOutsideClose(
    open: boolean,
    ref: React.RefObject<HTMLElement | null>,
    close: () => void,
) {
    useEffect(() => {
        if (!open) return;
        const onClick = (event: MouseEvent) => {
            if (!ref.current?.contains(event.target as Node)) close();
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            const inside = ref.current?.contains(document.activeElement);
            close();
            // Фокус повертається на кнопку, що відкрила панель (перша в обгортці).
            if (inside) ref.current?.querySelector('button')?.focus();
        };
        window.addEventListener('mousedown', onClick);
        window.addEventListener('keydown', onKey);

        return () => {
            window.removeEventListener('mousedown', onClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [open, ref, close]);
}

export function Composer({
    canWrite,
    lockedText = null,
    replyTo,
    editing,
    onCancel,
    onSend,
    onEdit,
    onTyping,
    onEditLast,
    draft = null,
    draftKey = null,
    pollConversationId = null,
    onPollCreated,
    callConversationId = null,
    people = [],
    roles = [],
    botCommands = [],
    onBotCommand,
}: Props) {
    const { site, modules } = usePage().props;
    const vanishOn = usePlugin('disappearing_messages');
    const scheduleOn = usePlugin('scheduled_messages');
    const quietOn = usePlugin('quiet_messages');
    const sendOptions = vanishOn || scheduleOn || quietOn;
    const markupOn = usePlugin('screenshot_editor');
    const [marking, setMarking] = useState<number | null>(null);
    const videoNotesPlugin = usePlugin('video_notes');
    const [body, setBody] = useState(draft ?? '');
    // Лічильник відправок — літачок на кнопці «відлітає» з кожним повідомленням.
    const [sentCount, setSentCount] = useState(0);
    const draftsOn = usePlugin('local_drafts');
    useDraft(draftsOn && !editing ? draftKey : null, body, setBody);
    const aiWriterOn = usePlugin('ai_writer');
    const [publishAt, setPublishAt] = useState('');
    const [vanish, setVanish] = useState(false);
    // Одне фото можна надіслати «на один перегляд».
    const onceOn = usePlugin('view_once');
    const [once, setOnce] = useState(false);
    const [card, setCard] = useState<{
        kind: string;
        id: number;
        title: string;
        hint: string;
        href: string;
        image: string | null;
    } | null>(null);
    const [cardQuery, setCardQuery] = useState('');
    const [cardHits, setCardHits] = useState<NonNullable<typeof card>[]>([]);
    // Скріпка → «Кіно» / «Музика» / «Гра» / «Сервер»: пошук свого виду.
    const [pickingCard, setPickingCard] = useState<string | null>(null);
    const gifOn = usePlugin('gif_search');
    const [pickingGif, setPickingGif] = useState(false);
    const [images, setImages] = useState<File[]>([]);
    const [docs, setDocs] = useState<File[]>([]);
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [attachOpen, setAttachOpen] = useState(false);
    const [sendMenu, setSendMenu] = useState(false);
    const sendRef = useRef<HTMLDivElement>(null);
    const sendTimer = useRef<number | null>(null);
    const sendHeld = useRef(false);
    const [contactOpen, setContactOpen] = useState(false);
    const [pollOpen, setPollOpen] = useState(false);
    const [planOpen, setPlanOpen] = useState(false);
    const [timePollOpen, setTimePollOpen] = useState(false);
    const timePollsOn = usePlugin('time_polls');
    const textRef = useRef<HTMLTextAreaElement>(null);
    // @ і #: підказки учасників і кімнат біля курсора.
    const rooms = useChatRooms();
    const [mention, setMention] = useState<{
        kind: '@' | '#';
        query: string;
        start: number;
    } | null>(null);
    const [mentionActive, setMentionActive] = useState(0);
    const [slashActive, setSlashActive] = useState(0);
    const [slashCommand, setSlashCommand] = useState<BotCommandItem | null>(
        null,
    );
    const mentionList = mention
        ? mentionOptions(mention.kind, mention.query, people, rooms, roles)
        : [];
    const slashList = editing ? [] : slashMatches(body, botCommands);
    const pickSlash = (command: BotCommandItem) => {
        if (command.options.length === 0) {
            onBotCommand?.(command, {});
            setBody('');
            if (draftKey) writeDraft(draftKey, '');
        } else {
            setSlashCommand(command);
            setBody('');
        }
    };
    const pickMention = (option: MentionOption) => {
        const el = textRef.current;
        if (!el || !mention) return;
        const caret = el.selectionStart ?? body.length;
        const insert = mentionInsert(option);
        const next = body.slice(0, mention.start) + insert + body.slice(caret);
        setBody(next);
        setMention(null);
        requestAnimationFrame(() => {
            const at = mention.start + insert.length;
            el.focus();
            el.setSelectionRange(at, at);
        });
    };
    const imageRef = useRef<HTMLInputElement>(null);
    const docRef = useRef<HTMLInputElement>(null);
    const emojiRef = useRef<HTMLDivElement>(null);
    const attachRef = useRef<HTMLDivElement>(null);
    const maxAttachments = Math.min(
        MAX_ATTACHMENTS,
        site.max_attachments || MAX_ATTACHMENTS,
    );
    const maxFileBytes = (site.max_message_file_mb || 50) * 1024 * 1024;

    const voice = useVoiceRecorder((recording) =>
        onSend({ kind: 'voice', ...recording }),
    );
    const playing = usePlayer().current !== null;

    const previews = useMemo(
        () => images.map((file) => URL.createObjectURL(file)),
        [images],
    );
    useEffect(
        () => () => previews.forEach((url) => URL.revokeObjectURL(url)),
        [previews],
    );

    const resize = () => {
        const el = textRef.current;
        if (el) fitTextarea(el, 120);
    };

    useEffect(() => {
        if (!draft) return;
        const el = textRef.current;
        if (!el) return;
        fitTextarea(el, 120);
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
    }, [draft]);

    const editingId = editing?.id;
    // Почали редагувати інше повідомлення — підставляємо його текст (лише при зміні id).
    const startEditing = useEffectEvent(() => {
        setBody(editing?.body ?? '');
        setImages([]);
        setDocs([]);
        requestAnimationFrame(() => {
            resize();
            textRef.current?.focus();
        });
    });
    useEffect(() => {
        if (editingId !== undefined) startEditing();
    }, [editingId]);

    const replyId = replyTo?.id;
    useEffect(() => {
        if (replyId !== undefined) textRef.current?.focus();
    }, [replyId]);

    useOutsideClose(emojiOpen, emojiRef, () => setEmojiOpen(false));
    useOutsideClose(attachOpen, attachRef, () => setAttachOpen(false));
    useOutsideClose(sendMenu, sendRef, () => setSendMenu(false));
    const stopSendHold = () => {
        if (sendTimer.current) window.clearTimeout(sendTimer.current);
        sendTimer.current = null;
    };

    const addFiles = (
        list: FileList | File[] | null,
        mode: 'auto' | 'document' = 'auto',
    ) => {
        if (!list || editing) return;
        const incoming = Array.from(list);
        const tooBig = incoming.filter((file) => file.size > maxFileBytes);
        if (tooBig.length) {
            toast.error(
                tr('Файл «{name}» завеликий. Максимум — {v} МБ.', {
                    name: tooBig[0].name,
                    v: site.max_message_file_mb || 50,
                }),
            );
        }
        const accepted = incoming.filter((file) => file.size <= maxFileBytes);
        const asImage = (file: File) =>
            mode === 'auto' &&
            /^image\/(jpeg|png|webp|gif)$/.test(file.type) &&
            file.size <= 20 * 1024 * 1024;
        const free = maxAttachments - images.length - docs.length;
        if (accepted.length > free) {
            toast(
                tr(
                    'Не більше {maxAttachments} вкладень в одному повідомленні.',
                    { maxAttachments },
                ),
            );
        }
        const taken = accepted.slice(0, Math.max(0, free));
        const nextImages = taken.filter(asImage);
        const nextDocs = taken.filter((file) => !asImage(file));
        if (nextImages.length) setImages((c) => [...c, ...nextImages]);
        if (nextDocs.length) setDocs((c) => [...c, ...nextDocs]);
        textRef.current?.focus();
    };

    const trimmed = body.trim();
    const hasAttachments = images.length > 0 || docs.length > 0;
    const canSubmit = editing
        ? trimmed.length > 0 && trimmed !== editing.body
        : trimmed.length > 0 || hasAttachments || card !== null;
    const showMic = !editing && !canSubmit && voice.supported;
    const videoNotesOn =
        videoNotesPlugin &&
        typeof MediaRecorder !== 'undefined' &&
        !!navigator.mediaDevices;
    const [noteOpen, setNoteOpen] = useState(false);
    // Пункт меню «скріпки». Дія за назвою, а не функцією в списку: так React Compiler бачить,
    // що приховані поля вибору файлів відкриваються лише за натисканням.
    const attach = (
        kind:
            | 'image'
            | 'camera'
            | 'file'
            | 'poll'
            | 'call-plan'
            | 'time-poll'
            | 'contact'
            | 'movie'
            | 'track'
            | 'game'
            | 'server',
    ) => {
        if (kind === 'image' || (kind === 'camera' && !videoNotesOn)) {
            imageRef.current?.click();
        } else if (kind === 'camera') {
            setNoteOpen(true);
        } else if (kind === 'file') {
            docRef.current?.click();
        } else if (kind === 'poll') {
            setPollOpen(true);
        } else if (kind === 'time-poll') {
            setTimePollOpen(true);
        } else if (kind === 'call-plan') {
            setPlanOpen(true);
        } else if (kind === 'contact') {
            setContactOpen(true);
        } else {
            setPickingCard(kind);
        }
    };
    const closeNote = useCallback(() => setNoteOpen(false), []);

    const reset = () => {
        setBody('');
        if (draftKey) writeDraft(draftKey, '');
        setImages([]);
        setDocs([]);
        setPublishAt('');
        setVanish(false);
        setCard(null);
        setPickingCard(null);
        setCardQuery('');
        requestAnimationFrame(resize);
    };

    const submit = (quiet = false) => {
        if (!canSubmit) {
            if (editing && trimmed === editing.body) {
                onCancel();
                reset();
            }

            return;
        }

        if (editing) {
            onEdit(editing, trimmed);
        } else {
            onSend({
                kind: 'text',
                body: trimmed,
                images,
                files: docs,
                publishAt: zoned(publishAt) || null,
                vanish,
                quiet,
                once: once && images.length === 1 && docs.length === 0,
                card,
            });
            setOnce(false);
            setSentCount((n) => n + 1);
        }

        reset();
    };

    const insertEmoji = (emoji: string) => {
        const el = textRef.current;
        const start = el?.selectionStart ?? body.length;
        const end = el?.selectionEnd ?? body.length;
        const next = body.slice(0, start) + emoji + body.slice(end);
        setBody(next);
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(start + emoji.length, start + emoji.length);
            resize();
        });
    };

    const startRecording = () => {
        voice.start().catch((error: unknown) => {
            const denied =
                error instanceof DOMException &&
                (error.name === 'NotAllowedError' ||
                    error.name === 'SecurityError');
            toast.error(
                denied
                    ? tr(
                          'Дозвольте доступ до мікрофона в налаштуваннях браузера.',
                      )
                    : tr('Не вдалося увімкнути мікрофон.'),
            );
        });
    };

    const recordNow = useEffectEvent(startRecording);
    useEffect(() => {
        const listener = () => recordNow();
        window.addEventListener(RECORD_VOICE, listener);

        return () => window.removeEventListener(RECORD_VOICE, listener);
    }, []);

    const sendRecording = () => {
        void voice.stop().then((recording) => {
            if (recording) onSend({ kind: 'voice', ...recording });
        });
    };

    const immersive = chatImmersive();
    const bottomPad = immersive
        ? 'pb-[max(env(safe-area-inset-bottom,0px),8px)]'
        : dockedAboveNav(playing);

    if (!canWrite) {
        return (
            <div className={cn('px-4 pt-4', bottomPad)}>
                <p className="flex items-center justify-center gap-2 text-center text-sm text-white/45">
                    <Lock className="size-4" />
                    {lockedText ??
                        tr(
                            'Користувач обмежив коло осіб, які можуть надсилати йому повідомлення.',
                        )}
                </p>
            </div>
        );
    }

    const context = editing ?? replyTo;
    const hasDraft =
        body.trim().length > 0 || hasAttachments || Boolean(editing);
    const roundBtn =
        'flex size-10 shrink-0 items-center justify-center rounded-xl text-white/70 transition hover:bg-[var(--gc-l3)] hover:text-white active:scale-95 disabled:opacity-40';

    return (
        <div
            className={cn(
                'relative bg-[var(--gc-l1)] px-3 pt-2 sm:px-4',
                bottomPad,
            )}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
                event.preventDefault();
                addFiles(event.dataTransfer.files);
            }}
        >
            {!editing && slashCommand && (
                <SlashForm
                    command={slashCommand}
                    people={people.map((p) => ({ id: p.id, name: p.name }))}
                    onCancel={() => setSlashCommand(null)}
                    onSubmit={(values) => {
                        onBotCommand?.(slashCommand, values);
                        setSlashCommand(null);
                    }}
                />
            )}
            {!editing && pickingGif && (
                <div className="mb-2">
                    <GifPicker
                        onPick={(gif) => {
                            setCard({
                                kind: 'gif',
                                id: 0,
                                title: gif.title,
                                hint: 'GIF',
                                href: gif.url,
                                image: gif.url,
                            });
                            setPickingGif(false);
                        }}
                        onClose={() => setPickingGif(false)}
                    />
                </div>
            )}
            {!editing && card?.kind === 'gif' && (
                <div className="relative mb-2 w-fit max-w-full">
                    <img
                        src={card.href}
                        alt={card.title}
                        className="max-h-40 rounded-xl"
                    />
                    <button
                        type="button"
                        onClick={() => setCard(null)}
                        aria-label={tr('Прибрати')}
                        className="absolute top-1 right-1 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white"
                    >
                        ×
                    </button>
                </div>
            )}
            {!editing && card && card.kind !== 'gif' && (
                <div className="gc-solid-2 mb-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2">
                    <span className="min-w-0">
                        <span className="block text-[11px] text-white/40">
                            {tr(card.hint)}
                        </span>
                        <span className="block truncate text-sm text-white">
                            {card.title}
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={() => setCard(null)}
                        className="text-xs text-white/50"
                    >
                        {tr('Прибрати')}
                    </button>
                </div>
            )}
            {!editing && pickingCard && !card && (
                <div className="gc-solid-2 mb-2 rounded-xl p-2">
                    <input
                        value={cardQuery}
                        onChange={(event) => {
                            const value = event.target.value;
                            setCardQuery(value);
                            if (value.trim().length < 2) {
                                setCardHits([]);
                                return;
                            }
                            void api<{ cards: NonNullable<typeof card>[] }>(
                                'GET',
                                `/messages/cards?kind=${pickingCard}&q=${encodeURIComponent(value.trim())}`,
                            ).then((response) => setCardHits(response.cards));
                        }}
                        autoFocus
                        placeholder={
                            pickingCard === 'movie'
                                ? tr('Назва фільму чи серіалу')
                                : pickingCard === 'track'
                                  ? tr('Назва пісні чи виконавець')
                                  : pickingCard === 'server'
                                    ? tr('Назва сервера')
                                    : tr('Назва гри')
                        }
                        className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                    />
                    <div className="mt-1 max-h-60 overflow-y-auto">
                        {cardHits.map((hit) => (
                            <button
                                key={`${hit.kind}-${hit.id}`}
                                type="button"
                                onClick={() => {
                                    setCard(hit);
                                    setPickingCard(null);
                                }}
                                className="flex min-h-12 w-full items-center gap-2.5 rounded-lg px-2 py-1 text-left text-sm text-white hover:bg-[var(--gc-l3)]"
                            >
                                {hit.image ? (
                                    <img
                                        src={hit.image}
                                        alt=""
                                        loading="lazy"
                                        className={cn(
                                            'shrink-0 rounded-md object-cover',
                                            hit.kind === 'track'
                                                ? 'size-10'
                                                : 'h-14 w-10',
                                        )}
                                    />
                                ) : (
                                    <span className="size-10 shrink-0 rounded-md bg-white/[0.06]" />
                                )}
                                <span className="min-w-0">
                                    <span className="block truncate font-medium">
                                        {hit.title}
                                    </span>
                                    <span className="block truncate text-xs text-white/45">
                                        {tr(hit.hint)}
                                    </span>
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
            {!editing &&
                onceOn &&
                images.length === 1 &&
                docs.length === 0 &&
                !publishAt && (
                    <div className="mb-2 px-1">
                        <button
                            type="button"
                            onClick={() => setOnce(!once)}
                            aria-pressed={once}
                            className={cn(
                                'inline-flex min-h-8 items-center gap-1.5 rounded-chip px-3 text-xs transition',
                                once
                                    ? 'gc-on'
                                    : 'bg-white/[0.07] text-white/70 hover:text-white',
                            )}
                        >
                            <Eye className="size-3.5" />
                            {tr('На один перегляд')}
                        </button>
                    </div>
                )}
            {!editing && (vanish || publishAt) && (
                <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-xs">
                    {vanish && (
                        <button
                            type="button"
                            onClick={() => setVanish(false)}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-chip bg-gc-indigo/15 px-3 text-sky-400"
                        >
                            <Timer className="size-3.5" />
                            {tr('Зникне за добу')}
                            <X className="size-3.5 opacity-70" />
                        </button>
                    )}
                    {publishAt && (
                        <button
                            type="button"
                            onClick={() => setPublishAt('')}
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-chip bg-gc-indigo/15 px-3 text-sky-400"
                        >
                            <Clock className="size-3.5" />
                            {tr('Надішлеться {date}', {
                                date: new Date(publishAt).toLocaleString(
                                    LOCALE,
                                    {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    },
                                ),
                            })}
                            <X className="size-3.5 opacity-70" />
                        </button>
                    )}
                </div>
            )}
            {context && (
                <div className="gc-solid-2 mb-2 flex animate-in items-center gap-3 rounded-xl px-3 py-2 fade-in slide-in-from-bottom-1">
                    {editing ? (
                        <Pencil className="size-4 shrink-0 text-sky-400" />
                    ) : (
                        <Reply className="size-4 shrink-0 text-sky-400" />
                    )}
                    <span className="min-w-0 flex-1 border-l-2 pl-2.5 text-[13px]">
                        <span className="block font-semibold text-sky-400">
                            {editing
                                ? tr('Редагування')
                                : (context.user?.first_name ??
                                  tr('Повідомлення'))}
                        </span>
                        <span className="block truncate text-white/55">
                            {context.body ||
                                context.preview ||
                                (context.attachments.length
                                    ? tr('Фотографія')
                                    : '')}
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={() => {
                            if (editing) reset();
                            onCancel();
                        }}
                        className="rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"
                        aria-label={tr('Скасувати')}
                    >
                        <X className="size-4" />
                    </button>
                </div>
            )}

            {(previews.length > 0 || docs.length > 0) && (
                <div className="mb-2 flex gap-2 overflow-x-auto pb-1">
                    {previews.map((url, index) => (
                        <div
                            key={url}
                            className="relative size-[72px] shrink-0 animate-in overflow-hidden rounded-xl zoom-in-90"
                        >
                            <img
                                loading="lazy"
                                decoding="async"
                                src={url}
                                alt=""
                                className="size-full object-cover"
                            />
                            <button
                                type="button"
                                onClick={() =>
                                    setImages((current) =>
                                        current.filter((_, i) => i !== index),
                                    )
                                }
                                className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
                                aria-label={tr('Прибрати')}
                            >
                                <X className="size-3.5" />
                            </button>
                            {markupOn &&
                                images[index]?.type !== 'image/gif' && (
                                    <button
                                        type="button"
                                        onClick={() => setMarking(index)}
                                        className="absolute top-1 left-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
                                        aria-label={tr(
                                            'Розмити ніки, стрілки, текст',
                                        )}
                                    >
                                        <PenLine className="size-3.5" />
                                    </button>
                                )}
                        </div>
                    ))}
                    {marking !== null && images[marking] && (
                        <Suspense fallback={null}>
                            <ScreenshotEditor
                                file={images[marking]}
                                onClose={() => setMarking(null)}
                                onDone={(edited) => {
                                    setImages((current) =>
                                        current.map((f, i) =>
                                            i === marking ? edited : f,
                                        ),
                                    );
                                    setMarking(null);
                                }}
                            />
                        </Suspense>
                    )}
                    {docs.map((file, index) => (
                        <div
                            key={`${file.name}-${index}`}
                            className="gc-solid-2 relative flex h-[72px] w-[188px] shrink-0 animate-in items-center gap-2.5 rounded-xl pr-7 pl-2.5 zoom-in-90"
                        >
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
                                <FileUp className="size-5" />
                            </span>
                            <span className="min-w-0">
                                <span className="block truncate text-[13px] font-medium text-white">
                                    {file.name}
                                </span>
                                <span className="block text-xs text-white/45">
                                    {formatBytes(file.size)}
                                </span>
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    setDocs((current) =>
                                        current.filter((_, i) => i !== index),
                                    )
                                }
                                className="absolute top-0.5 right-0.5 rounded-full bg-black/60 p-[5px] text-white hover:bg-black/75"
                                aria-label={tr('Прибрати')}
                            >
                                <X className="size-3.5" />
                            </button>
                        </div>
                    ))}
                </div>
            )}

            <input
                ref={imageRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                hidden
                onChange={(event) => {
                    addFiles(event.target.files);
                    event.target.value = '';
                }}
            />
            <input
                ref={docRef}
                type="file"
                multiple
                hidden
                onChange={(event) => {
                    addFiles(event.target.files, 'document');
                    event.target.value = '';
                }}
            />

            {voice.recording ? (
                <div className="gc-chat-bar flex animate-in items-center gap-1 fade-in">
                    <button
                        type="button"
                        onClick={voice.cancel}
                        className={cn(roundBtn, 'hover:text-red-400')}
                        aria-label={tr('Скасувати запис')}
                        title={tr('Скасувати')}
                    >
                        <Trash2 className="size-5" />
                    </button>
                    <div className="flex h-10 min-w-0 flex-1 items-center gap-3 px-2">
                        <span className="relative flex size-2.5 shrink-0">
                            <span className="absolute inset-0 animate-ping rounded-full bg-red-500/70" />
                            <span className="relative size-2.5 rounded-full bg-red-500" />
                        </span>
                        <span className="w-10 shrink-0 text-sm font-medium text-white tabular-nums">
                            {formatDuration(voice.elapsed)}
                        </span>
                        <span className="flex h-7 min-w-0 flex-1 items-center justify-end gap-[3px] overflow-hidden">
                            {voice.live.map((level, index) => (
                                <span
                                    key={index}
                                    className="w-[3px] shrink-0 rounded-full bg-(--gc-accent) transition-[height] duration-100"
                                    style={{ height: `${level}%` }}
                                />
                            ))}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={sendRecording}
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--gc-text)] text-[var(--gc-l1)] transition active:scale-90"
                        aria-label={tr('Надіслати голосове')}
                    >
                        <SendHorizonal className="size-5" />
                    </button>
                </div>
            ) : (
                <div className="gc-chat-bar flex items-end gap-1">
                    {/* 1. Вкладення */}
                    {!editing && (
                        <div ref={attachRef} className="relative">
                            <button
                                type="button"
                                onClick={() => setAttachOpen((v) => !v)}
                                className={cn(
                                    roundBtn,
                                    attachOpen &&
                                        'bg-[var(--gc-l3)] text-white',
                                )}
                                aria-expanded={attachOpen}
                                aria-label={tr('Прикріпити')}
                                title={tr('Прикріпити')}
                            >
                                <Paperclip
                                    className={cn(
                                        'size-5 transition',
                                        attachOpen && 'rotate-45',
                                    )}
                                />
                            </button>
                            {attachOpen && (
                                <div className="gc-float-panel absolute bottom-12 left-0 z-30 w-60 animate-rise rounded-2xl p-1.5">
                                    {[
                                        {
                                            label: tr('Фото'),
                                            hint: 'JPG, PNG, WebP, GIF',
                                            icon: ImagePlus,
                                            run: 'image' as const,
                                        },
                                        {
                                            label: tr('Камера'),
                                            hint: tr('Відеокружок'),
                                            icon: Camera,
                                            run: 'camera' as const,
                                            hide: !showMic || !videoNotesOn,
                                        },
                                        {
                                            label: tr('Файл'),
                                            hint: tr('до {v} МБ', {
                                                v:
                                                    site.max_message_file_mb ||
                                                    50,
                                            }),
                                            icon: FileUp,
                                            run: 'file' as const,
                                        },
                                        ...(pollConversationId
                                            ? [
                                                  {
                                                      label: tr('Опитування'),
                                                      hint: tr(
                                                          'Голосування в групі',
                                                      ),
                                                      icon: BarChart3,
                                                      run: 'poll' as const,
                                                  },
                                              ]
                                            : []),
                                        ...(pollConversationId && timePollsOn
                                            ? [
                                                  {
                                                      label: tr(
                                                          'Коли всім зручно',
                                                      ),
                                                      hint: tr(
                                                          'Обрати час разом',
                                                      ),
                                                      icon: CalendarCheck,
                                                      run: 'time-poll' as const,
                                                  },
                                              ]
                                            : []),
                                        ...(callConversationId
                                            ? [
                                                  {
                                                      label: tr(
                                                          'Запланувати дзвінок',
                                                      ),
                                                      hint: tr(
                                                          'Тема, час і нагадування',
                                                      ),
                                                      icon: CalendarClock,
                                                      run: 'call-plan' as const,
                                                  },
                                              ]
                                            : []),
                                        {
                                            label: tr('Контакт'),
                                            hint: tr('Пошук на GameCon'),
                                            icon: UserRound,
                                            line: 'home',
                                            run: 'contact' as const,
                                        },
                                        {
                                            label: tr('Кіно'),
                                            hint: tr(
                                                'Фільм чи серіал з постером',
                                            ),
                                            icon: Clapperboard,
                                            line: 'media',
                                            run: 'movie' as const,
                                            hide: !modules.includes('cinema'),
                                        },
                                        {
                                            label: tr('Музика'),
                                            hint: tr('Пісня з обкладинкою'),
                                            icon: Music2,
                                            line: 'media',
                                            run: 'track' as const,
                                            hide: !modules.includes('music'),
                                        },
                                        {
                                            label: tr('Гра'),
                                            hint: tr('Назва, жанри й постер'),
                                            icon: Gamepad2,
                                            line: 'play',
                                            run: 'game' as const,
                                            hide: !modules.includes('games'),
                                        },
                                        {
                                            label: tr('Сервер'),
                                            hint: tr('Картка сервера'),
                                            icon: LayoutGrid,
                                            line: 'play',
                                            run: 'server' as const,
                                            hide: !modules.includes('servers'),
                                        },
                                    ]
                                        .filter((item) => !item.hide)
                                        .map((item) => (
                                            <button
                                                key={item.label}
                                                type="button"
                                                onClick={() => {
                                                    setAttachOpen(false);
                                                    attach(item.run);
                                                }}
                                                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-[var(--gc-l3)]"
                                            >
                                                <span
                                                    className="gc-tile-mark"
                                                    data-line={
                                                        'line' in item
                                                            ? item.line
                                                            : undefined
                                                    }
                                                >
                                                    <item.icon className="size-4" />
                                                </span>
                                                <span>
                                                    <span className="block text-sm font-medium text-white">
                                                        {item.label}
                                                    </span>
                                                    <span className="block text-xs text-white/60">
                                                        {item.hint}
                                                    </span>
                                                </span>
                                            </button>
                                        ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 2. Єдина капсула тексту — без подвійної блакитної рамки */}
                    <div className="relative flex min-h-10 min-w-0 flex-1 items-end gap-1.5 px-1.5 py-1.5">
                        <SlashMenu
                            commands={slashList}
                            active={Math.min(
                                slashActive,
                                Math.max(slashList.length - 1, 0),
                            )}
                            onPick={pickSlash}
                        />
                        <MentionMenu
                            options={mentionList}
                            active={Math.min(
                                mentionActive,
                                Math.max(mentionList.length - 1, 0),
                            )}
                            onPick={pickMention}
                        />
                        <textarea
                            ref={textRef}
                            value={body}
                            rows={1}
                            maxLength={MAX_LENGTH}
                            onChange={(event) => {
                                setBody(event.target.value);
                                resize();
                                if (event.target.value) onTyping();
                                setMention(
                                    mentionQuery(
                                        event.target.value,
                                        event.target.selectionStart ??
                                            event.target.value.length,
                                    ),
                                );
                                setMentionActive(0);
                                setSlashActive(0);
                            }}
                            onBlur={() => setMention(null)}
                            onPaste={(event) => {
                                const pasted = Array.from(
                                    event.clipboardData.files,
                                );
                                if (pasted.length) {
                                    event.preventDefault();
                                    addFiles(pasted);
                                }
                            }}
                            onKeyDown={(event) => {
                                if (slashList.length > 0) {
                                    if (
                                        event.key === 'ArrowDown' ||
                                        event.key === 'ArrowUp'
                                    ) {
                                        event.preventDefault();
                                        const step =
                                            event.key === 'ArrowDown' ? 1 : -1;
                                        setSlashActive(
                                            (i) =>
                                                (i + step + slashList.length) %
                                                slashList.length,
                                        );

                                        return;
                                    }
                                    if (
                                        (event.key === 'Enter' ||
                                            event.key === 'Tab') &&
                                        !event.nativeEvent.isComposing
                                    ) {
                                        event.preventDefault();
                                        pickSlash(
                                            slashList[
                                                Math.min(
                                                    slashActive,
                                                    slashList.length - 1,
                                                )
                                            ],
                                        );

                                        return;
                                    }
                                }
                                if (mentionList.length > 0) {
                                    if (event.key === 'ArrowDown') {
                                        event.preventDefault();
                                        setMentionActive(
                                            (i) => (i + 1) % mentionList.length,
                                        );

                                        return;
                                    }
                                    if (event.key === 'ArrowUp') {
                                        event.preventDefault();
                                        setMentionActive(
                                            (i) =>
                                                (i - 1 + mentionList.length) %
                                                mentionList.length,
                                        );

                                        return;
                                    }
                                    if (
                                        (event.key === 'Enter' ||
                                            event.key === 'Tab') &&
                                        !event.nativeEvent.isComposing
                                    ) {
                                        event.preventDefault();
                                        pickMention(
                                            mentionList[
                                                Math.min(
                                                    mentionActive,
                                                    mentionList.length - 1,
                                                )
                                            ],
                                        );

                                        return;
                                    }
                                    if (event.key === 'Escape') {
                                        event.preventDefault();
                                        setMention(null);

                                        return;
                                    }
                                }
                                if (
                                    event.key === 'Enter' &&
                                    !event.shiftKey &&
                                    !event.nativeEvent.isComposing
                                ) {
                                    event.preventDefault();
                                    submit();
                                } else if (event.key === 'Escape' && context) {
                                    if (editing) reset();
                                    onCancel();
                                } else if (
                                    event.key === 'ArrowUp' &&
                                    !body &&
                                    !editing
                                ) {
                                    onEditLast();
                                }
                            }}
                            placeholder={
                                hasAttachments
                                    ? tr('Додайте підпис…')
                                    : tr('Повідомлення...')
                            }
                            className="max-h-[120px] min-w-0 flex-1 resize-none overflow-y-auto !border-0 border-0 bg-transparent py-[3px] text-[15px] leading-[22px] text-white !shadow-none shadow-none !ring-0 ring-0 !outline-none outline-none placeholder:text-white/40 focus:!border-0 focus:border-0 focus:shadow-none focus:!ring-0 focus:ring-0 focus:!outline-none focus:outline-none"
                        />
                        <div className="flex h-[28px] shrink-0 items-center gap-0.5 self-end">
                            {aiWriterOn && !editing && (
                                <AiWriter text={body} onResult={setBody} />
                            )}
                            {gifOn && !editing && (
                                <button
                                    type="button"
                                    onClick={() => setPickingGif((v) => !v)}
                                    aria-label="GIF"
                                    title="GIF"
                                    className={cn(
                                        'flex h-7 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white/50 transition hover:text-white',
                                        pickingGif && 'text-emerald-400',
                                    )}
                                >
                                    GIF
                                </button>
                            )}
                            <div ref={emojiRef} className="relative">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setEmojiOpen((value) => !value)
                                    }
                                    className={cn(
                                        'flex size-7 items-center justify-center rounded-full text-white/55 transition hover:text-white',
                                        emojiOpen && 'text-gc-gold',
                                    )}
                                    aria-expanded={emojiOpen}
                                    aria-label={tr('Емодзі та стікери')}
                                    title={tr('Емодзі та стікери')}
                                >
                                    <Smile className="size-4.5" />
                                </button>
                                {emojiOpen && (
                                    <div className="absolute right-0 bottom-10 z-30">
                                        <EmojiPanel
                                            allowStickers={!editing}
                                            onEmoji={insertEmoji}
                                            onSticker={(sticker) => {
                                                setEmojiOpen(false);
                                                onSend({
                                                    kind: 'sticker',
                                                    sticker,
                                                });
                                            }}
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {noteOpen && (
                        <VideoNoteRecorder
                            onClose={closeNote}
                            onSend={(blob, duration) =>
                                onSend({ kind: 'video_note', blob, duration })
                            }
                        />
                    )}

                    {/* 3. Мікрофон ↔ Надіслати */}
                    {showMic && !hasDraft ? (
                        <button
                            type="button"
                            onClick={startRecording}
                            className={roundBtn}
                            aria-label={tr('Записати голосове')}
                            title={tr('Голосове повідомлення')}
                        >
                            <Mic className="size-5" />
                        </button>
                    ) : (
                        <div ref={sendRef} className="relative">
                            {sendMenu && (
                                <div className="glass-strong absolute right-0 bottom-12 z-30 w-64 animate-rise space-y-1 rounded-2xl p-1.5">
                                    {vanishOn && (
                                        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2.5 text-sm text-white hover:bg-[var(--gc-l3)]">
                                            <Timer className="size-4 text-sky-400" />
                                            <span className="flex-1">
                                                {tr('Зникне за добу')}
                                            </span>
                                            <input
                                                type="checkbox"
                                                checked={vanish}
                                                onChange={(event) =>
                                                    setVanish(
                                                        event.target.checked,
                                                    )
                                                }
                                                className="size-4 accent-sky-400"
                                            />
                                        </label>
                                    )}
                                    {scheduleOn && (
                                        <div className="space-y-2 rounded-xl px-2.5 py-2">
                                            <span className="flex items-center gap-3 text-sm text-white">
                                                <Clock className="size-4 text-sky-400" />
                                                {tr('Відкласти')}
                                            </span>
                                            <input
                                                type="datetime-local"
                                                value={publishAt}
                                                onChange={(event) =>
                                                    setPublishAt(
                                                        event.target.value,
                                                    )
                                                }
                                                aria-label={tr(
                                                    'Час надсилання',
                                                )}
                                                className="h-10 w-full rounded-lg border border-white/[0.12] bg-[var(--gc-l2)] px-2 text-sm text-white outline-none"
                                            />
                                        </div>
                                    )}
                                    {quietOn && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSendMenu(false);
                                                submit(true);
                                            }}
                                            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 text-left text-sm text-white hover:bg-[var(--gc-l3)]"
                                        >
                                            <BellOff className="size-4 text-sky-400" />
                                            {publishAt
                                                ? tr('Відкласти без звуку')
                                                : tr('Надіслати без звуку')}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSendMenu(false);
                                            submit();
                                        }}
                                        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--gc-text)] text-sm font-semibold text-[var(--gc-l1)]"
                                    >
                                        <SendHorizonal className="size-4" />
                                        {publishAt
                                            ? tr('Надіслати пізніше')
                                            : tr('Надіслати')}
                                    </button>
                                </div>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    if (sendHeld.current) {
                                        sendHeld.current = false;

                                        return;
                                    }
                                    submit();
                                }}
                                onPointerDown={() => {
                                    sendHeld.current = false;
                                    if (editing || !canSubmit || !sendOptions) {
                                        return;
                                    }
                                    sendTimer.current = window.setTimeout(
                                        () => {
                                            sendHeld.current = true;
                                            setSendMenu(true);
                                            navigator.vibrate?.(10);
                                        },
                                        420,
                                    );
                                }}
                                onPointerUp={stopSendHold}
                                onPointerLeave={stopSendHold}
                                onPointerCancel={stopSendHold}
                                onContextMenu={(event) => {
                                    event.preventDefault();
                                    if (!editing && canSubmit && sendOptions) {
                                        setSendMenu(true);
                                    }
                                }}
                                disabled={!canSubmit}
                                className={cn(
                                    'flex size-10 shrink-0 items-center justify-center rounded-xl transition-all duration-200 select-none [-webkit-touch-callout:none] active:scale-90',
                                    canSubmit
                                        ? 'bg-[var(--gc-text)] text-[var(--gc-l1)]'
                                        : 'bg-[var(--gc-l3)] text-white/35',
                                )}
                                aria-label={
                                    editing ? tr('Зберегти') : tr('Надіслати')
                                }
                                title={
                                    !editing && sendOptions
                                        ? tr(
                                              'Утримуйте, щоб надіслати без звуку, відкласти або зробити тимчасовим',
                                          )
                                        : undefined
                                }
                            >
                                <FlyingSendIcon sent={sentCount} />
                            </button>
                        </div>
                    )}
                </div>
            )}

            {pollConversationId && (
                <CreatePollDialog
                    open={pollOpen}
                    onOpenChange={setPollOpen}
                    conversationId={pollConversationId}
                    onCreated={(m) => onPollCreated?.(m)}
                />
            )}
            {pollConversationId && (
                <TimePollDialog
                    open={timePollOpen}
                    onOpenChange={setTimePollOpen}
                    conversationId={pollConversationId}
                    onCreated={(m) => onPollCreated?.(m)}
                />
            )}
            {callConversationId && (
                <CallPlanDialog
                    open={planOpen}
                    onOpenChange={setPlanOpen}
                    conversationId={callConversationId}
                    onSaved={(m) => onPollCreated?.(m)}
                />
            )}
            <ContactShareDialog
                open={contactOpen}
                onOpenChange={setContactOpen}
                onShare={(contact) => onSend({ kind: 'contact', contact })}
            />
        </div>
    );
}
