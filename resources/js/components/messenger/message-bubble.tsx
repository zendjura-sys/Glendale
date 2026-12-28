import type { ReactNode } from 'react';
import { thumb } from '@/lib/thumb';
import { tintStyle } from '@/lib/tint';
import { formatText } from '@/components/gc/inline-format';
import { StickerMedia } from '@/components/gc/stickers';
import { ChatText } from './chat-mentions';
import { LinkCard } from './link-card';
import {
    BotComponents,
    BotEmbeds,
    BotInteractionLine,
    BotThinking,
} from './bot-message';
import type { BotResult } from './bot-message';
import { Link, usePage } from '@inertiajs/react';
import { useState } from 'react';
import {
    ImageOff,
    CloudOff,
    MessagesSquare,
    Pin,
    SmilePlus,
    BellOff,
    Bot,
    Flag,
    Ban,
    Gavel,
    Forward,
    Languages,
    Link as LinkIcon,
    Star,
    AlarmClock,
    AlertCircle,
    Check,
    CircleCheck,
    CheckCheck,
    Clock3,
    Copy,
    Pencil,
    Reply,
    RotateCw,
    Trash2,
    ShieldAlert,
    Users,
    Mic,
} from 'lucide-react';
import { RankBadge } from '@/components/families/ui';
import { UserAvatar } from '@/components/gc/user-avatar';
import { clockTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { GameCard } from './chat-game';
import { CallPlanCard } from './chat-call-plan';
import { TimePollCard } from './chat-time-poll';
import { PollCard } from './chat-poll';
import type { ChatAttachment, ChatMessage } from '@/types';
import {
    ContactAttachment,
    FileAttachment,
    VoicePlayer,
} from './message-media';
import { useContentTranslation } from '@/components/gc/translate';
import { VideoNotePlayer } from './video-note';
import { ViewOnceAttachment } from './view-once';
import { PartyInvite, parsePartyInvite } from './party-invite';
import { tr } from '@/lib/i18n';
import { useProfanityMask } from '@/lib/profanity';
import { usePlugin } from '@/lib/plugins';
import { ReactionChip, ReactorsDialog } from '@/components/gc/reactors';
import { REACTIONS, useQuickReaction } from '@/lib/quick-reaction';

export type BubbleActions = {
    onReply: (message: ChatMessage) => void;
    onEdit: (message: ChatMessage) => void;
    onDelete: (message: ChatMessage) => void;
    /** Скарга модераторам (лише на чужі повідомлення). */
    onReport?: (message: ChatMessage) => void;
    onRetry: (message: ChatMessage) => void;
    onCopy: (message: ChatMessage) => void;
    onCopyLink?: (message: ChatMessage) => void;
    onForward: (message: ChatMessage) => void;
    canForward?: (message: ChatMessage) => boolean;
    /** Вибрати кілька повідомлень, починаючи з цього. */
    onSelect?: (message: ChatMessage) => void;
    /** Реакція (той самий емодзі ще раз — прибрати). */
    onReact?: (message: ChatMessage, emoji: string | null) => void;
    onStar: (message: ChatMessage) => void;
    /** Нагадати про повідомлення (лише собі). */
    onRemind?: (message: ChatMessage) => void;
    onJump: (id: number) => void;
    onOpenImage: (items: ChatAttachment[], index: number) => void;
    onMediaLoad: () => void;
    /** Переглянути документ на сайті. */
    onPreview?: (attachment: ChatAttachment) => void;
    /** Тайм-аут чи виключення автора (адміністраторам групи чи каналу). */
    onRestrict?: (message: ChatMessage) => void;
    /** Бан гостя гостьового чату (адміністраторам каналу). */
    onBanGuest?: (message: ChatMessage) => void;
    /** Закріпити / відкріпити (кілька закріплених у бесіді). */
    onPin?: (message: ChatMessage) => void;
    /** Повідомлення змінилось на сервері (голос в опитуванні) — замінити в списку. */
    onReplace?: (message: ChatMessage) => void;
    /** Чи може людина закривати опитування й керувати запланованим дзвінком (автор або адміністратор бесіди). */
    canClosePoll?: (message: ChatMessage) => boolean;
    isPinned?: (message: ChatMessage) => boolean;
    /** Відкрити гілку під повідомленням (групи). */
    onThread?: (message: ChatMessage) => void;
    /** Відповідь бота на кнопку чи список: приховане повідомлення лише для мене. */
    onBotResult?: (result: BotResult) => void;
};

type Props = {
    message: ChatMessage;
    own: boolean;
    read: boolean;
    showAuthor: boolean;
    showAvatar: boolean;
    groupStart: boolean;
    groupEnd: boolean;
    canEdit: boolean;
    canDelete: boolean;
    highlighted: boolean;
    /** Підлітку: фото від незнайомого дорослого — спершу закрите. */
    veilPhotos?: boolean;
    actions: BubbleActions;
};

function Images({
    items,
    onOpen,
    onLoad,
}: {
    items: ChatAttachment[];
    onOpen: (index: number) => void;
    onLoad: () => void;
}) {
    if (items.length === 1) {
        const [image] = items;
        const ratio =
            image.width && image.height ? image.width / image.height : 4 / 3;

        return (
            <button
                type="button"
                onClick={() => onOpen(0)}
                aria-label={tr('Відкрити фото')}
                className="block overflow-hidden rounded-2xl"
                style={{
                    width: `min(320px, 62vw, ${Math.round(360 * ratio)}px)`,
                    aspectRatio: String(ratio),
                }}
            >
                <img
                    loading="lazy"
                    decoding="async"
                    src={thumb(image.url, 640)}
                    style={tintStyle(image.tint)}
                    alt=""
                    onLoad={onLoad}
                    className="size-full object-cover transition duration-300 hover:scale-[1.03]"
                />
            </button>
        );
    }

    return (
        <div
            className={cn(
                'grid w-[min(320px,62vw)] gap-1 overflow-hidden rounded-2xl',
                items.length === 2 || items.length === 4
                    ? 'grid-cols-2'
                    : 'grid-cols-3',
            )}
        >
            {items.map((image, index) => (
                <button
                    key={image.id}
                    type="button"
                    onClick={() => onOpen(index)}
                    aria-label={tr('Відкрити фото {n}', { n: index + 1 })}
                    className="aspect-square overflow-hidden"
                >
                    <img
                        loading="lazy"
                        decoding="async"
                        src={thumb(image.url, 640)}
                        style={tintStyle(image.tint)}
                        alt=""
                        onLoad={onLoad}
                        className="size-full object-cover transition duration-300 hover:scale-105"
                    />
                </button>
            ))}
        </div>
    );
}

export function SystemMessage({
    message,
    onVoice,
}: {
    message: ChatMessage;
    /** Мій дзвінок без відповіді: залишити голосове в цьому ж чаті. */
    onVoice?: () => void;
}) {
    return (
        <div className="flex flex-col items-center gap-1.5 py-1.5">
            <span className="gc-solid-2 rounded-chip px-3 py-1 text-center text-xs text-white/50">
                {formatText(message.body)}
            </span>
            {onVoice && (
                <button
                    type="button"
                    onClick={onVoice}
                    className="gc-solid-2 inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                >
                    <Mic className="size-4" />
                    {tr('Залишити голосове')}
                </button>
            )}
        </div>
    );
}

/** Фото від незнайомця видно лише після згоди. */
function StrangerPhotoGate({
    veiled,
    children,
}: {
    veiled: boolean;
    children: ReactNode;
}) {
    const [shown, setShown] = useState(false);
    if (!veiled || shown) return children;

    return (
        <button
            type="button"
            onClick={() => setShown(true)}
            className="grid min-h-32 w-60 max-w-full place-items-center gap-1 rounded-2xl bg-[var(--gc-l3)] p-4 text-center text-sm text-white"
        >
            <ImageOff aria-hidden className="size-5 text-white/65" />
            <span>{tr('Фото від людини, яка вам не друг')}</span>
            <span className="font-semibold underline underline-offset-4">
                {tr('Показати')}
            </span>
        </button>
    );
}

export function MessageBubble({
    message,
    own,
    read,
    showAuthor,
    showAvatar,
    groupStart,
    groupEnd,
    canEdit,
    canDelete,
    highlighted,
    veilPhotos = false,
    actions,
}: Props) {
    const forwardOn = usePlugin('forward_message');
    const reactionsOn = usePlugin('message_reactions');
    const me = usePage().props.auth.user?.id;
    const [reactOpen, setReactOpen] = useState(false);
    const [whoOpen, setWhoOpen] = useState(false);
    const quick = useQuickReaction();
    const reactions = message.reactions ?? [];
    const mine =
        reactions.find((r) => me !== undefined && r.user_ids.includes(me))
            ?.emoji ?? null;
    // Хто поставив реакцію. В анонімному опитуванні не показуємо нікого.
    const whoUrl =
        reactionsOn && reactions.length > 0 && !message.poll?.anonymous
            ? `/messages/${message.conversation_id}/messages/${message.id}/reactions`
            : null;
    const videoNote = message.attachments.find((a) => a.type === 'video_note');
    const favoriteOn = usePlugin('favorite_messages');
    const transcriptsOn = usePlugin('voice_transcripts');
    const images = message.attachments.filter(
        (a) => (a.type ?? 'image') === 'image' && !a.view_once,
    );
    const viewOnce = message.attachments.find((a) => a.view_once);
    const files = message.attachments.filter((a) => a.type === 'file');
    const voice = message.attachments.find((a) => a.type === 'voice');
    const isSticker =
        (message.type === 'sticker' && !!message.sticker) || !!videoNote;
    const hasImages = images.length > 0;
    const bare = isSticker && !message.reply_to;
    const onlyImages =
        bare ||
        (hasImages && !message.body && !message.reply_to && !files.length);
    const pending = message.pending;
    const translation = useContentTranslation('message', message.id);
    const invite = parsePartyInvite(message.body);
    const mask = useProfanityMask();
    const [toolsOpen, setToolsOpen] = useState(false);
    const [scamShown, setScamShown] = useState(false);
    const scamHidden = !!message.scam && !own && !scamShown;

    const meta = (
        <span
            className={cn(
                'inline-flex items-center gap-1 text-[11px] leading-none select-none',
                onlyImages
                    ? 'rounded-chip bg-black/45 px-2 py-1 text-white/90 backdrop-blur'
                    : own
                      ? 'text-white/70'
                      : 'text-white/40',
            )}
        >
            {message.quiet && (
                <BellOff
                    className="size-3"
                    role="img"
                    aria-label={tr('Надіслано без звуку')}
                />
            )}
            {message.edited_at && <span>{tr('ред.')}</span>}
            {clockTime(message.created_at)}
            {own &&
                (pending === 'sending' ? (
                    <Clock3
                        role="img"
                        aria-label={tr('Надсилаємо')}
                        className="size-3"
                    />
                ) : pending === 'queued' ? (
                    <CloudOff
                        role="img"
                        aria-label={tr('Чекає на мережу')}
                        className="size-3.5 text-amber-300"
                    />
                ) : pending === 'failed' ? (
                    <AlertCircle
                        role="img"
                        aria-label={tr('Не надіслано')}
                        className="size-3.5 text-red-400"
                    />
                ) : read ? (
                    <CheckCheck
                        role="img"
                        aria-label={tr('Прочитано')}
                        className="size-3.5 text-(--gc-accent)"
                    />
                ) : (
                    <Check
                        role="img"
                        aria-label={tr('Надіслано')}
                        className="size-3.5"
                    />
                ))}
        </span>
    );

    const toolButton =
        'flex size-7 items-center justify-center rounded-lg text-white/55 transition hover:bg-white/10 hover:text-white [@media(hover:none)]:size-9';
    // На сенсорних екранах наведення немає — панель дій відкривається дотиком до повідомлення.
    const toggleTools = (e: React.MouseEvent) => {
        if (
            pending ||
            !window.matchMedia('(hover: none)').matches ||
            (e.target as HTMLElement).closest('a, button, audio, video, input')
        ) {
            return;
        }
        setToolsOpen((open) => !open);
    };
    // Подвійний клік — улюблена реакція; ще раз — знімає.
    const quickReact = (e: React.MouseEvent) => {
        if (
            !quick ||
            !reactionsOn ||
            pending ||
            (e.target as HTMLElement).closest('a, button, audio, video, input')
        ) {
            return;
        }
        window.getSelection()?.removeAllRanges();
        actions.onReact?.(message, quick === mine ? null : quick);
    };

    return (
        <div
            id={`message-${message.id}`}
            role="presentation"
            onClick={toggleTools}
            className={cn(
                'group/msg relative flex items-end gap-2 px-3 sm:px-5',
                own ? 'flex-row-reverse' : 'flex-row',
                groupStart ? 'mt-2.5' : 'mt-0.5',
            )}
        >
            {!own && (
                <span className="w-8 shrink-0">
                    {showAvatar && message.user && (
                        <Link href={`/${message.user.username}`}>
                            <UserAvatar
                                user={message.user}
                                size="xs"
                                showOnline={false}
                                className="size-8"
                            />
                        </Link>
                    )}
                    {showAvatar &&
                        message.bot &&
                        (message.bot.avatar ? (
                            <img
                                src={message.bot.avatar}
                                alt={message.bot.name}
                                className="size-8 rounded-full object-cover"
                            />
                        ) : (
                            <span className="flex size-8 items-center justify-center rounded-full bg-primary/20 text-sky-400">
                                <Bot className="size-4" />
                            </span>
                        ))}
                    {showAvatar && message.guest && (
                        <span className="flex size-8 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white/70">
                            {message.guest.name.slice(0, 1).toUpperCase()}
                        </span>
                    )}
                </span>
            )}

            <div
                className={cn(
                    'flex max-w-[min(78%,560px)] min-w-0 flex-col',
                    own ? 'items-end' : 'items-start',
                )}
            >
                <div
                    role="presentation"
                    onDoubleClick={quickReact}
                    className={cn(
                        'relative max-w-full min-w-0 transition-shadow duration-500',
                        bare
                            ? ''
                            : onlyImages
                              ? 'overflow-hidden rounded-2xl'
                              : cn(
                                    'rounded-2xl px-3.5 py-2',
                                    own
                                        ? 'gc-bubble-out text-white/95'
                                        : 'gc-bubble-in text-white/90',
                                    own
                                        ? groupEnd
                                            ? 'rounded-br-md'
                                            : 'rounded-tr-md rounded-br-md'
                                        : groupEnd
                                          ? 'rounded-bl-md'
                                          : 'rounded-tl-md rounded-bl-md',
                                    !groupStart &&
                                        (own
                                            ? 'rounded-tr-md'
                                            : 'rounded-tl-md'),
                                ),
                        hasImages && !onlyImages && 'pt-1.5 pr-1.5 pl-1.5',
                        voice && 'py-1.5 pr-3 pl-2',
                        pending === 'sending' && 'opacity-80',
                        highlighted && 'ring-2',
                    )}
                >
                    {showAuthor && message.user && (
                        <div
                            className={cn(
                                'mb-0.5 flex min-w-0 items-center gap-1.5',
                                hasImages && 'px-2 pt-0.5',
                            )}
                        >
                            <Link
                                href={`/${message.user.username}`}
                                className="min-h-6 truncate text-[13px] leading-6 font-semibold text-sky-400 hover:underline"
                            >
                                {message.user.first_name}
                            </Link>
                            {message.user.family_rank && (
                                <RankBadge
                                    rank={message.user.family_rank.rank}
                                    title={message.user.family_rank.title}
                                    className="px-1.5 py-0 text-xs"
                                />
                            )}
                        </div>
                    )}

                    {message.interaction && (
                        <BotInteractionLine interaction={message.interaction} />
                    )}
                    {(showAuthor || message.ephemeral) && message.bot && (
                        <div className="mb-0.5 flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[13px] font-semibold text-sky-400">
                                {message.bot.name}
                            </span>
                            <span className="rounded-full bg-primary/20 px-1.5 text-[10px] leading-4 text-sky-400">
                                {tr('бот')}
                            </span>
                            {message.ephemeral && (
                                <span className="text-[10px] text-white/45">
                                    {tr('Бачите лише ви')}
                                </span>
                            )}
                        </div>
                    )}
                    {showAuthor && message.guest && (
                        <div className="mb-0.5 flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[13px] font-semibold text-white/70">
                                {message.guest.name}
                            </span>
                            <span className="rounded-full bg-white/10 px-1.5 text-[10px] leading-4 text-white/55">
                                {tr('гість')}
                            </span>
                        </div>
                    )}

                    {(message.publish_at || message.expires_at) && (
                        <p
                            className={cn(
                                'mb-1 text-[11px]',
                                own ? 'text-white/70' : 'text-white/45',
                                hasImages && 'px-2 pt-1',
                            )}
                        >
                            {message.publish_at
                                ? tr('Заплановано')
                                : tr('Зникне за добу')}
                        </p>
                    )}

                    {message.forward && (
                        <p
                            className={cn(
                                'mb-1 text-xs',
                                own ? 'text-white/75' : 'text-white/50',
                                hasImages && 'px-2 pt-1',
                            )}
                        >
                            {message.forward.username ? (
                                <Link
                                    href={`/${message.forward.username}`}
                                    className="hover:underline"
                                >
                                    {tr('Переслано від {name}', {
                                        name: message.forward.name,
                                    })}
                                </Link>
                            ) : (
                                tr('Переслано від {name}', {
                                    name: message.forward.name,
                                })
                            )}
                        </p>
                    )}

                    {message.reply_to && (
                        <button
                            type="button"
                            onClick={() =>
                                message.reply_to &&
                                actions.onJump(message.reply_to.id)
                            }
                            className={cn(
                                'mb-1.5 block w-full min-w-0 rounded-lg border-l-2 py-1 pr-2 pl-2 text-left text-[13px] transition',
                                'border-(--gc-accent) bg-(--gc-quote) hover:bg-(--gc-l3)',
                                hasImages && 'mx-0.5 mt-0.5 w-[calc(100%-4px)]',
                            )}
                        >
                            <span className="block truncate font-semibold text-(--gc-text)">
                                {message.reply_to.author ?? tr('Повідомлення')}
                            </span>
                            <span className="block truncate opacity-75">
                                {message.reply_to.deleted
                                    ? tr('Повідомлення видалено')
                                    : message.reply_to.body ||
                                      message.reply_to.preview ||
                                      (message.reply_to.has_attachments
                                          ? tr('Фотографія')
                                          : '')}
                            </span>
                        </button>
                    )}

                    {isSticker && message.sticker && (
                        <div className="relative">
                            <StickerMedia
                                url={message.sticker.url}
                                alt={message.sticker.emoji ?? tr('Стікер')}
                                onLoad={actions.onMediaLoad}
                                className="size-[148px] object-contain drop-shadow-[0_10px_24px_rgb(0_0_0/0.35)] sm:size-[164px]"
                            />
                            {message.sticker.group && (
                                <a
                                    href={message.sticker.group.url}
                                    className="mt-0.5 block w-fit rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] text-white/70 hover:bg-white/15"
                                >
                                    {tr('учасник')} ·{' '}
                                    {message.sticker.group.name}
                                </a>
                            )}
                            {bare && (
                                <span
                                    className={cn(
                                        'absolute bottom-0',
                                        own ? 'right-0' : 'left-0',
                                    )}
                                >
                                    {meta}
                                </span>
                            )}
                        </div>
                    )}

                    {hasImages && (
                        <div className="relative">
                            <StrangerPhotoGate veiled={veilPhotos && !own}>
                                <Images
                                    items={images}
                                    onOpen={(index) =>
                                        actions.onOpenImage(images, index)
                                    }
                                    onLoad={actions.onMediaLoad}
                                />
                            </StrangerPhotoGate>
                            {onlyImages && (
                                <span className="absolute right-2 bottom-2">
                                    {meta}
                                </span>
                            )}
                        </div>
                    )}

                    {files.length > 0 && (
                        <div
                            className={cn(
                                'grid gap-0.5',
                                hasImages ? 'mt-1' : '-mx-1.5 -mt-0.5',
                            )}
                        >
                            {files.map((file) => (
                                <FileAttachment
                                    key={file.id}
                                    attachment={file}
                                    own={own}
                                    onPreview={actions.onPreview}
                                />
                            ))}
                        </div>
                    )}

                    {voice && (
                        <VoicePlayer
                            attachment={voice}
                            own={own}
                            meta={message.body ? undefined : meta}
                            transcribeUrl={
                                transcriptsOn
                                    ? `/messages/${message.conversation_id}/messages/${message.id}/transcribe`
                                    : null
                            }
                        />
                    )}

                    {videoNote && <VideoNotePlayer attachment={videoNote} />}

                    {message.type === 'contact' && (
                        <ContactAttachment
                            contact={message.contact}
                            own={own}
                        />
                    )}

                    {message.card?.kind === 'gif' && (
                        <img
                            src={message.card.image ?? message.card.href}
                            alt={message.card.title}
                            loading="lazy"
                            className="mb-1.5 max-h-64 max-w-full rounded-xl"
                        />
                    )}
                    {message.card && message.card.kind !== 'gif' && (
                        <LinkCard
                            card={message.card}
                            own={own}
                            conversationId={message.conversation_id}
                            onJump={actions.onJump}
                        />
                    )}

                    {!onlyImages && !(voice && !message.body) && (
                        <div
                            className={cn(
                                'text-[14.5px]',
                                message.body
                                    ? 'leading-[1.45]'
                                    : 'leading-none',
                                hasImages && 'px-2 pt-1.5 pb-1.5',
                            )}
                        >
                            {message.type === 'game' && message.game ? (
                                <GameCard
                                    message={message}
                                    onChange={(m) => actions.onReplace?.(m)}
                                />
                            ) : message.type === 'poll' && message.poll ? (
                                <PollCard
                                    message={message}
                                    own={own}
                                    canClose={
                                        actions.canClosePoll?.(message) ?? own
                                    }
                                    onChange={(m) => actions.onReplace?.(m)}
                                />
                            ) : message.type === 'time_poll' &&
                              message.time_poll ? (
                                <TimePollCard
                                    message={message}
                                    meId={me ?? 0}
                                    canClose={
                                        actions.canClosePoll?.(message) ?? own
                                    }
                                    onChange={(m) => actions.onReplace?.(m)}
                                />
                            ) : message.type === 'call_plan' &&
                              message.call_plan ? (
                                <CallPlanCard
                                    message={message}
                                    meId={me ?? 0}
                                    canManage={
                                        actions.canClosePoll?.(message) ?? own
                                    }
                                    onChange={(m) => actions.onReplace?.(m)}
                                />
                            ) : invite ? (
                                <PartyInvite invite={invite} />
                            ) : (
                                message.body &&
                                (scamHidden ? (
                                    <span className="block max-w-72 space-y-1.5">
                                        <span className="flex items-start gap-1.5 text-[13px] font-medium text-amber-200">
                                            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                                            {tr('Схоже на шахрайство')}
                                            {': '}
                                            {message.scam}
                                        </span>
                                        <span
                                            aria-hidden
                                            className="block blur-sm select-none"
                                        >
                                            {message.body.slice(0, 80)}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setScamShown(true)}
                                            className="text-xs text-white/60 underline hover:text-white"
                                        >
                                            {tr('Однаково показати')}
                                        </button>
                                    </span>
                                ) : (
                                    <span className="break-words whitespace-pre-wrap">
                                        <ChatText
                                            text={mask(
                                                translation.text ??
                                                    message.body,
                                            )}
                                            emoji={message.emoji}
                                        />
                                    </span>
                                ))
                            )}
                            {message.loading && message.bot && (
                                <BotThinking name={message.bot.name} />
                            )}
                            {message.embeds && message.embeds.length > 0 && (
                                <BotEmbeds embeds={message.embeds} />
                            )}
                            {message.components &&
                                message.components.length > 0 && (
                                    <BotComponents
                                        message={message}
                                        rows={message.components}
                                        onResult={actions.onBotResult}
                                    />
                                )}
                            <span className="float-right mt-1.5 ml-2.5 translate-y-0.5">
                                {meta}
                            </span>
                        </div>
                    )}
                </div>

                {viewOnce && (
                    <div className={cn('mt-1 flex', own && 'justify-end')}>
                        <ViewOnceAttachment attachment={viewOnce} own={own} />
                    </div>
                )}

                {message.thread && message.thread.count > 0 && (
                    <div className={cn('mt-1 flex', own && 'justify-end')}>
                        <button
                            type="button"
                            onClick={() => actions.onThread?.(message)}
                            className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1 text-xs font-medium text-sky-400 hover:bg-white/[0.12]"
                        >
                            <MessagesSquare className="size-3.5" />
                            {tr('{count} відп. у гілці', {
                                count: message.thread.count,
                            })}
                        </button>
                    </div>
                )}

                {message.role_pick && (
                    <div
                        className="mt-1.5 flex flex-wrap gap-1.5"
                        role="group"
                        aria-label={tr('Оберіть роль')}
                    >
                        {message.role_pick.map((item) => (
                            <button
                                key={item.emoji}
                                type="button"
                                disabled={!actions.onReact}
                                aria-pressed={item.emoji === mine}
                                onClick={() =>
                                    actions.onReact?.(message, item.emoji)
                                }
                                className={cn(
                                    'inline-flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-medium text-[var(--gc-text)] transition',
                                    item.emoji === mine
                                        ? 'bg-primary/25 ring-1 ring-primary/60'
                                        : 'bg-white/[0.07] hover:bg-white/[0.12]',
                                )}
                            >
                                <span>{item.emoji}</span>
                                <span
                                    className="size-2 rounded-full"
                                    style={{
                                        background:
                                            item.color ?? 'var(--gc-text-2)',
                                    }}
                                />
                                {item.name}
                                {item.emoji === mine && (
                                    <Check className="size-3.5" />
                                )}
                            </button>
                        ))}
                    </div>
                )}

                {whoOpen && whoUrl !== null && (
                    <ReactorsDialog
                        url={whoUrl}
                        onClose={() => setWhoOpen(false)}
                    />
                )}
                {reactions.length > 0 && (
                    <div
                        className={cn(
                            'mt-1 flex flex-wrap gap-1',
                            own && 'justify-end',
                        )}
                    >
                        {reactions.map((r) => (
                            <ReactionChip
                                key={r.emoji}
                                url={whoUrl}
                                emoji={r.emoji}
                                count={r.count}
                                mine={r.emoji === mine}
                                alignRight={own}
                                onToggle={
                                    actions.onReact &&
                                    (() => actions.onReact?.(message, r.emoji))
                                }
                                onWho={() => setWhoOpen(true)}
                            />
                        ))}
                    </div>
                )}

                {pending === 'queued' && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs text-amber-300">
                        <CloudOff className="size-3" />{' '}
                        {tr('Чекає мережі — надішлеться саме')}
                    </span>
                )}
                {pending === 'failed' && (
                    <button
                        type="button"
                        onClick={() => actions.onRetry(message)}
                        className="mt-1 inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-400"
                    >
                        <RotateCw className="size-3" />{' '}
                        {tr('Не надіслано. Повторити')}
                    </button>
                )}
            </div>

            {!pending && !message.ephemeral && (
                <div
                    className={cn(
                        'gc-msg-tools',
                        'gc-float-menu pointer-events-none mb-1 flex shrink-0 items-center gap-0.5 rounded-xl bg-[var(--gc-l3)] p-0.5 opacity-0 transition group-hover/msg:pointer-events-auto group-hover/msg:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100',
                        own && 'flex-row-reverse',
                        toolsOpen && 'pointer-events-auto opacity-100',
                        // На телефоні панель не займає місця в рядку, а з’являється над повідомленням по тапу.
                        // Кнопок більше, ніж вміщає вузький екран, — другий рядок, а не край за межею.
                        'max-sm:absolute max-sm:bottom-full max-sm:z-20 max-sm:w-max max-sm:max-w-[min(17.25rem,calc(100vw-4.5rem))] max-sm:flex-wrap',
                        own ? 'max-sm:right-3' : 'max-sm:left-12',
                        !toolsOpen && 'max-sm:hidden',
                        // Вузька колонка чату (планшет, відкритий список): панель теж над повідомленням,
                        // інакше вона забирає місце навіть невидимою і стискає саме повідомлення.
                        'sm:@max-2xl/chat:absolute sm:@max-2xl/chat:bottom-full sm:@max-2xl/chat:z-20 sm:@max-2xl/chat:-mb-2 sm:@max-2xl/chat:w-max',
                        own
                            ? 'sm:@max-2xl/chat:right-5'
                            : 'sm:@max-2xl/chat:left-14',
                    )}
                >
                    <button
                        type="button"
                        className={toolButton}
                        onClick={() => actions.onReply(message)}
                        title={tr('Відповісти')}
                    >
                        <Reply className="size-4" />
                    </button>
                    {reactionsOn &&
                        actions.onReact &&
                        message.type !== 'system' && (
                            <span className="relative">
                                <button
                                    type="button"
                                    className={toolButton}
                                    onClick={() => setReactOpen(!reactOpen)}
                                    title={tr('Реакція')}
                                    aria-expanded={reactOpen}
                                >
                                    <SmilePlus className="size-3.5" />
                                </button>
                                {reactOpen && (
                                    <span
                                        className={cn(
                                            'glass-strong absolute bottom-9 z-30 flex gap-0.5 rounded-full p-1',
                                            own ? 'right-0' : 'left-0',
                                        )}
                                    >
                                        {REACTIONS.map((emoji) => (
                                            <button
                                                key={emoji}
                                                type="button"
                                                onClick={() => {
                                                    setReactOpen(false);
                                                    actions.onReact?.(
                                                        message,
                                                        emoji === mine
                                                            ? null
                                                            : emoji,
                                                    );
                                                }}
                                                className={cn(
                                                    'grid size-8 place-items-center rounded-full text-lg transition hover:scale-110 hover:bg-white/10 motion-reduce:hover:scale-100',
                                                    emoji === mine &&
                                                        'bg-primary/25',
                                                )}
                                            >
                                                {emoji}
                                            </button>
                                        ))}
                                    </span>
                                )}
                            </span>
                        )}
                    {whoUrl !== null && (
                        <button
                            type="button"
                            className={toolButton}
                            onClick={() => setWhoOpen(true)}
                            title={tr('Хто поставив реакцію')}
                        >
                            <Users className="size-3.5" />
                        </button>
                    )}
                    {message.body && (
                        <button
                            type="button"
                            className={toolButton}
                            onClick={() => actions.onCopy(message)}
                            title={tr('Копіювати')}
                        >
                            <Copy className="size-3.5" />
                        </button>
                    )}
                    {actions.onCopyLink && message.type !== 'system' && (
                        <button
                            type="button"
                            className={toolButton}
                            onClick={() => actions.onCopyLink?.(message)}
                            title={tr('Копіювати посилання')}
                        >
                            <LinkIcon className="size-3.5" />
                        </button>
                    )}
                    {canEdit && (
                        <button
                            type="button"
                            className={toolButton}
                            onClick={() => actions.onEdit(message)}
                            title={tr('Редагувати')}
                        >
                            <Pencil className="size-3.5" />
                        </button>
                    )}
                    {actions.onThread &&
                        message.type !== 'system' &&
                        !message.thread_root_id && (
                            <button
                                type="button"
                                className={toolButton}
                                onClick={() => actions.onThread?.(message)}
                                title={tr('Відповісти в гілці')}
                            >
                                <MessagesSquare className="size-3.5" />
                            </button>
                        )}
                    {actions.onPin && message.type !== 'system' && (
                        <button
                            type="button"
                            className={cn(
                                toolButton,
                                actions.isPinned?.(message) && 'text-sky-400',
                            )}
                            onClick={() => actions.onPin?.(message)}
                            title={
                                actions.isPinned?.(message)
                                    ? tr('Відкріпити')
                                    : tr('Закріпити')
                            }
                        >
                            <Pin className="size-3.5" />
                        </button>
                    )}
                    {forwardOn &&
                        actions.canForward?.(message) !== false &&
                        message.type !== 'system' && (
                            <button
                                type="button"
                                className={toolButton}
                                onClick={() => actions.onForward(message)}
                                title={tr('Переслати')}
                            >
                                <Forward className="size-3.5" />
                            </button>
                        )}
                    {actions.onSelect && message.type !== 'system' && (
                        <button
                            type="button"
                            className={toolButton}
                            onClick={() => actions.onSelect?.(message)}
                            title={tr('Обрати')}
                        >
                            <CircleCheck className="size-3.5" />
                        </button>
                    )}
                    {favoriteOn && (
                        <button
                            type="button"
                            className={cn(
                                toolButton,
                                message.starred && 'text-amber-300',
                            )}
                            onClick={() => actions.onStar(message)}
                            title={
                                message.starred
                                    ? tr('Прибрати з обраних')
                                    : tr('В обране')
                            }
                        >
                            <Star
                                className={cn(
                                    'size-3.5',
                                    message.starred && 'fill-current',
                                )}
                            />
                        </button>
                    )}
                    {actions.onRemind && message.type !== 'system' && (
                        <button
                            type="button"
                            className={toolButton}
                            onClick={() => actions.onRemind?.(message)}
                            title={tr('Нагадати')}
                        >
                            <AlarmClock className="size-3.5" />
                        </button>
                    )}
                    {canDelete && (
                        <button
                            type="button"
                            className={cn(toolButton, 'hover:text-red-400')}
                            onClick={() => actions.onDelete(message)}
                            title={tr('Видалити')}
                        >
                            <Trash2 className="size-3.5" />
                        </button>
                    )}
                    {!own && message.body && translation.enabled && (
                        <button
                            type="button"
                            className={cn(
                                toolButton,
                                translation.shown && 'text-sky-400',
                            )}
                            onClick={translation.toggle}
                            title={
                                translation.shown
                                    ? tr('Показати оригінал')
                                    : tr('Перекласти')
                            }
                        >
                            <Languages className="size-3.5" />
                        </button>
                    )}
                    {!own && message.user && actions.onRestrict && (
                        <button
                            type="button"
                            className={cn(toolButton, 'hover:text-red-400')}
                            onClick={() => actions.onRestrict?.(message)}
                            title={tr('Тайм-аут або виключення')}
                        >
                            <Gavel className="size-3.5" />
                        </button>
                    )}
                    {message.guest && actions.onBanGuest && (
                        <button
                            type="button"
                            className={cn(toolButton, 'hover:text-red-400')}
                            onClick={() => actions.onBanGuest?.(message)}
                            title={tr('Заблокувати гостя')}
                        >
                            <Ban className="size-3.5" />
                        </button>
                    )}
                    {!own && actions.onReport && (
                        <button
                            type="button"
                            className={cn(toolButton, 'hover:text-amber-300')}
                            onClick={() => actions.onReport?.(message)}
                            title={tr('Поскаржитися')}
                        >
                            <Flag className="size-3.5" />
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
