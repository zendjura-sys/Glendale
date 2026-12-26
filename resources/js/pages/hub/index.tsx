import {
    SpaceRail,
    KIND_LABEL,
    type RailItem,
} from '@/components/messenger/space-rail';
import { usePage } from '@inertiajs/react';
import { SpaceNavigation } from '@/components/gc/space-navigation';
import { Head, Link, router } from '@inertiajs/react';
import {
    ChevronDown,
    Hash,
    LogOut,
    Megaphone,
    MessageCircle,
    MailQuestion,
    MessagesSquare,
    PenSquare,
    Search,
    Shield,
    Users,
    Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import { ChatRoomsProvider } from '@/components/messenger/chat-mentions';
import type { ChatRoomLink } from '@/components/messenger/chat-mentions';
import { ChatView } from '@/components/messenger/chat-view';
import { ConversationAvatar } from '@/components/messenger/conversation-avatar';
import { GroupInfoDialog } from '@/components/messenger/group-info-dialog';
import { NewChatDialog } from '@/components/messenger/new-chat-dialog';
import { tr } from '@/lib/i18n';
import { inbox } from '@/lib/inbox';
import { cn } from '@/lib/utils';
import { joinVoice, leaveVoice, useVoice } from '@/lib/voice';
import type { VoiceOwner } from '@/lib/voice';
import type {
    ChatHistory,
    ConversationDetails,
    ConversationSummary,
    UserCard,
} from '@/types';

type Room = {
    type: 'text' | 'announcement' | 'voice' | 'forum';
    id: number | null;
    name: string;
    topic?: string | null;
    unread?: number;
    private?: boolean;
    people?: UserCard[];
    href?: string;
};

type Space = RailItem & { categories: { name: string; rooms: Room[] }[] };

type Friend = UserCard & {
    playing: { kind: string; label: string; icon?: string | null } | null;
};

type Props = {
    rail: RailItem[];
    space: Space | null;
    conversations: ConversationSummary[];
    requests?: ConversationSummary[];
    friends: Friend[];
    active: ConversationDetails | null;
    history: ChatHistory | null;
};

function ownerOf(space: Space): VoiceOwner {
    return {
        type:
            space.kind === 'guild' || space.kind === 'clan'
                ? 'clan'
                : space.kind,
        id: space.id,
    };
}

/** Іконка простору в рейці: лого або перші літери, бейдж непрочитаних, смужка активного. */
function RoomIcon({ room }: { room: Room }) {
    const Icon =
        room.type === 'voice'
            ? Volume2
            : room.type === 'announcement'
              ? Megaphone
              : room.type === 'forum'
                ? MessagesSquare
                : Hash;

    return <Icon className="size-[18px] shrink-0 opacity-60" />;
}

export default function Hub({
    rail,
    space,
    conversations,
    requests = [],
    friends,
    active,
    history,
}: Props) {
    const voice = useVoice();
    const { url } = usePage();
    const [filter, setFilter] = useState('all');
    const [typing, setTyping] = useState<string | null>(null);
    const directRoom = new URLSearchParams(url.split('?')[1]).has('room');
    const showList = !active || !directRoom;
    const [list, setList] = useState(conversations);
    const [source, setSource] = useState(conversations);
    if (source !== conversations) {
        setSource(conversations);
        setList(conversations);
    }
    const [query, setQuery] = useState('');
    const [composeOpen, setComposeOpen] = useState(false);
    const [infoOpen, setInfoOpen] = useState(false);
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
    // На телефоні: список кімнат або сама бесіда.
    // Нове повідомлення будь-де — оновлюємо лічильники рейки й списку.
    useEffect(() => {
        let timer = 0;

        const unsubscribe = inbox.subscribe(() => {
            window.clearTimeout(timer);
            timer = window.setTimeout(
                () =>
                    router.reload({
                        only: ['rail', 'space', 'conversations'],
                    }),
                800,
            );
        });
        return () => {
            unsubscribe();
            window.clearTimeout(timer);
        };
    }, []);

    const base = space ? `/hub/${space.key}` : '/hub/dm';
    const rooms = useMemo<ChatRoomLink[]>(
        () =>
            space
                ? space.categories.flatMap((c) =>
                      c.rooms
                          .filter((r) => r.type !== 'voice' && r.id)
                          .map((r) => ({
                              name: r.name,
                              href: r.href ?? `${base}?room=${r.id}`,
                          })),
                  )
                : [],
        [space, base],
    );

    const filtered = list.filter(
        (c) =>
            (filter === 'all' ||
                (filter === 'unread' ? c.unread > 0 : c.type === filter)) &&
            [c.title, c.peer?.username ? '@' + c.peer.username : ''].some((t) =>
                t.toLowerCase().includes(query.trim().toLowerCase()),
            ),
    );
    const dmUnread = conversations.reduce((n, c) => n + (c.unread ?? 0), 0);
    const activeRoom = space?.categories
        .flatMap((c) => c.rooms)
        .find((r) => r.type !== 'voice' && r.id === active?.id);

    const joinRoom = (room: Room) => {
        if (!space || !room.id) return;
        void joinVoice(
            { id: room.id, name: room.name },
            ownerOf(space),
            space.name,
            `/hub/${space.key}`,
        );
    };

    return (
        <>
            <Head
                title={active ? active.title : space ? space.name : tr('Хаб')}
            />
            <h1 className="sr-only">
                {active ? active.title : space ? space.name : tr('Хаб')}
            </h1>
            <div
                className={cn(
                    'gc-workspace gc-solid flex min-h-0 overflow-clip rounded-2xl',
                    showList && 'gc-workspace-list',
                    'max-md:h-[calc(100dvh-72px-env(safe-area-inset-top))] md:h-[var(--gc-work-h)]',
                )}
            >
                {/* 1. Рейка просторів */}
                <SpaceRail
                    rail={rail}
                    space={space}
                    showList={showList}
                    dmUnread={dmUnread}
                />
                {/* 2. Кімнати простору або особисті бесіди */}
                <aside
                    className={cn(
                        'flex min-w-0 flex-col border-r border-[var(--gc-hairline)] max-md:flex-1 md:w-[260px] md:shrink-0',
                        !showList && 'max-md:hidden',
                    )}
                >
                    <div className="gc-channel-head">
                        <strong>{space ? tr('Канали') : tr('Чати')}</strong>
                        {space?.kind === 'community' && (
                            <Link href={space.href + '/channels'}>
                                {tr('Кімнати')}
                            </Link>
                        )}
                        {space && <Link href={space.href}>{tr('Огляд')}</Link>}
                        {!space && (
                            <Link href="/messages/saved">
                                {tr('Збережене')}
                            </Link>
                        )}
                    </div>
                    {space ? (
                        <>
                            <Link
                                href={space.href}
                                className="flex items-center gap-2 border-b border-[var(--gc-hairline)] px-4 py-3.5 hover:bg-[var(--gc-hover)]"
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[15px] font-semibold text-[var(--gc-text)]">
                                        {space.name}
                                    </span>
                                    <span className="block text-xs text-[var(--gc-text-2)]">
                                        {tr(KIND_LABEL[space.kind])} ·{' '}
                                        {tr('відкрити сторінку')}
                                    </span>
                                </span>
                                {space.kind === 'community' ? (
                                    <Users className="size-4 opacity-50" />
                                ) : (
                                    <Shield className="size-4 opacity-50" />
                                )}
                            </Link>
                            <div className="flex-1 overflow-y-auto px-2 py-3">
                                {space.categories.map((category) => {
                                    const shut = collapsed[category.name];

                                    return (
                                        <section
                                            key={category.name}
                                            className="mb-3"
                                        >
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setCollapsed((c) => ({
                                                        ...c,
                                                        [category.name]: !shut,
                                                    }))
                                                }
                                                aria-expanded={!shut}
                                                className="flex w-full items-center gap-1 px-1.5 pb-1 text-[11px] font-semibold tracking-wide text-[var(--gc-text-2)] uppercase hover:text-[var(--gc-text)]"
                                            >
                                                <ChevronDown
                                                    className={cn(
                                                        'size-3 transition-transform',
                                                        shut && '-rotate-90',
                                                    )}
                                                />
                                                {category.name}
                                            </button>
                                            {!shut &&
                                                category.rooms.map((room) => {
                                                    const here =
                                                        room.type !== 'voice'
                                                            ? room.type !==
                                                                  'forum' &&
                                                              room.id ===
                                                                  active?.id
                                                            : voice.kind ===
                                                                  'room' &&
                                                              voice.roomId ===
                                                                  room.id &&
                                                              voice.status !==
                                                                  'idle';
                                                    const cls = cn(
                                                        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[15px] transition',
                                                        here
                                                            ? 'bg-white/[0.08] text-[var(--gc-text)]'
                                                            : room.unread
                                                              ? 'font-semibold text-[var(--gc-text)] hover:bg-[var(--gc-hover)]'
                                                              : 'text-[var(--gc-text-2)] hover:bg-[var(--gc-hover)] hover:text-[var(--gc-text)]',
                                                    );

                                                    return (
                                                        <div
                                                            key={`${room.type}-${room.id}-${room.name}`}
                                                        >
                                                            {room.type ===
                                                            'voice' ? (
                                                                <button
                                                                    type="button"
                                                                    disabled={
                                                                        !room.id
                                                                    }
                                                                    onClick={() =>
                                                                        joinRoom(
                                                                            room,
                                                                        )
                                                                    }
                                                                    className={
                                                                        cls
                                                                    }
                                                                >
                                                                    <RoomIcon
                                                                        room={
                                                                            room
                                                                        }
                                                                    />
                                                                    <span className="truncate">
                                                                        {
                                                                            room.name
                                                                        }
                                                                    </span>
                                                                </button>
                                                            ) : (
                                                                <Link
                                                                    href={
                                                                        room.href ??
                                                                        `${base}?room=${room.id}`
                                                                    }
                                                                    preserveScroll
                                                                    className={
                                                                        cls
                                                                    }
                                                                >
                                                                    <RoomIcon
                                                                        room={
                                                                            room
                                                                        }
                                                                    />
                                                                    <span className="min-w-0 flex-1 truncate">
                                                                        {
                                                                            room.name
                                                                        }
                                                                    </span>
                                                                    {(room.unread ??
                                                                        0) >
                                                                        0 &&
                                                                        !here && (
                                                                            <span className="rounded-full bg-red-500 px-1.5 text-[10px] leading-4 font-bold text-white">
                                                                                {
                                                                                    room.unread
                                                                                }
                                                                            </span>
                                                                        )}
                                                                </Link>
                                                            )}
                                                            {room.type ===
                                                                'voice' &&
                                                                (
                                                                    room.people ??
                                                                    []
                                                                ).length >
                                                                    0 && (
                                                                    <ul className="mb-1 ml-7 space-y-0.5">
                                                                        {room.people?.map(
                                                                            (
                                                                                p,
                                                                            ) => (
                                                                                <li
                                                                                    key={
                                                                                        p.id
                                                                                    }
                                                                                    className="flex items-center gap-2 py-0.5 text-[13px] text-[var(--gc-text-2)]"
                                                                                >
                                                                                    <UserAvatar
                                                                                        user={
                                                                                            p
                                                                                        }
                                                                                        size="xs"
                                                                                        showOnline={
                                                                                            false
                                                                                        }
                                                                                    />
                                                                                    <span className="truncate">
                                                                                        {
                                                                                            p.name
                                                                                        }
                                                                                    </span>
                                                                                </li>
                                                                            ),
                                                                        )}
                                                                    </ul>
                                                                )}
                                                        </div>
                                                    );
                                                })}
                                        </section>
                                    );
                                })}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="flex items-center gap-2 px-3 pt-3 pb-2">
                                <label className="relative min-w-0 flex-1">
                                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 opacity-50" />
                                    <input
                                        value={query}
                                        onChange={(e) =>
                                            setQuery(e.target.value)
                                        }
                                        placeholder={tr('Пошук бесід')}
                                        aria-label={tr('Пошук бесід')}
                                        className="input-glass h-9 w-full rounded-xl pr-3 pl-9 text-sm"
                                    />
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setComposeOpen(true)}
                                    title={tr('Нове повідомлення')}
                                    aria-label={tr('Нове повідомлення')}
                                    className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground hover:brightness-110"
                                >
                                    <PenSquare className="size-4" />
                                </button>
                            </div>
                            <div className="gc-chat-filter">
                                {[
                                    ['all', tr('Усі')],
                                    ['unread', tr('Непрочитані')],
                                    ['direct', tr('Особисті')],
                                    ['group', tr('Групи')],
                                ].map(([key, label]) => (
                                    <button
                                        key={key}
                                        aria-pressed={filter === key}
                                        onClick={() => setFilter(key)}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                            {friends.length > 0 &&
                                !query &&
                                filter === 'all' && (
                                    <div className="px-3 pb-2">
                                        <p className="pb-1.5 text-[11px] font-semibold tracking-wide text-[var(--gc-text-2)] uppercase">
                                            {tr('Друзі зараз')}
                                        </p>
                                        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
                                            {friends.map((f) => (
                                                <Link
                                                    key={f.id}
                                                    href={`/${f.username}`}
                                                    className="flex w-[124px] shrink-0 flex-col gap-1.5 rounded-xl bg-white/[0.04] p-2 hover:bg-white/[0.07]"
                                                >
                                                    <UserAvatar
                                                        user={f}
                                                        size="sm"
                                                    />
                                                    <span className="truncate text-[13px] font-semibold text-[var(--gc-text)]">
                                                        {f.name}
                                                    </span>
                                                    <span className="truncate text-[11px] text-[var(--gc-text-2)]">
                                                        {f.playing
                                                            ? f.playing.label
                                                            : tr('у мережі')}
                                                    </span>
                                                </Link>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            {requests.length > 0 && (
                                <Link
                                    href={`/messages/${requests[0].id}`}
                                    className="mx-2 mb-1 flex min-h-10 items-center gap-2.5 rounded-xl px-2 text-sm font-medium text-[var(--gc-text)] hover:bg-[var(--gc-hover)]"
                                >
                                    <MailQuestion className="size-[18px] shrink-0 text-[var(--gc-text-2)]" />
                                    <span className="min-w-0 flex-1 truncate">
                                        {tr('Запити на листування')}
                                    </span>
                                    <span className="text-[var(--gc-text-2)] tabular-nums">
                                        {requests.length}
                                    </span>
                                </Link>
                            )}
                            <p className="px-4 pt-1 pb-1 text-[11px] font-semibold tracking-wide text-[var(--gc-text-2)] uppercase">
                                {typing
                                    ? typing + '…'
                                    : tr('Особисті повідомлення')}
                            </p>
                            <ul className="flex-1 overflow-y-auto px-2 pb-3">
                                {filtered.map((c) => (
                                    <li key={c.id}>
                                        <Link
                                            href={`/hub/dm?room=${c.id}`}
                                            preserveScroll
                                            className={cn(
                                                'flex items-center gap-3 rounded-xl px-2 py-2 transition',
                                                c.id === active?.id
                                                    ? 'bg-white/[0.08]'
                                                    : 'hover:bg-[var(--gc-hover)]',
                                            )}
                                        >
                                            <ConversationAvatar
                                                conversation={c}
                                                size="sm"
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span
                                                    className={cn(
                                                        'block truncate text-[14px]',
                                                        c.unread
                                                            ? 'font-semibold text-[var(--gc-text)]'
                                                            : 'text-[var(--gc-text)]',
                                                    )}
                                                >
                                                    {c.title}
                                                </span>
                                                <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                                    {c.last_message?.preview ??
                                                        c.last_message?.body ??
                                                        ''}
                                                </span>
                                            </span>
                                            {c.unread > 0 &&
                                                c.id !== active?.id && (
                                                    <span className="rounded-full bg-red-500 px-1.5 text-[10px] leading-4 font-bold text-white">
                                                        {c.unread}
                                                    </span>
                                                )}
                                        </Link>
                                    </li>
                                ))}
                                {filtered.length === 0 && (
                                    <li className="px-3 py-6 text-center text-sm text-[var(--gc-text-2)]">
                                        {query
                                            ? tr('Нічого не знайшли')
                                            : tr(
                                                  'Тут будуть особисті й групові бесіди без сім’ї чи спільноти.',
                                              )}
                                    </li>
                                )}
                            </ul>
                        </>
                    )}

                    {voice.status !== 'idle' && voice.kind === 'room' && (
                        <div className="flex items-center gap-2 border-t border-[var(--gc-hairline)] bg-emerald-500/10 px-3 py-2">
                            <Volume2 className="size-4 text-emerald-400" />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-xs font-semibold text-emerald-300">
                                    {voice.status === 'connected'
                                        ? tr('Голос підключено')
                                        : tr('Підключення…')}
                                </span>
                                <span className="block truncate text-[11px] text-[var(--gc-text-2)]">
                                    {voice.roomName} · {voice.label}
                                </span>
                            </span>
                            <button
                                type="button"
                                onClick={() => void leaveVoice()}
                                title={tr('Вийти')}
                                aria-label={tr('Вийти')}
                                className="flex size-8 items-center justify-center rounded-lg text-red-300 hover:bg-red-500/20"
                            >
                                <LogOut className="size-4" />
                            </button>
                        </div>
                    )}
                </aside>

                {/* 3. Бесіда */}
                <ChatRoomsProvider rooms={rooms}>
                    {active && history ? (
                        <div
                            className={cn(
                                'flex min-w-0 flex-1',
                                showList && 'max-md:hidden',
                            )}
                        >
                            <ChatView
                                key={active.id}
                                active={active}
                                history={history}
                                conversations={list}
                                onRead={(id) =>
                                    setList((cur) =>
                                        cur.map((c) =>
                                            c.id === id
                                                ? { ...c, unread: 0 }
                                                : c,
                                        ),
                                    )
                                }
                                onOpenInfo={() => setInfoOpen(true)}
                                onTypingChange={setTyping}
                                backHref="/hub"
                                channel={
                                    space && activeRoom
                                        ? {
                                              icon:
                                                  activeRoom.type ===
                                                  'announcement'
                                                      ? Megaphone
                                                      : Hash,
                                              topic: activeRoom.topic ?? null,
                                              onBack: () => router.visit(base),
                                          }
                                        : undefined
                                }
                            />
                        </div>
                    ) : (
                        <div className="hidden flex-1 flex-col items-center justify-center px-8 text-center md:flex">
                            <span className="mb-5 flex size-20 items-center justify-center rounded-3xl bg-[var(--gc-accent)]/15 text-[var(--gc-accent)]">
                                <MessageCircle className="size-10" />
                            </span>
                            <h2 className="text-xl font-semibold text-[var(--gc-text)]">
                                {space
                                    ? tr('Оберіть кімнату')
                                    : tr('Усі ваші чати в одному місці')}
                            </h2>
                            <p className="mt-2 max-w-sm text-sm text-[var(--gc-text-2)]">
                                {tr(
                                    'Ліворуч — сім’ї, клани, гільдії й спільноти. Усередині — їхні кімнати й голос. @ кличе людину, # веде в кімнату чи будь-який розділ GameCon.',
                                )}
                            </p>
                            <SpaceNavigation current="messages" />
                        </div>
                    )}
                </ChatRoomsProvider>
            </div>

            <NewChatDialog open={composeOpen} onOpenChange={setComposeOpen} />
            {active?.type === 'group' && (
                <GroupInfoDialog
                    key={active.id}
                    open={infoOpen}
                    onOpenChange={setInfoOpen}
                    conversation={active}
                />
            )}
        </>
    );
}
