import { RECORD_VOICE } from '@/hooks/use-voice-recorder';
import { dayLabel } from '@/lib/format';
import type { useChatPast } from './use-chat-past';
import type { useMessageSelection } from './message-selection';
import type { RefObject } from 'react';
import type { ChatViewProps } from './chat-view-types';
import { BubblesSkeleton } from '@/components/gc/skeletons';
import { Sparkles } from 'lucide-react';
import { holdLinks } from './message-request';
import { cn } from '@/lib/utils';
import type { ChatMessage, OutgoingMessage } from '@/types';
import { ConversationAvatar } from './conversation-avatar';
import { MessageBubble, SystemMessage } from './message-bubble';
import { SelectionMark } from './message-selection';
import type { BubbleActions } from './message-bubble';
import { tr } from '@/lib/i18n';

const GROUP_GAP_MS = 5 * 60 * 1000;
/** Скільки останніх рядків завжди намальовано: від їхньої висоти залежить «притиснутий» низ чату. */
const LIVE_ROWS = 30;

/** Стрічка повідомлень: дні, «нові», бульбашки й «друкує». */
export function ChatMessages({
    scrollRef,
    onScroll,
    active,
    loadingOlder,
    hasMore,
    messages,
    send,
    mark,
    past,
    me,
    selection,
    readUpTo,
    isGroup,
    isEditable,
    canManage,
    highlight,
    actions,
}: {
    scrollRef: RefObject<HTMLDivElement | null>;
    onScroll: () => void;
    active: ChatViewProps['active'];
    loadingOlder: boolean;
    hasMore: boolean;
    messages: ChatMessage[];
    send: (outgoing: OutgoingMessage) => void;
    mark: {
        after: number;
        first_id: number;
        count: number;
        far: boolean;
    } | null;
    past: ReturnType<typeof useChatPast>;
    me: { id: number };
    selection: ReturnType<typeof useMessageSelection>;
    readUpTo: number;
    isGroup: boolean;
    isEditable: (message: ChatMessage) => boolean;
    canManage: boolean;
    highlight: number | null;
    actions: BubbleActions;
}) {
    return (
        <div
            ref={scrollRef}
            onScroll={onScroll}
            onClickCapture={active.request ? holdLinks : undefined}
            onAuxClickCapture={active.request ? holdLinks : undefined}
            className="@container/chat absolute inset-0 overflow-x-hidden overflow-y-auto overscroll-contain py-3"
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
                            {unreadHere && <UnreadLine count={mark.count} />}
                            {newDay && (
                                <DaySeparator
                                    iso={message.created_at}
                                    onPick={past.pick}
                                />
                            )}
                            <SystemMessage
                                message={message}
                                onVoice={
                                    message.missed_call === me.id &&
                                    active.can_write &&
                                    !messages.some(
                                        (m) =>
                                            m.user?.id === me.id &&
                                            m.type !== 'system' &&
                                            m.created_at > message.created_at,
                                    )
                                        ? () =>
                                              window.dispatchEvent(
                                                  new Event(RECORD_VOICE),
                                              )
                                        : undefined
                                }
                            />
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
                                      background: 'rgb(47 93 240 / 0.1)',
                                  }
                                : undefined
                        }
                        onClickCapture={
                            selection.active
                                ? (event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      selection.toggle(message, event.shiftKey);
                                  }
                                : undefined
                        }
                        className={cn(
                            rowClass,
                            selection.active &&
                                'relative cursor-pointer pl-8 select-none [&_.gc-msg-tools]:hidden',
                        )}
                    >
                        {selection.active && selection.pickable(message) && (
                            <SelectionMark
                                checked={selection.has(message)}
                                label={tr('Обрати: {text}', {
                                    text:
                                        message.body?.slice(0, 60) ||
                                        tr('повідомлення'),
                                })}
                            />
                        )}
                        {unreadHere && <UnreadLine count={mark.count} />}
                        {newDay && (
                            <DaySeparator
                                iso={message.created_at}
                                onPick={past.pick}
                            />
                        )}
                        <MessageBubble
                            message={message}
                            own={own}
                            read={!message.pending && message.id <= readUpTo}
                            showAuthor={isGroup && !own && !sameAsPrev}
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
