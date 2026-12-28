import { familyTiles } from '@/components/lobby/now-family';
import { clanTiles } from '@/components/lobby/now-clans';
import { gameTiles } from '@/components/lobby/now-games';
import { Link, usePage } from '@inertiajs/react';
import { CalendarClock, Headphones, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TomorrowEvent } from '@/components/gc/feed-extras';
import type { RailData } from '@/components/gc/rail-widgets';
import { UserAvatar } from '@/components/gc/user-avatar';
import type { StreamInfo } from '@/components/streams/stream';
import { tr } from '@/lib/i18n';
import { useNow } from '@/components/lobby/use-now';
import { FriendAchievements, ChatTile } from '@/components/lobby/now-tiles';

/** Живий блок лобі: категорія (для вибору людиною), мітка в куті (що відбувається) і вміст. */
export type LiveBlockData = {
    key: string;
    /** Розділ (категорія) і функціонал розділу (підкатегорія) — як у config/lobby.php. */
    category: string;
    sub: string;
    badge: string;
    tone?: 'live' | 'alert' | 'accent';
    wide?: boolean;
    node: ReactNode;
};

/** Живі блоки «що відбувається зараз» з усіх розділів: голос, ефіри, події, зміни, бесіди, «де зупинились». */
export function useNowBlocks({
    rail,
    streams,
    events,
    resume = null,
}: {
    rail: RailData | null;
    streams: StreamInfo[];
    events: TomorrowEvent[];
    /** «Де зупинились» — перший пункт «Продовжити» (серія, пісня, чернетка). */
    resume?: {
        title: string;
        hint: string;
        href: string;
        image: string | null;
    } | null;
}) {
    const now = useNow();
    const me = usePage().props.auth.user?.id;
    // Кімната, де сидите лише ви, — не новина.
    const room = rail?.voice?.find(
        (r) => r.count > 0 && !(r.count === 1 && r.people[0]?.id === me),
    );
    const stream = streams.find((s) => s.live);
    const event = events[0];
    const tiles: LiveBlockData[] = [];

    if (room) {
        tiles.push({
            key: 'voice',
            category: 'voice',
            sub: 'rooms',
            badge: tr('В ефірі'),
            tone: 'live',
            node: (
                <Link
                    key="voice"
                    href={room.href}
                    className="gc-now-tile gc-now-tile--voice"
                >
                    <span className="gc-now-tile__kicker">
                        {room.owner
                            ? `${room.owner} · ${room.name}`
                            : `${tr('Голосова')} · ${room.name}`}
                    </span>
                    <span className="gc-now-tile__title">
                        {room.people[0] && room.count === 1
                            ? room.people[0].first_name
                            : room.people[0]
                              ? tr('{name} і ще {count}', {
                                    name: room.people[0].first_name,
                                    count: room.count - 1,
                                })
                              : tr('{count} у кімнаті', { count: room.count })}
                    </span>
                    <span className="mt-auto flex items-end justify-between gap-3">
                        <span className="flex -space-x-2">
                            {room.people.slice(0, 3).map((p) => (
                                <UserAvatar
                                    key={p.id}
                                    user={p}
                                    size="sm"
                                    showOnline={false}
                                />
                            ))}
                        </span>
                        <span className="gc-now-tile__cta">
                            <Headphones className="size-4" />
                            {tr('Приєднатися')}
                        </span>
                    </span>
                </Link>
            ),
        });
    }
    if (stream) {
        tiles.push({
            key: 'stream',
            category: 'live',
            sub: 'streams',
            badge: 'LIVE',
            tone: 'alert',
            node: (
                <a
                    key="stream"
                    href={stream.url}
                    target="_blank"
                    rel="noreferrer"
                    className="gc-now-tile gc-now-tile--live"
                >
                    <span className="gc-now-tile__kicker">
                        {stream.user?.first_name ?? stream.channel}
                        {stream.viewers
                            ? ` · ${tr('{count} глядачів', { count: stream.viewers })}`
                            : ''}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {stream.title ?? stream.game ?? stream.platform_label}
                    </span>
                    <span className="mt-auto">
                        <span className="gc-now-tile__cta">
                            <Play className="size-4" />
                            {tr('Дивитись')}
                        </span>
                    </span>
                </a>
            ),
        });
    }
    if (event) {
        tiles.push({
            key: 'event',
            category: 'events',
            sub: 'mine',
            badge: tr('Подія'),
            tone: 'accent',
            node: (
                <Link
                    key="event"
                    href={event.where?.url ?? '/feed'}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {event.where?.name ?? event.type_label} ·{' '}
                        {new Date(event.starts_at).toLocaleTimeString('uk-UA', {
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {event.title}
                    </span>
                    <span className="mt-auto flex items-center gap-2 text-sm text-[var(--gc-text-2)]">
                        <CalendarClock className="size-4" />
                        {event.type_label}
                    </span>
                </Link>
            ),
        });
    }

    familyTiles(tiles, now);
    clanTiles(tiles, now);
    gameTiles(tiles, now);
    const unlocks = now?.achievements ?? [];
    if (unlocks.length > 0) {
        tiles.push({
            key: 'achievements',
            category: 'friends',
            sub: 'achievements',
            badge: tr('Друзі відкрили'),
            tone: 'accent',
            node: <FriendAchievements items={unlocks} />,
        });
    }
    for (const chat of now?.chats ?? []) {
        tiles.push({
            key: `chat-${chat.id}`,
            category: 'messages',
            sub: 'unread',
            badge: tr('Чат'),
            tone: 'accent',
            node: <ChatTile chat={chat} />,
        });
    }
    if (resume) {
        tiles.push({
            key: 'resume',
            category: 'cinema',
            sub: 'continue',
            badge: tr('Продовжити'),
            node: resume.image ? (
                // Постер — заливка блоку: блок бере пропорції самого постера.
                <div className="gc-media-block gc-media-block--natural">
                    <img
                        src={resume.image}
                        alt=""
                        className="gc-media-block__img"
                    />
                    <Link
                        href={resume.href}
                        className="absolute inset-0"
                        aria-label={resume.title}
                    />
                    <div className="gc-media-block__bottom">
                        <div className="gc-glass-caption" aria-hidden />
                        <p className="gc-media-block__caption">
                            <span className="block text-[15px] font-bold">
                                {resume.title}
                            </span>
                            <span className="block text-xs opacity-80">
                                {resume.hint}
                            </span>
                        </p>
                        <Link
                            href={resume.href}
                            className="gc-glass-s gc-glass-btn relative self-start"
                        >
                            <Play className="size-4" />
                            {tr('Далі')}
                        </Link>
                    </div>
                </div>
            ) : (
                <Link href={resume.href} className="gc-now-tile">
                    <span className="gc-now-tile__kicker">
                        {tr('Де ви зупинились')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {resume.title}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-3">
                        <span className="truncate text-sm text-[var(--gc-text-2)]">
                            {resume.hint}
                        </span>
                        <span className="gc-now-tile__cta">
                            <Play className="size-4" />
                            {tr('Далі')}
                        </span>
                    </span>
                </Link>
            ),
        });
    }

    return tiles;
}
