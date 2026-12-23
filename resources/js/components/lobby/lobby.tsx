import { scrimStatus } from '@/components/clans/scrims';
import type { Scrim } from '@/components/clans/scrims';
import { dailyTask } from '@/components/families/daily-tasks';
import type { FamilyDaily } from '@/components/families/daily-tasks';
import { eventTime } from '@/lib/event-time';
import { Link, usePage } from '@inertiajs/react';
import {
    ArrowDown,
    ArrowUp,
    CalendarClock,
    Eye,
    Gamepad2,
    EyeOff,
    Headphones,
    LayoutGrid,
    Play,
    Music,
    Pause,
    Plus,
    Rows3,
    SkipBack,
    SkipForward,
    Send,
    RectangleHorizontal,
    Square,
    Award,
    Sparkles,
    Swords,
    Target,
    Vote,
    KeyRound,
    MessageSquare,
    MessagesSquare,
    Server,
    Dumbbell,
    Trophy,
    Zap,
} from 'lucide-react';
import { LayoutGroup, m, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import type { TomorrowEvent } from '@/components/gc/feed-extras';
import { useRowSpan } from '@/components/lobby/bento-feed';
import {
    ratioOf,
    VoicePlayer,
    VoiceReplyButton,
} from '@/components/lobby/media-blocks';
import { next, prev, toggle, usePlayer } from '@/lib/player';
import type { RailData } from '@/components/gc/rail-widgets';
import { BADGE_ICONS } from '@/components/gc/achievements';
import { UserAvatar } from '@/components/gc/user-avatar';
import type { StreamInfo } from '@/components/streams/stream';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { motionOr, SNAP } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';
import { usePlugin } from '@/lib/plugins';
import { left, stopReady } from '@/components/party/ready-to-play';
import type { ReadyState } from '@/components/party/ready-to-play';

export type LayoutItem = { key: string; size: 'half' | 'full' };

/** Назви віджетів лобі — для режиму «Налаштувати». */
export function widgetTitle(key: string): string {
    const titles: Record<string, string> = {
        pulse: tr('Серія, «готовий грати» й завдання'),
        stories: tr('Моменти'),
        continue: tr('Продовжити'),
        alerts: tr('Тривоги'),
        requests: tr('Заявки в друзі'),
        contacts: tr('Контакти'),
        voice: tr('Голосові кімнати'),
        servers: tr('Топ серверів'),
        season: tr('Сезонний пропуск'),
        online: tr('Зараз онлайн'),
        playing: tr('Друзі в грі'),
        same_game: tr('Грають у те саме'),
        picks: tr('Добірки'),
        suggestions: tr('Можливо, ви знайомі'),
        birthdays: tr('Дні народження'),
        media: tr('Музика, кіно й розіграші'),
        player: tr('Зараз грає'),
    };
    return titles[key] ?? key;
}

function greeting(hour: number): string {
    if (hour < 5) return tr('Доброї ночі');
    if (hour < 12) return tr('Доброго ранку');
    if (hour < 18) return tr('Добрий день');
    return tr('Добрий вечір');
}

/**
 * «Готовий грати» — компактний перемикач у привітанні (як у макеті): увімкнути на 2 год одним дотиком,
 * вимкнути так само. Друзі бачать статус у своєму доку й лобі.
 */
function ReadyToggle() {
    const on = usePlugin('ready_to_play');
    const [state, setState] = useState<ReadyState | null>(null);
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!on) return;
        void api<ReadyState>('GET', '/ready')
            .then(setState)
            .catch(() => undefined);
        const tick = window.setInterval(() => setNow(Date.now()), 30_000);
        return () => window.clearInterval(tick);
    }, [on]);

    if (!on || !state) return null;
    const mine =
        state.mine && new Date(state.mine.until).getTime() > now
            ? state.mine
            : null;
    const friends = state.friends.filter(
        (f) => new Date(f.until).getTime() > now,
    ).length;

    const toggle = () => {
        setBusy(true);
        const req = mine
            ? stopReady()
            : api<ReadyState>('PUT', '/ready', { minutes: 120 }).then((r) => {
                  toast.success(tr('Друзі бачать, що ви готові грати.'));
                  return r;
              });
        req.then(setState)
            .catch(() => undefined)
            .finally(() => setBusy(false));
    };

    return (
        <button
            type="button"
            role="switch"
            aria-checked={!!mine}
            disabled={busy}
            onClick={toggle}
            className="gc-ready-toggle"
        >
            <span className="min-w-0 text-left">
                <span className="block text-[15px] font-semibold">
                    {tr('Готовий грати')}
                </span>
                <span className="block truncate text-[13px] text-[var(--gc-text-2)]">
                    {mine
                        ? [
                              mine.game?.name,
                              tr('ще {left}', { left: left(mine.until, now) }),
                          ]
                              .filter(Boolean)
                              .join(' · ')
                        : friends > 0
                          ? tr('Готові друзі: {count}', { count: friends })
                          : tr('Друзі побачать, що ти вільний')}
                </span>
            </span>
            <span className={cn('gc-switch', mine && 'is-on')} aria-hidden>
                <span />
            </span>
        </button>
    );
}

/** Привітання лобі: хто ти, що відбувається, одним рядком — головне на зараз. */
export function LobbyHero({
    rail,
    events,
}: {
    rail: RailData | null;
    events: TomorrowEvent[];
}) {
    const { auth, counters } = usePage().props;
    const reduce = useReducedMotion();
    const online =
        (rail as (RailData & { online?: unknown[] }) | null)?.online?.length ??
        0;
    const inGame = rail?.in_game?.length ?? 0;
    const unread = counters?.messages ?? 0;
    const event = events[0];

    const second =
        inGame > 0
            ? tr('Друзі вже в грі.')
            : online > 0
              ? tr('Друзі поруч.')
              : tr('Чим займемось сьогодні?');
    const facts = [
        online > 0 &&
            `${online} ${plural(online, ['друг', 'друзі', 'друзів'])} ${tr('онлайн')}`,
        event &&
            tr('{title} о {time}', {
                title: event.title,
                time: new Date(event.starts_at).toLocaleTimeString('uk-UA', {
                    hour: '2-digit',
                    minute: '2-digit',
                }),
            }),
        unread > 0 &&
            `${unread} ${plural(unread, ['нове повідомлення', 'нові повідомлення', 'нових повідомлень'])}`,
    ].filter(Boolean) as string[];

    return (
        <m.header
            className="gc-lobby-hero"
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={motionOr(reduce, SNAP)}
        >
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
                <div className="min-w-0">
                    <h1 className="gc-lobby-hero__title">
                        {greeting(new Date().getHours())},{' '}
                        {auth.user.first_name}.{' '}
                        <span className="gc-lobby-hero__muted">{second}</span>
                    </h1>
                    {facts.length > 0 && (
                        <p className="gc-lobby-hero__facts">
                            {facts.join(' · ')}
                        </p>
                    )}
                </div>
                <ReadyToggle />
            </div>
        </m.header>
    );
}

/**
 * «Зараз»: живі плитки — голосова кімната з друзями, трансляція друга, найближча подія сім’ї.
 * Немає нічого живого — секції немає.
 */
type NowData = {
    shifts: {
        id: number;
        title: string;
        family: string;
        live: boolean;
        starts_at: string;
        ends_at: string;
        foreman: string | null;
        mine: boolean;
        swap?: boolean;
        progress: number;
        goal: number | null;
        href: string;
    }[];
    assets?: {
        id: number;
        name: string;
        kind: string;
        family: string;
        taken_at: string | null;
        href: string;
    }[];
    /** Завдання дня сім’ї з серією днів. */
    family_daily?: (FamilyDaily & { family: string; href: string }) | null;
    /** Скріми моїх кланів: сьогодні або чекають на мою відповідь. */
    scrims?: (Scrim & { href: string })[];
    newbie?: {
        xp: number;
        need_xp: number;
        days: number;
        need_days: number;
        auto: boolean;
        to_rank_title: string;
        mentor: { display: string } | null;
        family: string;
        href: string;
    } | null;
    polls?: {
        id: number;
        question: string;
        family: string;
        ends_at: string;
        voted: number;
        eligible: number;
        href: string;
    }[];
    chats: {
        id: number;
        title: string;
        avatar_url: string | null;
        unread: number;
        preview: string | null;
        author: string | null;
        href: string;
        media: {
            kind: 'voice' | 'image';
            url: string;
            duration: number | null;
            width: number | null;
            height: number | null;
        } | null;
    }[];
    /** Живі вікторини в моїх спільнотах (№225). */
    forum_topics?: {
        id: number;
        title: string;
        community: string;
        replies: number;
        href: string;
    }[];
    quizzes?: {
        id: number;
        title: string;
        community: string;
        index: number;
        total: number;
        href: string;
    }[];
    /** Турніри, де я граю: матчі наживо з поточним рахунком. */
    tournament_live?: {
        id: number;
        tournament: { id: number; title: string };
        a: { name: string } | null;
        b: { name: string } | null;
        score: string | null;
        href: string;
    }[];
    /** Матчі команд, за якими стежу: скоро гра чи щойно результат. */
    clan_follow?: {
        id: number;
        status: string;
        home: { display_name: string };
        away: { display_name: string };
        home_score: number | null;
        away_score: number | null;
        scheduled_at: string | null;
        comments: number;
        href: string;
    }[];
    /** Рейди моїх гільдій найближчі дві доби. */
    guild_raids?: {
        id: number;
        title: string;
        starts_at: string;
        roles: Record<string, { slots: number; taken: number; bench: number }>;
        mine: { role: string; slot: string } | null;
        clan: { name: string; slug: string };
        href: string;
    }[];
    /** Паті й гра з друзями: підбір, тренування сьогодні, виклик, гра друзів. */
    party?: {
        play_now: {
            searching: boolean;
            game: { name: string } | null;
            waiting: number;
            party: { href: string; title: string } | null;
        } | null;
        training: {
            title: string;
            time: string;
            streak: number;
        } | null;
        challenge: {
            title: string;
            table: { name: string; score: number; me: boolean }[];
        } | null;
        friends_playing: {
            game: { name: string; slug: string };
            now: number;
            friends: { id: number; name: string }[];
        } | null;
    } | null;
    /** Мої ігри з ПК, у які друзі грають просто зараз. */
    pc_library?: {
        kind: 'pc_library';
        title: string;
        cover: string | null;
        launcher: string;
        friends: { id: number; name: string }[];
        href: string;
    }[];
    /** Мій сервер: що чекає власника; свіжа відповідь на мою петицію; нове «шукаємо сервер». */
    server_hub?: (
        | {
              kind: 'owner';
              server: { name: string; slug: string };
              bugs: number;
              petitions: number;
              chronicle: number;
              whitelist?: number;
              href: string;
          }
        | { kind: 'seek'; title: string; href: string }
        | {
              kind: 'answer';
              title: string;
              status: string;
              server: { name: string; slug: string };
              href: string;
          }
        | {
              kind: 'whitelist';
              title: string;
              status: 'approved' | 'rejected';
              server: { name: string; slug: string };
              href: string;
          }
        | {
              kind: 'uptime';
              up: boolean;
              title: string;
              since: string | null;
              server: { name: string; slug: string };
              href: string;
          }
        | {
              kind: 'quest';
              title: string;
              progress: number;
              target: number;
              xp: number;
              server: { name: string; slug: string };
              href: string;
          }
    )[];
    /** Прогноз на відкритий матч ліги чужих кланів (за XP). */
    predict?: {
        id: number;
        home: { id: number; display_name: string; tag: string };
        away: { id: number; display_name: string; tag: string };
        scheduled_at: string | null;
        votes: number;
        points: number;
        href: string;
    } | null;
    /** Ліга кланів: незіграні матчі моїх кланів. */
    league?: {
        id: number;
        status: 'challenged' | 'accepted' | 'reported' | 'disputed';
        home: { id: number; display_name: string; tag: string };
        away: { id: number; display_name: string; tag: string };
        scheduled_at: string | null;
        my_clan_id: number;
        can_manage: boolean;
        reported_by_clan_id: number | null;
        /** Мій статус у складі на матч: запрошено / буду / не зможу. */
        lineup_status?: 'invited' | 'confirmed' | 'declined' | null;
        href: string;
    }[];
    /** Свіжі досягнення друзів (тиждень). */
    achievements?: {
        user: UserCard;
        key: string;
        title: string;
        icon: string;
        at: string;
    }[];
};

const hm = (iso: string) =>
    new Date(iso).toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
    });

/** «Зараз» з усіх розділів (/me/now): зміни сім’ї й обговорення; оновлення раз на хвилину. */
function useNow() {
    const [data, setData] = useState<NowData | null>(null);
    useEffect(() => {
        const load = () =>
            void api<NowData>('GET', '/me/now')
                .then(setData)
                .catch(() => undefined);
        load();
        const timer = window.setInterval(load, 60_000);
        return () => window.clearInterval(timer);
    }, []);
    return data;
}

/** Досягнення друзів: хто що відкрив за тиждень — привітати можна зі сторінки друга. */
function FriendAchievements({
    items,
}: {
    items: NonNullable<NowData['achievements']>;
}) {
    return (
        <div className="gc-now-tile gc-now-tile--list">
            <span className="gc-now-tile__kicker">{tr('Друзі відкрили')}</span>
            <ul className="mt-1 space-y-1">
                {items.slice(0, 4).map((item) => {
                    const Icon = BADGE_ICONS[item.icon] ?? Award;
                    return (
                        <li key={`${item.user.id}-${item.key}`}>
                            <Link
                                href={`/${item.user.username}`}
                                className="gc-achievement-row"
                            >
                                <UserAvatar
                                    user={item.user}
                                    size="sm"
                                    showOnline={false}
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold">
                                        {item.user.first_name ?? item.user.name}
                                    </span>
                                    <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                        {item.title}
                                    </span>
                                </span>
                                <span
                                    className="gc-achievement-row__icon"
                                    aria-hidden
                                >
                                    <Icon className="size-4" />
                                </span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/** Плитка обговорення: останнє повідомлення й відповідь просто з лобі. */
function ChatTile({ chat }: { chat: NowData['chats'][number] }) {
    const [text, setText] = useState('');
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    const image = chat.media?.kind === 'image' ? chat.media : null;
    const voice = chat.media?.kind === 'voice' ? chat.media : null;
    const send = (e: React.FormEvent) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        api('POST', `/messages/${chat.id}`, { body: text.trim() })
            .then(() => {
                setText('');
                setSent(true);
            })
            .catch(() => toast.error(tr('Не вдалося надіслати.')))
            .finally(() => setBusy(false));
    };

    const reply = sent ? (
        <span className="relative text-sm text-[var(--gc-live)]">
            {tr('Відповідь надіслано.')}
        </span>
    ) : (
        <form onSubmit={send} className="relative flex items-center gap-1.5">
            <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={tr('Відповісти…')}
                aria-label={tr('Відповідь у «{title}»', { title: chat.title })}
                maxLength={2000}
                className="gc-glass-m gc-glass-input"
            />
            {text.trim() ? (
                <button
                    type="submit"
                    disabled={busy}
                    className="gc-glass-s gc-glass-btn gc-glass-btn--icon"
                    aria-label={tr('Надіслати')}
                >
                    <Send className="size-4" />
                </button>
            ) : (
                <VoiceReplyButton
                    chatId={chat.id}
                    onSent={() => setSent(true)}
                />
            )}
        </form>
    );

    // Картинка — заливка всього блоку з її пропорціями; текст і поле — на склі.
    if (image) {
        return (
            <div
                className="gc-media-block"
                style={{ aspectRatio: ratioOf(image.width, image.height) }}
            >
                <img src={image.url} alt="" className="gc-media-block__img" />
                <Link
                    href={chat.href}
                    className="absolute inset-0"
                    aria-label={chat.title}
                />
                <span className="gc-glass-s gc-media-block__author">
                    <span className="truncate">{chat.title}</span>
                </span>
                <div className="gc-media-block__bottom">
                    <div className="gc-glass-caption" aria-hidden />
                    <p className="gc-media-block__caption">
                        {chat.author ? `${chat.author}: ` : ''}
                        {chat.preview ?? tr('Фото')}
                    </p>
                    {reply}
                </div>
            </div>
        );
    }

    return (
        <div className="gc-now-tile">
            <Link href={chat.href} className="gc-now-tile__kicker">
                {chat.title}
                {chat.unread > 0 && ` · ${chat.unread}`}
            </Link>
            {voice ? (
                <>
                    <span className="text-sm font-semibold">
                        {chat.author ?? tr('Голосове повідомлення')}
                    </span>
                    <VoicePlayer url={voice.url} duration={voice.duration} />
                </>
            ) : (
                <Link
                    href={chat.href}
                    className="gc-now-tile__title line-clamp-2"
                >
                    {chat.author ? `${chat.author}: ` : ''}
                    {chat.preview ?? tr('Нове повідомлення')}
                </Link>
            )}
            <div className="mt-auto">{reply}</div>
        </div>
    );
}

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
    const room = rail?.voice?.find((r) => r.count > 0);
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
                        {room.people[0]
                            ? tr('{name} і ще {count}', {
                                  name: room.people[0].first_name,
                                  count: Math.max(0, room.count - 1),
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
                            {tr('Зайти')}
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

    for (const shift of now?.shifts ?? []) {
        tiles.push({
            key: `shift-${shift.id}`,
            category: 'families',
            sub: shift.swap ? 'swaps' : 'shifts',
            badge: shift.swap
                ? tr('Шукають заміну')
                : shift.live
                  ? tr('Виконується зміна')
                  : tr('Скоро зміна'),
            tone: shift.live ? 'live' : 'accent',
            node: (
                <Link
                    key={`shift-${shift.id}`}
                    href={shift.href}
                    className={cn(
                        'gc-now-tile',
                        shift.live && 'gc-now-tile--shift',
                    )}
                >
                    <span className="gc-now-tile__kicker">
                        {shift.family} ·{' '}
                        {shift.live
                            ? tr('до {time}', { time: hm(shift.ends_at) })
                            : tr('о {time}', { time: hm(shift.starts_at) })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {tr('Зміна')}: {shift.title}
                    </span>
                    <span className="mt-auto text-sm text-[var(--gc-text-2)]">
                        {shift.swap
                            ? tr('Бригадир шукає заміну — можна підмінити')
                            : shift.mine
                              ? tr('Ви бригадир')
                              : shift.foreman
                                ? tr('Бригадир: {name}', {
                                      name: shift.foreman,
                                  })
                                : tr('Вільна — можна взяти')}
                        {shift.goal ? ` · ${shift.progress}/${shift.goal}` : ''}
                    </span>
                </Link>
            ),
        });
    }
    const daily = now?.family_daily;
    const dailyNext = daily?.tasks.find((t) => !t.done);
    if (daily && dailyNext) {
        const done = daily.tasks.filter((t) => t.done).length;
        tiles.push({
            key: 'family-daily',
            category: 'families',
            sub: 'daily',
            badge: tr('Завдання дня'),
            tone: 'accent',
            node: (
                <Link
                    key="family-daily"
                    href={daily.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {daily.family} ·{' '}
                        {daily.streak > 0
                            ? tr('Днів поспіль: {n}', { n: daily.streak })
                            : tr('виконано {n} з {total}', {
                                  n: done,
                                  total: daily.tasks.length,
                              })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {dailyTask(dailyNext.key).label}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        {dailyNext.progress} / {dailyNext.target}
                    </span>
                </Link>
            ),
        });
    }
    for (const scrim of now?.scrims ?? []) {
        tiles.push({
            key: `scrim-${scrim.id}`,
            category: 'clans',
            sub: 'scrims',
            badge: tr('Скрім'),
            tone: scrim.my_turn ? 'alert' : 'accent',
            node: (
                <Link
                    key={`scrim-${scrim.id}`}
                    href={scrim.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {eventTime(scrim.starts_at)}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {scrim.home.tag} vs {scrim.away.tag}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        {scrimStatus(scrim)}
                    </span>
                </Link>
            ),
        });
    }
    if (now?.newbie) {
        const n = now.newbie;
        const pct = Math.min(
            100,
            Math.round((n.xp / Math.max(1, n.need_xp)) * 100),
        );
        tiles.push({
            key: 'newbie',
            category: 'families',
            sub: 'newbies',
            badge: tr('Новачок'),
            tone: 'accent',
            node: (
                <Link key="newbie" href={n.href} className="gc-now-tile">
                    <span className="gc-now-tile__kicker">
                        {n.family} ·{' '}
                        {tr('до рангу «{rank}»', { rank: n.to_rank_title })}
                    </span>
                    <span className="gc-now-tile__title">
                        {tr('{xp} з {need} XP', { xp: n.xp, need: n.need_xp })}
                    </span>
                    <span
                        className="h-1.5 overflow-hidden rounded-full bg-[var(--gc-l2)]"
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                    >
                        <span
                            className="block h-full rounded-full bg-[var(--gc-accent)]"
                            style={{ width: `${pct}%` }}
                        />
                    </span>
                    <span className="mt-auto text-sm text-[var(--gc-text-2)]">
                        {n.mentor
                            ? tr('Наставник — {name}', {
                                  name: n.mentor.display,
                              })
                            : tr('Наставника ще не призначили')}
                    </span>
                </Link>
            ),
        });
    }
    for (const poll of now?.polls ?? []) {
        tiles.push({
            key: `poll-${poll.id}`,
            category: 'families',
            sub: 'polls',
            badge: tr('Голосування'),
            tone: 'accent',
            node: (
                <Link
                    key={`poll-${poll.id}`}
                    href={poll.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {poll.family} ·{' '}
                        {tr('до {time}', { time: hm(poll.ends_at) })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {poll.question}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-2 text-sm text-[var(--gc-text-2)]">
                        {tr('проголосували {a} з {b}', {
                            a: poll.voted,
                            b: poll.eligible,
                        })}
                        <span className="gc-now-tile__cta">
                            <Vote className="size-4" />
                            {tr('Голосувати')}
                        </span>
                    </span>
                </Link>
            ),
        });
    }
    for (const asset of now?.assets ?? []) {
        tiles.push({
            key: `asset-${asset.id}`,
            category: 'families',
            sub: 'assets',
            badge: tr('Майно'),
            tone: 'accent',
            node: (
                <Link
                    key={`asset-${asset.id}`}
                    href={asset.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {asset.family}
                        {asset.taken_at
                            ? ` · ${tr('з {time}', { time: hm(asset.taken_at) })}`
                            : ''}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {tr('У тебе: {name}', { name: asset.name })}
                    </span>
                    <span className="mt-auto flex items-center justify-end gap-2 text-sm text-[var(--gc-text-2)]">
                        <span className="gc-now-tile__cta">
                            <KeyRound className="size-4" />
                            {tr('Повернути')}
                        </span>
                    </span>
                </Link>
            ),
        });
    }
    for (const topic of now?.forum_topics ?? []) {
        tiles.push({
            key: `forum-${topic.id}`,
            category: 'communities',
            sub: 'forums',
            badge: tr('Форум'),
            tone: 'accent',
            node: (
                <Link
                    key={`forum-${topic.id}`}
                    href={topic.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {topic.community}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {topic.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <MessagesSquare className="size-4" />
                        {tr('Відповідей: {n}', { n: topic.replies })}
                    </span>
                </Link>
            ),
        });
    }
    for (const quiz of now?.quizzes ?? []) {
        tiles.push({
            key: `quiz-${quiz.id}`,
            category: 'communities',
            sub: 'quiz',
            badge: tr('Вікторина'),
            tone: 'live',
            node: (
                <Link
                    key={`quiz-${quiz.id}`}
                    href={quiz.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {quiz.community} ·{' '}
                        {tr('питання {n}/{total}', {
                            n: quiz.index,
                            total: quiz.total,
                        })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {quiz.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Sparkles className="size-4" />
                        {tr('Грати')}
                    </span>
                </Link>
            ),
        });
    }
    for (const match of now?.league ?? []) {
        const isAway = match.away.id === match.my_clan_id;
        // Чия черга діяти: суперник приймає виклик, інша сторона підтверджує результат.
        const myTurn =
            match.can_manage &&
            ((match.status === 'challenged' && isAway) ||
                (match.status === 'reported' &&
                    match.reported_by_clan_id !== match.my_clan_id));
        const invited = match.lineup_status === 'invited';
        tiles.push({
            key: `league-${match.id}`,
            category: 'clans',
            sub: invited ? 'lineup' : 'league',
            badge: invited
                ? tr('Склад')
                : match.status === 'challenged'
                  ? tr('Виклик')
                  : match.status === 'reported'
                    ? tr('Результат')
                    : match.status === 'disputed'
                      ? tr('Спір')
                      : tr('Матч ліги'),
            tone:
                myTurn || invited || match.status === 'disputed'
                    ? 'alert'
                    : 'accent',
            node: (
                <Link
                    key={`league-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Ліга кланів')}
                        {match.scheduled_at
                            ? ` · ${new Date(match.scheduled_at).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        [{match.home.tag}] {match.home.display_name} vs [
                        {match.away.tag}] {match.away.display_name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Swords className="size-4" />
                        {invited
                            ? tr('Підтвердити участь')
                            : myTurn
                              ? match.status === 'challenged'
                                  ? tr('Прийняти виклик')
                                  : tr('Підтвердити результат')
                              : tr('Відкрити')}
                    </span>
                </Link>
            ),
        });
    }
    if (now?.predict) {
        const match = now.predict;
        tiles.push({
            key: `predict-${match.id}`,
            category: 'clans',
            sub: 'predictions',
            badge: tr('Прогноз'),
            tone: 'accent',
            node: (
                <Link
                    key={`predict-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Хто переможе?')} ·{' '}
                        {tr('{points} XP за влучний', { points: match.points })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        [{match.home.tag}] {match.home.display_name} vs [
                        {match.away.tag}] {match.away.display_name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Target className="size-4" />
                        {match.votes > 0
                            ? tr('Зробити прогноз · вже {count}', {
                                  count: match.votes,
                              })
                            : tr('Зробити прогноз першим')}
                    </span>
                </Link>
            ),
        });
    }
    for (const match of now?.clan_follow ?? []) {
        const played = match.home_score !== null && match.away_score !== null;
        tiles.push({
            key: `clan-follow-${match.id}`,
            category: 'clans',
            sub: 'follow',
            badge: played ? tr('Результат') : tr('Скоро матч'),
            tone: played ? 'accent' : 'live',
            node: (
                <Link
                    key={`clan-follow-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {played
                            ? tr('Команда, за якою стежите')
                            : match.scheduled_at
                              ? new Date(match.scheduled_at).toLocaleString(
                                    LOCALE,
                                    {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    },
                                )
                              : tr('Скоро')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {match.home.display_name}{' '}
                        <span className="tabular-nums">
                            {played
                                ? `${match.home_score}:${match.away_score}`
                                : 'vs'}
                        </span>{' '}
                        {match.away.display_name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <MessageSquare className="size-4" />
                        {match.comments > 0
                            ? tr('Обговорення · {n}', { n: match.comments })
                            : tr('Обговорити матч')}
                    </span>
                </Link>
            ),
        });
    }
    for (const item of now?.server_hub ?? []) {
        const key = `server-hub-${item.kind}-${item.href}`;
        tiles.push({
            key,
            category: 'servers',
            sub:
                item.kind === 'answer'
                    ? 'petitions'
                    : item.kind === 'whitelist'
                      ? 'whitelist'
                      : item.kind === 'quest'
                        ? 'quests'
                        : item.kind,
            badge: {
                owner: tr('Мій сервер'),
                seek: tr('Шукають сервер'),
                answer: tr('Відповідь'),
                whitelist: tr('Вайтлист'),
                uptime:
                    item.kind === 'uptime' && item.up
                        ? tr('Знову онлайн')
                        : tr('Сервер впав'),
                quest: tr('Квест {p}/{t}', {
                    p: item.kind === 'quest' ? item.progress : 0,
                    t: item.kind === 'quest' ? item.target : 0,
                }),
            }[item.kind],
            tone:
                item.kind === 'owner' || (item.kind === 'uptime' && item.up)
                    ? 'live'
                    : 'accent',
            node: (
                <Link key={key} href={item.href} className="gc-now-tile">
                    <span className="gc-now-tile__kicker">
                        {item.kind === 'seek'
                            ? tr('Дошка «Шукаємо»')
                            : item.server.name}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {item.kind === 'owner'
                            ? [
                                  item.bugs > 0 &&
                                      tr('{n} нових багів', { n: item.bugs }),
                                  item.petitions > 0 &&
                                      tr('{n} петицій', { n: item.petitions }),
                                  item.chronicle > 0 &&
                                      tr('{n} правок історії', {
                                          n: item.chronicle,
                                      }),
                                  (item.whitelist ?? 0) > 0 &&
                                      tr('{n} заявок у вайтлист', {
                                          n: item.whitelist,
                                      }),
                              ]
                                  .filter(Boolean)
                                  .join(' · ')
                            : item.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Server className="size-4" />
                        {item.kind === 'owner'
                            ? tr('Відкрити кабінет')
                            : item.kind === 'seek'
                              ? tr('Запропонувати свій сервер')
                              : item.kind === 'whitelist'
                                ? item.status === 'approved'
                                    ? tr('Вас прийнято у вайтлист')
                                    : tr('Заявку відхилено')
                                : item.kind === 'uptime'
                                  ? item.up
                                      ? tr('Можна заходити')
                                      : tr('Напишемо, коли запрацює')
                                  : item.kind === 'quest'
                                    ? tr('+{xp} XP за виконання', {
                                          xp: item.xp,
                                      })
                                    : tr('Власник відповів на петицію')}
                    </span>
                </Link>
            ),
        });
    }
    const party = now?.party;
    if (party?.play_now) {
        const p = party.play_now;
        tiles.push({
            key: 'party-play-now',
            category: 'party',
            sub: 'play_now',
            badge: p.party ? tr('Зібрано') : tr('Підбір'),
            tone: 'live',
            node: (
                <Link
                    key="party-play-now"
                    href={p.party?.href ?? '/party/hub#play'}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Хочу грати зараз')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {p.party ? p.party.title : (p.game?.name ?? '')}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Zap className="size-4" />
                        {p.party
                            ? tr('Зайти в голосову')
                            : tr('У черзі: {n}', { n: p.waiting })}
                    </span>
                </Link>
            ),
        });
    }
    if (party?.friends_playing) {
        const f = party.friends_playing;
        tiles.push({
            key: 'party-friends-playing',
            category: 'party',
            sub: 'friends_playing',
            badge: tr('Грають'),
            tone: 'live',
            node: (
                <Link
                    key="party-friends-playing"
                    href="/party/hub#friends"
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Друзі грають, а ви ні')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {f.game.name}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Gamepad2 className="size-4" />
                        {tr('Покликати в паті')} · {f.now}
                    </span>
                </Link>
            ),
        });
    }
    if (party?.training) {
        const t = party.training;
        tiles.push({
            key: 'party-training',
            category: 'party',
            sub: 'trainings',
            badge: tr('Сьогодні'),
            tone: 'accent',
            node: (
                <Link
                    key="party-training"
                    href="/party/hub#trainings"
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Тренування о {time}', { time: t.time })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {t.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Dumbbell className="size-4" />
                        {tr('Відмітитись «Був»')} ·{' '}
                        {tr('серія {n}', { n: t.streak })}
                    </span>
                </Link>
            ),
        });
    }
    if (party?.challenge) {
        const c = party.challenge;
        const me = c.table.findIndex((r) => r.me);
        tiles.push({
            key: 'party-challenge',
            category: 'party',
            sub: 'challenges',
            badge: tr('Виклик'),
            tone: 'accent',
            node: (
                <Link
                    key="party-challenge"
                    href="/party/hub#challenges"
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Виклик між друзями')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {c.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Trophy className="size-4" />
                        {tr('Ви на {n} місці', { n: me + 1 })}
                    </span>
                </Link>
            ),
        });
    }
    for (const game of now?.pc_library ?? []) {
        tiles.push({
            key: `pc-library-${game.title}`,
            category: 'games',
            sub: 'pc_library',
            badge: tr('Грають'),
            tone: 'live',
            node: (
                <Link
                    key={`pc-library-${game.title}`}
                    href={game.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {tr('Є у вас на ПК')}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {game.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Gamepad2 className="size-4" />
                        {game.friends.length === 1
                            ? tr('{name} зараз у грі', {
                                  name: game.friends[0].name,
                              })
                            : tr('Друзів у грі: {n}', {
                                  n: game.friends.length,
                              })}
                    </span>
                </Link>
            ),
        });
    }
    for (const raid of now?.guild_raids ?? []) {
        const free = Object.values(raid.roles).reduce(
            (sum, r) => sum + Math.max(0, r.slots - r.taken),
            0,
        );
        tiles.push({
            key: `guild-raid-${raid.id}`,
            category: 'clans',
            sub: 'raids',
            badge: raid.mine ? tr('Ви в рейді') : tr('Рейд'),
            tone: raid.mine ? 'accent' : 'live',
            node: (
                <Link
                    key={`guild-raid-${raid.id}`}
                    href={raid.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {raid.clan.name} ·{' '}
                        {new Date(raid.starts_at).toLocaleString(LOCALE, {
                            weekday: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {raid.title}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Swords className="size-4" />
                        {raid.mine
                            ? raid.mine.slot === 'main'
                                ? tr('Ви в основі')
                                : tr('Ви в запасі')
                            : free > 0
                              ? tr('Вільних слотів: {n}', { n: free })
                              : tr('Записатися в запас')}
                    </span>
                </Link>
            ),
        });
    }
    for (const match of now?.tournament_live ?? []) {
        tiles.push({
            key: `tournament-live-${match.id}`,
            category: 'events',
            sub: 'live',
            badge: tr('Наживо'),
            tone: 'live',
            node: (
                <Link
                    key={`tournament-live-${match.id}`}
                    href={match.href}
                    className="gc-now-tile"
                >
                    <span className="gc-now-tile__kicker">
                        {match.tournament.title}
                    </span>
                    <span className="gc-now-tile__title line-clamp-2">
                        {match.a?.name ?? '—'}{' '}
                        <span className="tabular-nums">
                            {match.score ?? 'vs'}
                        </span>{' '}
                        {match.b?.name ?? '—'}
                    </span>
                    <span className="gc-now-tile__cta mt-auto">
                        <Eye className="size-4" />
                        {tr('Дивитися матч')}
                    </span>
                </Link>
            ),
        });
    }
    const unlocks = now?.achievements ?? [];
    if (unlocks.length > 0) {
        tiles.push({
            key: 'achievements',
            category: 'friends',
            sub: 'achievements',
            badge: tr('Досягнення'),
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

/**
 * Дошка віджетів лобі: кожен блок — віджет. У режимі «Налаштувати» — порядок (вгору/вниз),
 * розмір (½ або на всю ширину), показати/сховати. Розклад — у профілі (home_layout), спільний із застосунком.
 */
export function WidgetBoard({
    layout: initial,
    available,
    render,
    editable = true,
}: {
    layout: LayoutItem[];
    /** Плагін «Віджети головної» вимкнено — розклад за замовчуванням, без «Налаштувати». */
    editable?: boolean;
    /** Віджети, доступні цій людині (модулі, плагіни, режим). */
    available: string[];
    render: (key: string) => ReactNode;
}) {
    const [layout, setLayout] = useState<LayoutItem[]>(() =>
        initial.filter((i) => available.includes(i.key)),
    );
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const hidden = available.filter((k) => !layout.some((i) => i.key === k));

    const move = (index: number, dir: -1 | 1) =>
        setLayout((list) => {
            const next = [...list];
            const to = index + dir;
            if (to < 0 || to >= next.length) return list;
            [next[index], next[to]] = [next[to], next[index]];
            return next;
        });
    const resize = (index: number) =>
        setLayout((list) =>
            list.map((item, i) =>
                i === index
                    ? { ...item, size: item.size === 'full' ? 'half' : 'full' }
                    : item,
            ),
        );
    const hide = (index: number) =>
        setLayout((list) => list.filter((_, i) => i !== index));
    const show = (key: string) =>
        setLayout((list) => [...list, { key, size: 'half' }]);

    const save = () => {
        setSaving(true);
        // Віджети, яких ця людина зараз не бачить (інший режим), зберігаємо на своїх місцях наприкінці.
        const keep = initial.filter((i) => !available.includes(i.key));
        api<{ message: string }>('PUT', '/settings/home-layout', {
            layout: [...layout, ...keep],
        })
            .then((r) => {
                toast.success(r.message);
                setEditing(false);
            })
            .catch(() => toast.error(tr('Не вдалося зберегти лобі.')))
            .finally(() => setSaving(false));
    };

    return (
        <section aria-label={tr('Віджети')} className="space-y-3">
            <div className="flex items-center justify-between gap-3">
                <h2 className="gc-lobby-label">{tr('Твоє лобі')}</h2>
                {editing ? (
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            className="gc-ghost-btn"
                            onClick={() => {
                                setLayout(
                                    initial.filter((i) =>
                                        available.includes(i.key),
                                    ),
                                );
                                setEditing(false);
                            }}
                        >
                            {tr('Скасувати')}
                        </button>
                        <button
                            type="button"
                            className="gc-primary-btn"
                            disabled={saving}
                            onClick={save}
                        >
                            {tr('Зберегти')}
                        </button>
                    </div>
                ) : (
                    editable && (
                        <button
                            type="button"
                            className="gc-ghost-btn"
                            onClick={() => setEditing(true)}
                        >
                            <LayoutGrid className="size-4" />
                            {tr('Налаштувати')}
                        </button>
                    )
                )}
            </div>
            <LayoutGroup>
                <div className={cn('gc-widget-grid', editing && 'is-editing')}>
                    {layout.map((item, index) => {
                        const body = render(item.key);
                        if (!editing && !body) return null;
                        return (
                            <WidgetCell
                                key={item.key}
                                full={item.size === 'full'}
                                editing={editing}
                            >
                                {editing && (
                                    <div className="gc-widget-tools">
                                        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                                            {widgetTitle(item.key)}
                                        </span>
                                        <ToolButton
                                            label={tr('Вгору')}
                                            disabled={index === 0}
                                            onClick={() => move(index, -1)}
                                        >
                                            <ArrowUp className="size-4" />
                                        </ToolButton>
                                        <ToolButton
                                            label={tr('Вниз')}
                                            disabled={
                                                index === layout.length - 1
                                            }
                                            onClick={() => move(index, 1)}
                                        >
                                            <ArrowDown className="size-4" />
                                        </ToolButton>
                                        <ToolButton
                                            label={
                                                item.size === 'full'
                                                    ? tr('Звичайний розмір')
                                                    : tr('На всю ширину')
                                            }
                                            onClick={() => resize(index)}
                                        >
                                            {item.size === 'full' ? (
                                                <Square className="size-4" />
                                            ) : (
                                                <RectangleHorizontal className="size-4" />
                                            )}
                                        </ToolButton>
                                        <ToolButton
                                            label={tr('Сховати')}
                                            onClick={() => hide(index)}
                                        >
                                            <EyeOff className="size-4" />
                                        </ToolButton>
                                    </div>
                                )}
                                {body ??
                                    (editing && (
                                        <p className="gc-widget-empty">
                                            {tr(
                                                'Зараз тут порожньо — віджет з’явиться, коли буде що показати.',
                                            )}
                                        </p>
                                    ))}
                            </WidgetCell>
                        );
                    })}
                </div>
            </LayoutGroup>
            {editing && hidden.length > 0 && (
                <div className="gc-widget-hidden">
                    <span className="text-sm text-[var(--gc-text-2)]">
                        {tr('Сховані:')}
                    </span>
                    {hidden.map((key) => (
                        <button
                            key={key}
                            type="button"
                            className="gc-ghost-btn"
                            onClick={() => show(key)}
                        >
                            <Plus className="size-4" />
                            {widgetTitle(key)}
                        </button>
                    ))}
                </div>
            )}
            {!editing && layout.length === 0 && (
                <button
                    type="button"
                    className="gc-widget-empty w-full"
                    onClick={() => setEditing(true)}
                >
                    <Eye className="mr-2 inline size-4" />
                    {tr('Усі віджети сховані. Налаштувати лобі')}
                </button>
            )}
        </section>
    );
}

/** Клітинка дошки: у перегляді — щільне бенто (висота за вмістом), у налаштуванні — звичайна сітка. */
function WidgetCell({
    full,
    editing,
    children,
}: {
    full: boolean;
    editing: boolean;
    children: ReactNode;
}) {
    const reduce = useReducedMotion();
    const { ref, style } = useRowSpan(!editing);

    return (
        <m.div
            layout={!reduce}
            transition={motionOr(reduce, SNAP)}
            className={cn(
                'gc-widget-cell min-w-0',
                full && 'is-full',
                editing && 'is-editing',
            )}
            style={style}
        >
            <div ref={ref}>{children}</div>
        </m.div>
    );
}

function ToolButton({
    label,
    disabled,
    onClick,
    children,
}: {
    label: string;
    disabled?: boolean;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            disabled={disabled}
            onClick={onClick}
            className="gc-widget-tool"
        >
            {children}
        </button>
    );
}

/** Живий віджет «Зараз грає»: обкладинка, перемотка й керування, не заходячи в «Музику». */
export function NowPlayingWidget() {
    const player = usePlayer();
    const track = player.current;
    if (!track) return null;
    const pct =
        player.duration > 0
            ? Math.min(100, (player.position / player.duration) * 100)
            : 0;

    return (
        <section className="gc-player-widget" aria-label={tr('Зараз грає')}>
            {track.cover_url ? (
                <img
                    src={track.cover_url}
                    alt=""
                    className="size-16 shrink-0 rounded-md object-cover"
                />
            ) : (
                <span className="flex size-16 shrink-0 items-center justify-center rounded-md bg-[var(--gc-l3)]">
                    <Music className="size-6 text-[var(--gc-text-2)]" />
                </span>
            )}
            <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold">
                    {track.title}
                </p>
                <p className="truncate text-sm text-[var(--gc-text-2)]">
                    {track.artist}
                </p>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--gc-l3)]">
                    <div
                        className="h-full rounded-full bg-[var(--gc-accent)]"
                        style={{ width: `${pct}%` }}
                    />
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
                <button
                    type="button"
                    onClick={prev}
                    aria-label={tr('Попередній трек')}
                    className="gc-widget-tool"
                >
                    <SkipBack className="size-4" />
                </button>
                <button
                    type="button"
                    onClick={toggle}
                    aria-label={player.playing ? tr('Пауза') : tr('Грати')}
                    className="gc-player-widget__play"
                >
                    {player.playing ? (
                        <Pause className="size-5" />
                    ) : (
                        <Play className="size-5" />
                    )}
                </button>
                <button
                    type="button"
                    onClick={next}
                    aria-label={tr('Наступний трек')}
                    className="gc-widget-tool"
                >
                    <SkipForward className="size-4" />
                </button>
            </div>
        </section>
    );
}

type LobbyCategory = {
    key: string;
    label: string;
    new?: boolean;
    subs: { key: string; label: string; new?: boolean }[];
};

/** Нова (за останні 7 днів) категорія чи підкатегорія — червона бірка «New!». */
export function isNewIn(
    catalog: LobbyCategory[],
    category: string,
    sub?: string,
): boolean {
    const c = catalog.find((x) => x.key === category);
    if (!c) return false;
    return !!c.new || (!!sub && !!c.subs.find((s) => s.key === sub)?.new);
}

function NewTag() {
    return <span className="gc-new-tag">New!</span>;
}

/** Компактна стрічка (№297): щільніші картки й менші медіа — більше на екрані. */
function CompactToggle() {
    const { auth } = usePage().props;
    const [on, setOn] = useState(!!auth.user.feed_compact);
    useEffect(() => {
        document.documentElement.classList.toggle('gc-compact', on);
    }, [on]);
    const toggle = () => {
        const next = !on;
        setOn(next);
        api('PUT', '/settings/density', { compact: next }).catch(() => {
            setOn(!next);
            toast.error(tr('Не вдалося зберегти.'));
        });
    };

    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            onClick={toggle}
            className={cn('gc-ghost-btn', on && 'text-[var(--gc-text)]')}
        >
            <Rows3 className="size-4" />
            {on ? tr('Компактно') : tr('Просторо')}
        </button>
    );
}

/** Чи показувати блок: увімкнена категорія і (якщо є) її підкатегорія. */
export function shownIn(
    selected: string[],
    category: string,
    sub?: string,
): boolean {
    if (!selected.includes(category)) return false;
    return sub ? selected.includes(`${category}.${sub}`) : true;
}

/**
 * Вибір категорій лобі: людина вмикає категорії й підкатегорії — блоки з’являються самі,
 * коли в них щось відбувається. Окремі блоки обирати не треба.
 */
export function CategoryPicker({
    selected,
    onChange,
}: {
    selected: string[];
    onChange: (next: string[]) => void;
}) {
    // Каталог розділів і їхнього функціоналу — із сервера (config/lobby.php), уже з урахуванням режиму.
    const all: LobbyCategory[] = usePage().props.engagement?.catalog ?? [];
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    const save = (next: string[]) => {
        const previous = selected;
        onChange(next);
        setSaving(true);
        api('PUT', '/settings/lobby-categories', { categories: next })
            .catch(() => {
                onChange(previous);
                toast.error(tr('Не вдалося зберегти лобі.'));
            })
            .finally(() => setSaving(false));
    };
    const toggleCategory = (c: LobbyCategory) => {
        const subs = c.subs.map((s) => `${c.key}.${s.key}`);
        if (selected.includes(c.key)) {
            save(selected.filter((k) => k !== c.key));
        } else {
            // Увімкнули категорію без жодної підкатегорії — вмикаємо всі.
            const hasSub = subs.some((k) => selected.includes(k));
            save([...selected, c.key, ...(hasSub ? [] : subs)]);
        }
    };
    const toggleSub = (key: string) =>
        save(
            selected.includes(key)
                ? selected.filter((k) => k !== key)
                : [...selected, key],
        );

    return (
        <div className={open ? 'w-full' : undefined}>
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpen((v) => !v)}
                    data-tour="categories"
                    className="gc-ghost-btn"
                >
                    <LayoutGrid className="size-4" />
                    {open ? tr('Готово') : tr('Що показувати')}
                </button>
                <CompactToggle />
            </div>
            {open && (
                <ul
                    className="mt-3 grid gap-2 sm:grid-cols-2"
                    aria-busy={saving}
                    data-test="lobby-categories"
                >
                    {all.map((c) => {
                        const on = selected.includes(c.key);
                        return (
                            <li key={c.key} className="gc-cat-group">
                                <button
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggleCategory(c)}
                                    className={cn(
                                        'gc-cat-chip is-main',
                                        on && 'is-on',
                                    )}
                                >
                                    {on ? (
                                        <Eye className="size-3.5" />
                                    ) : (
                                        <EyeOff className="size-3.5" />
                                    )}
                                    {tr(c.label)}
                                    {c.new && <NewTag />}
                                </button>
                                {on && c.subs.length > 1 && (
                                    <span className="flex flex-wrap gap-1">
                                        {c.subs.map((sub) => {
                                            const key = `${c.key}.${sub.key}`;
                                            const subOn =
                                                selected.includes(key);
                                            return (
                                                <button
                                                    key={key}
                                                    type="button"
                                                    aria-pressed={subOn}
                                                    onClick={() =>
                                                        toggleSub(key)
                                                    }
                                                    className={cn(
                                                        'gc-cat-chip is-sub',
                                                        subOn && 'is-on',
                                                    )}
                                                >
                                                    {tr(sub.label)}
                                                    {sub.new && <NewTag />}
                                                </button>
                                            );
                                        })}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
