import { Head, Link, router } from '@inertiajs/react';
import {
    ChevronDown,
    Compass,
    Hash,
    LogOut,
    Megaphone,
    MessageCircle,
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

type Kind = 'family' | 'clan' | 'guild' | 'community';

type RailItem = {
    key: string;
    kind: Kind;
    id: number;
    slug: string;
    name: string;
    avatar_url: string | null;
    unread: number;
    href: string;
};

type Room = {
    type: 'text' | 'announcement' | 'voice';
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
    friends: Friend[];
    active: ConversationDetails | null;
    history: ChatHistory | null;
};

const KIND_LABEL: Record<Kind, string> = {
    family: 'Сім’я',
    clan: 'Клан',
    guild: 'Гільдія',
    community: 'Спільнота',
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
function RailButton({
    href,
    label,
    active,
    unread,
    children,
}: {
    href: string;
    label: string;
    active: boolean;
    unread: number;
    children: React.ReactNode;
}) {
    return (
        <Link
            href={href}
            title={label}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            className="group relative flex w-full justify-center"
        >
            <span
                className={cn(
                    'absolute top-1/2 left-0 w-1 -translate-y-1/2 rounded-r-full bg-[var(--gc-text)] transition-all',
                    active ? 'h-9' : unread > 0 ? 'h-2' : 'h-0 group-hover:h-4',
                )}
            />
            <span
                className={cn(
                    'relative flex size-12 items-center justify-center overflow-visible transition-all duration-200',
                    active
                        ? 'rounded-2xl'
                        : 'rounded-[24px] group-hover:rounded-2xl',
                )}
            >
                {children}
                {unread > 0 && (
                    <span className="absolute -right-1 -bottom-1 min-w-5 rounded-full border-[3px] border-[var(--gc-l1,#131313)] bg-red-500 px-1 text-center text-[10px] leading-[14px] font-bold text-white">
                        {unread > 99 ? '99+' : unread}
                    </span>
                )}
            </span>
        </Link>
    );
}

function SpaceIcon({ item, active }: { item: RailItem; active: boolean }) {
    const initials = item.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase();

    return item.avatar_url ? (
        <img
            src={item.avatar_url}
            alt=""
            className={cn(
                'size-12 object-cover transition-all',
                active
                    ? 'rounded-2xl'
                    : 'rounded-[24px] group-hover:rounded-2xl',
            )}
        />
    ) : (
        <span
            className={cn(
                'flex size-12 items-center justify-center text-sm font-bold transition-all',
                active
                    ? 'rounded-2xl bg-[var(--gc-accent)] text-white'
                    : 'rounded-[24px] bg-white/[0.06] text-[var(--gc-text)] group-hover:rounded-2xl group-hover:bg-[var(--gc-accent)] group-hover:text-white',
            )}
        >
            {initials}
        </span>
    );
}

function RoomIcon({ room }: { room: Room }) {
    const Icon =
        room.type === 'voice'
            ? Volume2
            : room.type === 'announcement'
              ? Megaphone
              : Hash;

    return <Icon className="size-[18px] shrink-0 opacity-60" />;
}

export default function Hub({
    rail,
    space,
    conversations,
    friends,
    active,
    history,
}: Props) {
    const voice = useVoice();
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
    const [showList, setShowList] = useState(!active);
    useEffect(() => setShowList(!active), [active]);

    // Нове повідомлення будь-де — оновлюємо лічильники рейки й списку.
    useEffect(() => {
        let timer = 0;

        return inbox.subscribe((event) => {
            if (!event.message) return;
            window.clearTimeout(timer);
            timer = window.setTimeout(
                () =>
                    router.reload({
                        only: ['rail', 'space', 'conversations'],
                    }),
                800,
            );
        });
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
                              href: `${base}?room=${r.id}`,
                          })),
                  )
                : [],
        [space, base],
    );

    const filtered = query.trim()
        ? list.filter((c) =>
              c.title.toLowerCase().includes(query.trim().toLowerCase()),
          )
        : list;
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
            <div
                className={cn(
                    'gc-solid flex min-h-0 overflow-clip rounded-2xl max-lg:rounded-b-none',
                    'max-lg:h-[calc(100dvh-72px-env(safe-area-inset-top))] lg:h-[calc(100dvh-100px)]',
                )}
            >
                {/* 1. Рейка просторів */}
                <nav
                    aria-label={tr('Простори')}
                    className={cn(
                        'flex w-[72px] shrink-0 flex-col items-center gap-2 overflow-y-auto border-r border-[var(--gc-hairline)] bg-black/20 py-3',
                        !showList && 'max-md:hidden',
                    )}
                >
                    <RailButton
                        href="/hub"
                        label={tr('Особисті повідомлення')}
                        active={!space}
                        unread={dmUnread}
                    >
                        <span
                            className={cn(
                                'flex size-12 items-center justify-center transition-all',
                                !space
                                    ? 'rounded-2xl bg-[var(--gc-accent)] text-white'
                                    : 'rounded-[24px] bg-white/[0.06] text-[var(--gc-text)] group-hover:rounded-2xl group-hover:bg-[var(--gc-accent)] group-hover:text-white',
                            )}
                        >
                            <MessageCircle className="size-6" />
                        </span>
                    </RailButton>
                    <span className="h-px w-8 bg-[var(--gc-hairline)]" />
                    {rail.map((item) => (
                        <RailButton
                            key={item.key}
                            href={`/hub/${item.key}`}
                            label={`${item.name} · ${tr(KIND_LABEL[item.kind])}`}
                            active={space?.key === item.key}
                            unread={item.unread}
                        >
                            <SpaceIcon
                                item={item}
                                active={space?.key === item.key}
                            />
                        </RailButton>
                    ))}
                    <RailButton
                        href="/communities"
                        label={tr('Знайти спільноту')}
                        active={false}
                        unread={0}
                    >
                        <span className="flex size-12 items-center justify-center rounded-[24px] bg-white/[0.06] text-emerald-400 transition-all group-hover:rounded-2xl group-hover:bg-emerald-500 group-hover:text-white">
                            <Compass className="size-6" />
                        </span>
                    </RailButton>
                </nav>

                {/* 2. Кімнати простору або особисті бесіди */}
                <aside
                    className={cn(
                        'flex min-w-0 flex-col border-r border-[var(--gc-hairline)] max-md:flex-1 md:w-[260px] md:shrink-0',
                        !showList && 'max-md:hidden',
                    )}
                >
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
                                                            ? room.id ===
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
                                                                    href={`${base}?room=${room.id}`}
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
                                <label className="relative flex-1">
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
                                    className="flex size-9 items-center justify-center rounded-xl bg-[var(--gc-accent)] text-white hover:brightness-110"
                                >
                                    <PenSquare className="size-4" />
                                </button>
                            </div>
                            {friends.length > 0 && (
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
                            <p className="px-4 pt-1 pb-1 text-[11px] font-semibold tracking-wide text-[var(--gc-text-2)] uppercase">
                                {tr('Особисті повідомлення')}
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
                                onTypingChange={() => {}}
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
                                              onBack: () => setShowList(true),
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
