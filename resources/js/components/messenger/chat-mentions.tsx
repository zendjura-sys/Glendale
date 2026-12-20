import { Link } from '@inertiajs/react';
import { Hash } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { formatText } from '@/components/gc/inline-format';
import { UserAvatar } from '@/components/gc/user-avatar';
import { withEmoji } from './chat-game';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

/** Куди веде #назва: кімната поруч (канал, чат сім’ї чи клану) або розділ/підрозділ GameCon. */
export type ChatRoomLink = {
    name: string;
    href: string;
    parent?: string | null;
};

const RoomsContext = createContext<ChatRoomLink[]>([]);

/** Хаб чи сторінка спільноти кажуть чату, які кімнати є поруч — тоді #назва веде туди. */
export function ChatRoomsProvider({
    rooms,
    children,
}: {
    rooms: ChatRoomLink[];
    children: ReactNode;
}) {
    return (
        <RoomsContext.Provider value={rooms}>{children}</RoomsContext.Provider>
    );
}

let sectionsCache: ChatRoomLink[] | null = null;
let sectionsLoad: Promise<ChatRoomLink[]> | null = null;

/** Розділи й підрозділи режиму людини — один запит на сесію сторінки. */
function useSections(): ChatRoomLink[] {
    const [sections, setSections] = useState<ChatRoomLink[]>(
        sectionsCache ?? [],
    );
    useEffect(() => {
        if (sectionsCache) return;
        sectionsLoad ??= api<{ sections: ChatRoomLink[] }>(
            'GET',
            '/hub/sections',
        )
            .then((r) => (sectionsCache = r.sections))
            .catch(() => {
                sectionsLoad = null;

                return [];
            });
        let alive = true;
        void sectionsLoad.then((list) => {
            if (alive) setSections(list);
        });

        return () => {
            alive = false;
        };
    }, []);

    return sections;
}

/** Кімнати поруч (першими) і всі розділи GameCon — для # у чаті. */
export function useChatRooms(): ChatRoomLink[] {
    const rooms = useContext(RoomsContext);
    const sections = useSections();

    return useMemo(() => {
        const taken = new Set<string>();

        return [...rooms, ...sections].filter((r) => {
            const slug = roomSlug(r.name);

            if (taken.has(slug)) {
                return false;
            }

            taken.add(slug);

            return true;
        });
    }, [rooms, sections]);
}

/** «Загальне обговорення» → «загальне-обговорення»: так кімнату пишуть після #. */
export function roomSlug(name: string): string {
    return name
        .trim()
        .toLowerCase()
        .replace(/\s+/gu, '-')
        .replace(/[^\p{L}\p{N}_-]/gu, '');
}

const TOKEN =
    /(@[A-Za-z][A-Za-z0-9_.]{1,30}[A-Za-z0-9]|#[\p{L}\p{N}][\p{L}\p{N}_-]{0,39})/gu;

/** Текст повідомлення: @ім’я — посилання на людину, #кімната — перехід у кімнату, :код: — емодзі. */
export function ChatText({
    text,
    emoji,
}: {
    text: string;
    emoji: Record<string, string> | null | undefined;
}) {
    const rooms = useChatRooms();
    const topicsOn = usePlugin('topic_follows');
    const bySlug = useMemo(
        () => new Map(rooms.map((r) => [roomSlug(r.name), r])),
        [rooms],
    );

    return formatText(text, (value) =>
        value.split(TOKEN).map((part, i) => {
            if (part.startsWith('@') && part.length > 2) {
                return (
                    <Link
                        key={i}
                        href={`/${part.slice(1)}`}
                        className="rounded-md bg-[var(--gc-accent)]/15 px-1 font-medium text-[var(--gc-accent)] hover:bg-[var(--gc-accent)]/25"
                    >
                        {part}
                    </Link>
                );
            }
            if (part.startsWith('#') && part.length > 1) {
                const key = part
                    .slice(1)
                    .replace(/[-_]+$/, '')
                    .toLowerCase();
                const room = bySlug.get(key);
                if (room) {
                    return (
                        <Link
                            key={i}
                            href={room.href}
                            preserveScroll
                            className="inline-flex items-baseline gap-0.5 rounded-md bg-[var(--gc-accent)]/15 px-1 font-medium text-[var(--gc-accent)] hover:bg-[var(--gc-accent)]/25"
                        >
                            <Hash className="size-3 self-center" />
                            {room.name}
                        </Link>
                    );
                }
                if (topicsOn) {
                    return (
                        <Link
                            key={i}
                            href={`/t/${encodeURIComponent(key)}`}
                            className="font-medium text-sky-400 hover:text-white"
                        >
                            {part}
                        </Link>
                    );
                }
            }

            return <span key={i}>{withEmoji(part, emoji)}</span>;
        }),
    );
}

/** Що людина зараз набирає після @ чи # (біля курсора). */
export function mentionQuery(
    text: string,
    caret: number,
): { kind: '@' | '#'; query: string; start: number } | null {
    const before = text.slice(0, caret);
    const match = /(^|\s)([@#])([\p{L}\p{N}_.-]{0,30})$/u.exec(before);
    if (!match) return null;

    return {
        kind: match[2] as '@' | '#',
        query: match[3].toLowerCase(),
        start: caret - match[3].length - 1,
    };
}

export type MentionOption =
    | { kind: '@'; person: UserCard }
    | { kind: '#'; room: ChatRoomLink };

export function mentionOptions(
    kind: '@' | '#',
    query: string,
    people: UserCard[],
    rooms: ChatRoomLink[],
): MentionOption[] {
    if (kind === '@') {
        return people
            .filter(
                (p) =>
                    p.username &&
                    (p.username.toLowerCase().includes(query) ||
                        p.name.toLowerCase().includes(query)),
            )
            .slice(0, 6)
            .map((person) => ({ kind: '@', person }));
    }

    return rooms
        .filter((r) => roomSlug(r.name).includes(query))
        .sort(
            (a, b) =>
                Number(!roomSlug(a.name).startsWith(query)) -
                Number(!roomSlug(b.name).startsWith(query)),
        )
        .slice(0, 8)
        .map((room) => ({ kind: '#', room }));
}

export function mentionInsert(option: MentionOption): string {
    return option.kind === '@'
        ? `@${option.person.username} `
        : `#${roomSlug(option.room.name)} `;
}

/** Підказки над полем вводу: стрілки й Enter/Tab вибирають, Esc — закриває. */
export function MentionMenu({
    options,
    active,
    onPick,
}: {
    options: MentionOption[];
    active: number;
    onPick: (option: MentionOption) => void;
}) {
    if (!options.length) return null;

    return (
        <div
            role="listbox"
            aria-label={tr('Підказки')}
            className="gc-solid-2 absolute right-0 bottom-full left-0 z-30 mb-2 overflow-hidden rounded-2xl border border-white/10 p-1 shadow-2xl"
        >
            <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-white/40 uppercase">
                {options[0].kind === '@'
                    ? tr('Учасники')
                    : tr('Кімнати й розділи')}
            </p>
            {options.map((option, index) => (
                <button
                    key={
                        option.kind === '@'
                            ? `p${option.person.id}`
                            : `r${roomSlug(option.room.name)}`
                    }
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    onMouseDown={(event) => {
                        event.preventDefault();
                        onPick(option);
                    }}
                    className={cn(
                        'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm text-white/80',
                        index === active
                            ? 'bg-white/[0.08] text-white'
                            : 'hover:bg-white/[0.05]',
                    )}
                >
                    {option.kind === '@' ? (
                        <>
                            <UserAvatar
                                user={option.person}
                                size="xs"
                                showOnline={false}
                            />
                            <span className="truncate font-medium">
                                {option.person.name}
                            </span>
                            <span className="truncate text-xs text-white/40">
                                @{option.person.username}
                            </span>
                        </>
                    ) : (
                        <>
                            <Hash className="size-4 text-white/40" />
                            <span className="truncate font-medium">
                                {option.room.name}
                            </span>
                            {option.room.parent && (
                                <span className="ml-auto truncate text-xs text-white/40">
                                    {option.room.parent}
                                </span>
                            )}
                        </>
                    )}
                </button>
            ))}
        </div>
    );
}
