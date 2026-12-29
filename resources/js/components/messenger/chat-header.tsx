import type { ReactNode } from 'react';
import type { Dispatch } from 'react';
import type { SetStateAction } from 'react';
import type { ChatViewProps } from './chat-view-types';
import { Link, router } from '@inertiajs/react';
import {
    BellOff,
    ChevronLeft,
    Info,
    Phone,
    PhoneOff,
    Settings,
    Tags,
    Search,
} from 'lucide-react';
import { VerifiedBadge } from '@/components/gc/verified-badge';
import { PlusBadge } from '@/components/gc/plus';
import { cn } from '@/lib/utils';
import { leaveVoice, startCall } from '@/lib/voice';
import type { CallState } from '@/lib/voice';
import type { ChatGame, ChatMessage } from '@/types';
import { ChatMenu } from './chat-menu';
import { ConversationAvatar } from './conversation-avatar';
import { StreakFlame } from './chat-fun';
import { tr } from '@/lib/i18n';

/** Шапка розмови: назва, дзвінок, пошук і меню. */
export function ChatHeader({
    channel,
    backHref,
    isGroup,
    onOpenInfo,
    active,
    streaksOn,
    lastPeer,
    subtitle,
    canCall,
    inThisCall,
    call,
    setSearchOpen,
    note,
    setFolderOpen,
    setSharedOpen,
    setBackgroundOpen,
    setNoteOpen,
    playGame,
    aiSummaryOn,
    setSummaryOpen,
    canModerate,
    botsOn,
    setBotsOpen,
}: {
    channel: ChatViewProps['channel'];
    backHref: string;
    isGroup: boolean;
    onOpenInfo: ChatViewProps['onOpenInfo'];
    active: ChatViewProps['active'];
    streaksOn: boolean;
    lastPeer: ChatMessage | null;
    subtitle: ReactNode;
    canCall: boolean;
    inThisCall: boolean;
    call: CallState | null;
    setSearchOpen: Dispatch<SetStateAction<boolean>>;
    note: string | null;
    setFolderOpen: Dispatch<SetStateAction<boolean>>;
    setSharedOpen: Dispatch<SetStateAction<boolean>>;
    setBackgroundOpen: Dispatch<SetStateAction<boolean>>;
    setNoteOpen: Dispatch<SetStateAction<boolean>>;
    playGame: (
        kind: ChatGame['kind'],
        extra?: { set?: string; phrases?: string[] },
    ) => Promise<void>;
    aiSummaryOn: boolean;
    setSummaryOpen: Dispatch<SetStateAction<boolean>>;
    canModerate: boolean;
    botsOn: boolean;
    setBotsOpen: Dispatch<SetStateAction<boolean>>;
}) {
    return (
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
                    <ConversationAvatar conversation={active} size="sm" />
                )}
                <span className="min-w-0">
                    <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold text-white">
                        <span className="truncate">{active.title}</span>
                        {(active.is_muted || active.folder_muted) && (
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
                onSummary={aiSummaryOn ? () => setSummaryOpen(true) : undefined}
                onBots={
                    canModerate && botsOn ? () => setBotsOpen(true) : undefined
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
    );
}
