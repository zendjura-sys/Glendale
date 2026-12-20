import { formatText } from '@/components/gc/inline-format';
import { useChatHub } from '@/components/gc/space-navigation';
import { Discussions } from '@/components/discussions/discussions';
import { LiveBracket } from '@/components/clans/live-bracket';
import type { BracketData } from '@/components/clans/live-bracket';
import { ShiftsTab } from '@/components/clans/shifts-tab';
import { ClanLeaguePanel } from '@/components/clans/league';
import { GuildRaidsPanel } from '@/components/clans/guild-raids';
import { ClanTeamStatsPanel } from '@/components/clans/team-stats';
import type { ClanLeagueState } from '@/components/clans/league';
import type { ClanShift } from '@/components/clans/shifts-tab';
import { LiveBlock } from '@/components/lobby/bento-feed';
import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    BarChart3,
    Bell,
    BellOff,
    BellRing,
    CalendarClock,
    Hand,
    Headphones,
    LayoutGrid,
    Mic,
    SlidersHorizontal,
    CalendarDays,
    Check,
    Coins,
    Crown,
    Download,
    LogOut,
    MessageCircle,
    Newspaper,
    Medal,
    Pin,
    ScrollText,
    Settings,
    Swords,
    Trash2,
    Trophy,
    UserPlus,
    Users,
    X,
    BookMarked,
    Sparkles,
} from 'lucide-react';
import { PackPlus } from '@/components/billing/pack-plus';
import type { Pack } from '@/components/billing/pack-plus';
import { SharedCollectionsPanel } from '@/components/profile/shared-collections';
import { usePlugin } from '@/lib/plugins';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { InviteLinkButton } from '@/components/gc/invite-link';
import { ListenRoomButton } from '@/components/music/listen-room-button';
import { UserAvatar } from '@/components/gc/user-avatar';
import { VoiceRooms } from '@/components/gc/voice-rooms';
import { timeAgo } from '@/lib/format';
import { cn, formText } from '@/lib/utils';
import type { ClanCard, UserCard } from '@/types';
import { ClanLogo } from './index';
import { eventTime } from '@/lib/event-time';
import { CommunityVerification } from '@/components/gc/community-verification';
import { DeleteZone } from '@/components/gc/delete-zone';
import {
    FeatureTile,
    SaveBar,
    SettingsAnchor,
    SettingsNav,
} from '@/components/gc/settings-kit';
import type { LucideIcon } from 'lucide-react';
import { LOCALE, tr } from '@/lib/i18n';
import { GroupBots } from '@/components/bots/group-bots';
import { FamilyAiHelper } from '@/components/families/ai-helper';
import { SectionTiles } from '@/components/families/section-tiles';
import type { Live, SectionTab } from '@/components/families/section-tiles';

type Member = {
    id: number;
    user: UserCard | null;
    nickname: string | null;
    rank: number;
    rank_title: string;
    is_owner: boolean;
    contributed: number;
    note: string | null;
    answers?: string[];
    joined_at: string | null;
    applied_at: string;
    events?: number;
    away?: boolean;
};

type Mvp = {
    month: string;
    winner: { user: UserCard; votes: number; month: string } | null;
    leaders: { user: UserCard; votes: number }[];
    my_vote: number | null;
};

type Props = {
    plus_pack?: Pack | null;
    mvp?: Mvp | null;
    /** Ліга кланів (null — плагін вимкнено або сезону ще немає). */
    league?: ClanLeagueState | null;
    /** Вкладка «Статистика» кіберкоманди (CS2, Dota 2). */
    team_stats?: boolean;
    raids?: boolean;
    /** Стежити за командою (null — функцію вимкнено). */
    follow?: { on: boolean; count: number } | null;
    clan: ClanCard & {
        description: string | null;
        rules: string | null;
        features: string[];
        options?: Record<string, boolean | number>;
        currency: string;
        treasury: number | null;
        owner: UserCard | null;
        rank_titles: Record<number, string>;
        conversation_id: number | null;
        created_at: string | null;
        questions: string[];
    };
    me: (Member & { can: Record<string, boolean> }) | null;
    application: { applied_at: string } | null;
    features: Record<string, { label: string; text: string }>;
    can_staff_delete?: boolean;
    join_modes: Record<string, string>;
    members: Member[];
    applications: Member[];
    news: {
        id: number;
        title: string;
        body: string;
        is_pinned: boolean;
        user: UserCard | null;
        created_at: string;
        mine: boolean;
    }[];
    shifts?: ClanShift[];
    events: {
        id: number;
        title: string;
        description: string | null;
        starts_at: string;
        going_count: number;
        going: boolean;
        repeat: string | null;
        cover_url: string | null;
        ics_url: string;
        bracket: {
            teams: string[];
            semi: [number | null, number | null][];
            final: [number | null, number | null];
        } | null;
    }[];
    contributions: {
        id: number;
        amount: number;
        comment: string | null;
        status: 'pending' | 'approved' | 'rejected';
        user: UserCard | null;
        created_at: string;
    }[];
    rating: Member[];
    permissions: {
        labels: Record<string, string>;
        matrix: Record<string, number[]>;
    } | null;
    settings: {
        name: string;
        tag: string;
        description: string | null;
        rules: string | null;
        join_mode: string;
        is_recruiting: boolean;
        currency: string;
        questions: string[];
    } | null;
    logs: {
        id: number;
        text: string;
        actor: string | null;
        created_at: string;
    }[];
    allies: { name: string; slug: string }[];
    alliance_requests: { id: number; name: string; slug: string }[];
    matches: {
        id: number;
        home: string;
        away: string;
        starts_at: string;
        note: string | null;
    }[];
};

/** Іконки розділів клану в налаштуваннях. */
const FEATURE_ICONS: Record<string, LucideIcon> = {
    news: Newspaper,
    events: CalendarDays,
    treasury: Coins,
    voice: Mic,
    chat: MessageCircle,
    rating: Trophy,
    rules: ScrollText,
    shifts: CalendarClock,
};

const input =
    'input-glass h-10 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';
const area =
    'input-glass w-full rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/30 focus:outline-none';
const btn =
    'btn-glow inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50';
const ghost =
    'gc-solid inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3.5 text-sm text-white/75 hover:text-white';

const num = (n: number) => new Intl.NumberFormat(LOCALE).format(n);

function Card({
    title,
    icon: Icon,
    actions,
    children,
}: {
    title: string;
    icon: typeof Users;
    actions?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
            <div className="mb-3 flex items-center gap-2">
                <Icon className="size-4 text-sky-400" />
                <h2 className="flex-1 font-display text-base font-semibold text-white">
                    {title}
                </h2>
                {actions}
            </div>
            {children}
        </section>
    );
}

/** «Гравець місяця»: переможець минулого місяця, лідери поточного й голос за учасника. */
function MvpCard({
    base,
    mvp,
    members,
    myUserId,
}: {
    base: string;
    mvp: Mvp;
    members: Member[];
    myUserId: number | null;
}) {
    const [pick, setPick] = useState<number | ''>(mvp.my_vote ?? '');
    const candidates = members.filter((m) => m.user && m.user.id !== myUserId);

    return (
        <Card title={tr('Гравець місяця')} icon={Trophy}>
            {mvp.winner ? (
                <div className="mb-4 flex items-center gap-3 rounded-2xl bg-amber-400/10 p-3">
                    <UserAvatar user={mvp.winner.user} size="md" />
                    <div className="min-w-0 flex-1">
                        <p className="text-xs text-amber-200">
                            {tr('Гравець місяця · {month}', {
                                month: new Date(
                                    `${mvp.winner.month}-01`,
                                ).toLocaleDateString(LOCALE, {
                                    month: 'long',
                                    year: 'numeric',
                                }),
                            })}
                        </p>
                        <p className="truncate font-semibold text-white">
                            {mvp.winner.user.name}
                        </p>
                    </div>
                    <span className="text-xs text-white/55">
                        {tr('{votes} голос.', { votes: mvp.winner.votes })}
                    </span>
                </div>
            ) : (
                <p className="mb-3 text-sm text-white/50">
                    {tr(
                        'Голосуйте за найкращого гравця клану — переможця оголосимо на початку наступного місяця.',
                    )}
                </p>
            )}
            {mvp.leaders.length > 0 && (
                <ol className="mb-3 space-y-1.5">
                    {mvp.leaders.map((l, i) => (
                        <li
                            key={l.user.id}
                            className="flex items-center gap-2.5 text-sm"
                        >
                            <span className="w-4 text-xs text-white/40">
                                {i + 1}
                            </span>
                            <UserAvatar user={l.user} size="xs" />
                            <span className="min-w-0 flex-1 truncate text-white/85">
                                {l.user.name}
                            </span>
                            <span className="text-xs text-white/55 tabular-nums">
                                {l.votes}
                            </span>
                        </li>
                    ))}
                </ol>
            )}
            <div className="flex gap-2">
                <select
                    value={pick}
                    onChange={(e) =>
                        setPick(e.target.value ? Number(e.target.value) : '')
                    }
                    className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 text-sm text-white [color-scheme:dark]"
                    aria-label={tr('Мій голос')}
                >
                    <option value="">{tr('Оберіть учасника')}</option>
                    {candidates.map((m) => (
                        <option key={m.user!.id} value={m.user!.id}>
                            {m.nickname || m.user!.name}
                        </option>
                    ))}
                </select>
                <button
                    type="button"
                    disabled={pick === '' || pick === mvp.my_vote}
                    onClick={() => post(`${base}/mvp`, { user_id: pick })}
                    className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                    {mvp.my_vote ? tr('Змінити голос') : tr('Голосувати')}
                </button>
            </div>
        </Card>
    );
}

const post = (url: string, data: Record<string, unknown> = {}) =>
    router.post(url, data as never, { preserveScroll: true });

function JoinForm({ base, questions }: { base: string; questions: string[] }) {
    const form = useForm({ note: '', answers: questions.map(() => '') });

    return (
        <form
            className="gc-solid w-full basis-full space-y-2 rounded-2xl p-3"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(`${base}/join`, { preserveScroll: true });
            }}
        >
            {questions.map((question, index) => (
                <label
                    key={`${index}-${question}`}
                    className="block text-xs text-white/55"
                >
                    {question}
                    <input
                        value={form.data.answers[index] ?? ''}
                        maxLength={300}
                        onChange={(event) => {
                            const next = [...form.data.answers];
                            next[index] = event.target.value;
                            form.setData('answers', next);
                        }}
                        className={cn(input, 'mt-1')}
                        required
                    />
                </label>
            ))}
            <input
                value={form.data.note}
                maxLength={500}
                onChange={(event) => form.setData('note', event.target.value)}
                placeholder={tr('Кілька слів про себе (необов’язково)')}
                className={input}
            />
            {form.errors.answers && (
                <p className="text-xs text-red-400">{form.errors.answers}</p>
            )}
            <button type="submit" disabled={form.processing} className={btn}>
                <UserPlus className="size-4" /> {tr('Подати заявку')}
            </button>
        </form>
    );
}

/** Сторінка клану: огляд, новини, заходи, внески, рейтинг, статут, учасники й налаштування — за увімкненими розділами. */
export default function ClanShow(props: Props) {
    const {
        clan,
        me,
        application,
        members,
        applications,
        news,
        events,
        contributions,
        rating,
        features,
    } = props;
    const can = me?.can ?? {};
    const base = `/clans/${clan.slug}`;
    const chatHub = useChatHub();
    const has = (f: string) => clan.features.includes(f);

    const collectionsOn = usePlugin('shared_collections');
    const tabs = [
        ['overview', tr('Огляд'), Swords, true],
        ['news', tr('Новини'), Newspaper, me && has('news')],
        ['events', tr('Заходи'), CalendarDays, me && has('events')],
        ['shifts', tr('Зміни'), CalendarClock, me && has('shifts')],
        ['treasury', tr('Внески'), Coins, me && has('treasury')],
        ['rating', tr('Рейтинг'), Trophy, me && has('rating')],
        ['league', tr('Ліга'), Medal, !!props.league],
        ['stats', tr('Статистика'), BarChart3, !!props.team_stats],
        ['raids', tr('Рейди'), Swords, !!props.raids],
        ['rules', tr('Статут'), ScrollText, has('rules') && clan.rules],
        ['collections', tr('Добірки'), BookMarked, !!me && collectionsOn],
        ['members', tr('Учасники'), Users, !!me],
        ['settings', tr('Налаштування'), Settings, can['settings.manage']],
        [
            'plus',
            clan.type === 'guild' ? tr('Гільдія+') : tr('Клан+'),
            Sparkles,
            !!props.plus_pack,
        ],
    ].filter((t) => t[3]) as [string, string, typeof Users, boolean][];
    // ?tab=… — відкрити потрібну вкладку за посиланням.
    const [open, setOpen] = useState<string | null>(() => {
        if (typeof window === 'undefined') return null;
        const q = new URLSearchParams(window.location.search).get('tab');
        return q && q !== 'overview' ? q : null;
    });
    const section = (tab: string) => (
        <>
            {tab === 'overview' && (
                <>
                    {/* Лобі-формат: огляд клану чи гільдії — мозаїка живих блоків (мітка у вирізі, порожнє не показуємо). */}
                    <div className="gc-bento gc-lobby-bento">
                        <LiveBlock
                            wide
                            badge={
                                clan.type === 'guild'
                                    ? tr('Гільдія')
                                    : tr('Клан')
                            }
                        >
                            <Card
                                title={
                                    clan.type === 'guild'
                                        ? tr('Про гільдію')
                                        : tr('Про клан')
                                }
                                icon={Swords}
                            >
                                <p className="text-sm whitespace-pre-line text-white/75">
                                    {formatText(clan.description) ||
                                        tr('Опису поки немає.')}
                                </p>
                                <p className="mt-3 text-xs text-white/45">
                                    {props.join_modes[clan.join_mode]}{' '}
                                    {tr('· засновник')}{' '}
                                    {clan.owner?.name ?? '—'}
                                    {clan.created_at &&
                                        tr(' · з {toLocaleDateString}', {
                                            toLocaleDateString: new Date(
                                                clan.created_at,
                                            ).toLocaleDateString(LOCALE),
                                        })}
                                </p>
                            </Card>
                        </LiveBlock>
                        {props.league?.entry && (
                            <LiveBlock
                                badge={
                                    props.league.matches.some((m) =>
                                        [
                                            'challenged',
                                            'reported',
                                            'disputed',
                                        ].includes(m.status),
                                    )
                                        ? tr('Матч ліги')
                                        : tr('Ліга')
                                }
                                tone={
                                    props.league.season.is_live
                                        ? 'live'
                                        : 'accent'
                                }
                            >
                                <Card
                                    title={props.league.season.title}
                                    icon={Medal}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setTab('league')}
                                        className="block w-full text-left"
                                    >
                                        <span className="font-display text-2xl font-semibold text-white tabular-nums">
                                            #{props.league.entry.place ?? '—'}
                                        </span>
                                        <span className="ml-2 text-sm text-white/60">
                                            {tr('рейтинг {rating}', {
                                                rating: props.league.entry
                                                    .rating,
                                            })}
                                        </span>
                                        <span className="mt-1 block text-xs text-white/45">
                                            {tr('В {w} · Н {d} · П {l}', {
                                                w: props.league.entry.wins,
                                                d: props.league.entry.draws,
                                                l: props.league.entry.losses,
                                            })}
                                        </span>
                                    </button>
                                </Card>
                            </LiveBlock>
                        )}
                        <LiveBlock badge={tr('Союзи')}>
                            <Card title={tr('Союз і матчі')} icon={Swords}>
                                {props.allies.length === 0 ? (
                                    <p className="text-sm text-white/45">
                                        {tr('Союзників ще немає.')}
                                    </p>
                                ) : (
                                    <div className="flex flex-wrap gap-2">
                                        {props.allies.map((ally) => (
                                            <Link
                                                key={ally.slug}
                                                href={`/clans/${ally.slug}`}
                                                className="rounded-chip bg-white/10 px-3 py-1 text-sm text-white"
                                            >
                                                {ally.name}
                                            </Link>
                                        ))}
                                    </div>
                                )}
                                {props.matches.length > 0 && (
                                    <ul className="mt-3 space-y-1 text-sm text-white/75">
                                        {props.matches.map((match) => (
                                            <li key={match.id}>
                                                {match.home} vs {match.away} ·{' '}
                                                {eventTime(match.starts_at)}
                                                {match.note
                                                    ? ` · ${match.note}`
                                                    : ''}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                                {me?.is_owner && (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        <form
                                            className="flex gap-2"
                                            onSubmit={(event) => {
                                                event.preventDefault();
                                                const data = new FormData(
                                                    event.currentTarget,
                                                );
                                                post(`${base}/allies`, {
                                                    tag: formText(data, 'tag'),
                                                });
                                                event.currentTarget.reset();
                                            }}
                                        >
                                            <input
                                                name="tag"
                                                placeholder={tr('Тег союзу')}
                                                className={cn(input, 'w-28')}
                                            />
                                            <button
                                                type="submit"
                                                className={ghost}
                                            >
                                                {tr('Союз')}
                                            </button>
                                        </form>
                                        <form
                                            className="flex flex-wrap gap-2"
                                            onSubmit={(event) => {
                                                event.preventDefault();
                                                const data = new FormData(
                                                    event.currentTarget,
                                                );
                                                post(`${base}/matches`, {
                                                    tag: formText(data, 'tag'),
                                                    starts_at: formText(
                                                        data,
                                                        'starts_at',
                                                    ),
                                                    note: formText(
                                                        data,
                                                        'note',
                                                    ),
                                                });
                                            }}
                                        >
                                            <input
                                                name="tag"
                                                placeholder={tr(
                                                    'Тег суперника',
                                                )}
                                                className={cn(input, 'w-28')}
                                            />
                                            <input
                                                name="starts_at"
                                                type="datetime-local"
                                                required
                                                className={cn(input, 'w-48')}
                                            />
                                            <input
                                                name="note"
                                                placeholder={tr('Нотатка')}
                                                className={cn(input, 'w-36')}
                                            />
                                            <button
                                                type="submit"
                                                className={ghost}
                                            >
                                                {tr('Матч')}
                                            </button>
                                        </form>
                                    </div>
                                )}
                                {props.alliance_requests.map((request) => (
                                    <button
                                        key={request.id}
                                        type="button"
                                        onClick={() =>
                                            post(
                                                `${base}/allies/${request.id}/accept`,
                                            )
                                        }
                                        className={cn(ghost, 'mt-2')}
                                    >
                                        {tr('Прийняти союз від {name}', {
                                            name: request.name,
                                        })}
                                    </button>
                                ))}
                            </Card>
                        </LiveBlock>
                        {me && has('news') && news.length > 0 && (
                            <LiveBlock badge={tr('Новини')}>
                                <Card
                                    title={tr('Останні новини')}
                                    icon={Newspaper}
                                >
                                    {news.slice(0, 3).map((n) => (
                                        <div
                                            key={n.id}
                                            className="py-2 last:border-0"
                                        >
                                            <p className="text-sm font-semibold text-white">
                                                {n.title}
                                            </p>
                                            <p className="line-clamp-2 text-sm text-white/60">
                                                {formatText(n.body)}
                                            </p>
                                        </div>
                                    ))}
                                </Card>
                            </LiveBlock>
                        )}
                        {me && has('events') && events.length > 0 && (
                            <LiveBlock badge={tr('Заходи')} tone="accent">
                                <Card
                                    title={tr('Найближчі заходи')}
                                    icon={CalendarDays}
                                >
                                    {events.slice(0, 3).map((e) => (
                                        <p
                                            key={e.id}
                                            className="py-1 text-sm text-white/75"
                                        >
                                            <span className="text-sky-400">
                                                {eventTime(e.starts_at)}
                                            </span>{' '}
                                            — {e.title} · {e.going_count}{' '}
                                            {tr('іде')}
                                        </p>
                                    ))}
                                </Card>
                            </LiveBlock>
                        )}
                    </div>
                    {!me && (
                        <p className="text-center text-sm text-white/45">
                            {tr(
                                'Новини, заходи, внески й голосові кімнати бачать лише учасники.',
                            )}
                        </p>
                    )}
                </>
            )}

            {tab === 'collections' && (
                <SharedCollectionsPanel scope="clan" id={clan.id} />
            )}
            {tab === 'news' && (
                <NewsTab base={base} news={news} canPost={!!can['news.post']} />
            )}
            {tab === 'events' && (
                <EventsTab
                    base={base}
                    events={events}
                    canManage={!!can['events.manage']}
                    bracket={clan.options?.bracket !== false}
                />
            )}
            {tab === 'shifts' && (
                <ShiftsTab
                    base={base}
                    shifts={props.shifts ?? []}
                    members={props.members}
                    canManage={!!can['shifts.manage']}
                    selfClaim={clan.options?.shifts_self_claim !== false}
                />
            )}
            {tab === 'treasury' && (
                <TreasuryTab
                    base={base}
                    clan={clan}
                    contributions={contributions}
                    canManage={!!can['treasury.manage']}
                />
            )}

            {tab === 'rating' && (
                <Card title={tr('Рейтинг учасників')} icon={Trophy}>
                    {rating.map((m, i) => (
                        <div
                            key={m.id}
                            className="flex items-center gap-3 py-1.5"
                        >
                            <span className="w-6 text-center text-sm font-bold text-white/60">
                                {i + 1}
                            </span>
                            {m.user && <UserAvatar user={m.user} size="sm" />}
                            <span className="min-w-0 flex-1 truncate text-sm text-white">
                                {m.nickname || m.user?.name}
                            </span>
                            <span className="text-xs text-white/55">
                                {m.events ?? 0} {tr('заходів')}
                            </span>
                            <span className="w-24 text-right text-sm text-amber-200">
                                {num(m.contributed)} {clan.currency}
                            </span>
                        </div>
                    ))}
                </Card>
            )}

            {tab === 'league' && props.league && (
                <ClanLeaguePanel clan={clan} league={props.league} />
            )}

            {tab === 'stats' && props.team_stats && (
                <ClanTeamStatsPanel slug={clan.slug} />
            )}

            {tab === 'raids' && props.raids && (
                <GuildRaidsPanel slug={clan.slug} />
            )}

            {tab === 'rules' && (
                <Card title={tr('Статут')} icon={ScrollText}>
                    <p className="text-sm whitespace-pre-line text-white/75">
                        {formatText(clan.rules)}
                    </p>
                </Card>
            )}

            {tab === 'members' && props.mvp && (
                <MvpCard
                    base={base}
                    mvp={props.mvp}
                    members={members}
                    myUserId={me?.user?.id ?? null}
                />
            )}
            {tab === 'members' && (
                <MembersTab
                    base={base}
                    me={me}
                    members={members}
                    applications={applications}
                    rankTitles={clan.rank_titles}
                />
            )}
            {tab === 'plus' && props.plus_pack && (
                <PackPlus
                    pack={props.plus_pack}
                    title={clan.type === 'guild' ? tr('Гільдія+') : tr('Клан+')}
                    icon={<Sparkles className="size-5" />}
                    input={{ clan_id: clan.id }}
                />
            )}
            {tab === 'settings' && props.settings && me?.is_owner && (
                <CommunityVerification
                    type={clan.type === 'guild' ? 'guild' : 'clan'}
                    id={clan.id}
                />
            )}
            {tab === 'settings' && props.settings && (
                <GroupBots type="clan" id={clan.id} />
            )}
            {tab === 'settings' && props.settings && (
                <SettingsTab
                    base={base}
                    clan={clan}
                    features={features}
                    joinModes={props.join_modes}
                    settings={props.settings}
                    permissions={props.permissions}
                    logs={props.logs}
                    isOwner={!!me?.is_owner}
                    myRank={me?.rank ?? 0}
                />
            )}
            {tab === 'settings' && props.settings && me?.is_owner && (
                <DeleteZone
                    title={
                        clan.type === 'guild'
                            ? tr('Видалення гільдії')
                            : tr('Видалення клану')
                    }
                    description={tr(
                        'Зникне для всіх учасників разом із новинами, подіями й скарбницею.',
                    )}
                    slug={clan.slug}
                    action={base}
                />
            )}
        </>
    );
    const setTab = (key: string) => setOpen(key === 'overview' ? null : key);
    const kind = clan.type === 'guild' ? tr('гільдії') : tr('клану');
    const next = events[0];
    const info: Record<string, Live> = {
        news: news.length
            ? { value: String(news.length), note: news[0].title }
            : { value: '—', note: tr('Новин ще немає') },
        events: next
            ? {
                  value: String(events.length),
                  note: `${eventTime(next.starts_at)} · ${next.title}`,
                  hot: true,
              }
            : { value: '—', note: tr('Заходів поки немає') },
        shifts: {
            value: String(props.shifts?.length ?? 0),
            note: tr('змін у графіку'),
        },
        treasury: {
            value: `${num(clan.treasury ?? 0)} ${clan.currency}`,
            note: tr('у скарбниці'),
        },
        rating: rating[0]
            ? {
                  value: '#1',
                  note: rating[0].nickname || rating[0].user?.name || '',
              }
            : { value: '—', note: tr('Рейтинг учасників') },
        league: props.league?.entry
            ? {
                  value: `#${props.league.entry.place ?? '—'}`,
                  note: props.league.season.title,
                  hot: props.league.season.is_live,
              }
            : { value: '—', note: props.league?.season.title ?? '' },
        rules: { value: '—', note: tr('Правила й устрій') },
        members: applications.length
            ? {
                  value: String(applications.length),
                  note: tr('заявок чекають'),
                  hot: true,
              }
            : {
                  value: String(clan.members_count),
                  note: tr('у складі'),
              },
        settings: { value: '—', note: tr('Ранги, функції, бот') },
        plus: {
            value: props.plus_pack?.active ? tr('Активно') : '—',
            note: tr('Більше учасників і функцій'),
        },
        chat: { value: '—', note: tr('Розмова всього {kind}', { kind }) },
        voice: { value: '—', note: tr('Голосові кімнати {kind}', { kind }) },
        listen: { value: '—', note: tr('Музика разом у кімнаті') },
    };
    const art: Record<string, string> = {
        treasury: 'bank',
        rules: 'charter',
    };
    const live: [string, string, LucideIcon, ReactNode][] = [];
    if (me && clan.conversation_id) {
        live.push([
            'chat',
            tr('Чат'),
            MessageCircle,
            <a
                key="chat"
                href={chatHub ? `/hub/${clan.type}-${clan.id}` : `${base}/chat`}
                className={btn}
            >
                <MessageCircle className="size-4" /> {tr('Відкрити чат')}
            </a>,
        ]);
    }
    if (me && has('voice')) {
        live.push([
            'voice',
            tr('Голос'),
            Mic,
            <VoiceRooms
                key="voice"
                owner={{ type: 'clan', id: clan.id }}
                label={clan.display_name}
                href={base}
            />,
        ]);
    }
    if (me && clan.options?.listen !== false) {
        live.push([
            'listen',
            tr('Слухати разом'),
            Headphones,
            <ListenRoomButton key="listen" group="clan" id={clan.id} />,
        ]);
    }
    const cards: SectionTab<string>[] = [
        ...live.map(([key, label, icon, content]) => ({
            section: key,
            label,
            href: base,
            icon,
            info: info[key],
            wide: key !== 'listen',
            content,
        })),
        ...tabs
            .filter(([key]) => key !== 'overview')
            .map(([key, label, icon]) => ({
                section: key,
                label,
                href: `${base}?tab=${key}`,
                icon,
                art: art[key],
                info: info[key],
                wide: ['news', 'events', 'shifts', 'members'].includes(key),
                content: <div className="space-y-4">{section(key)}</div>,
            })),
    ];

    return (
        <>
            <Head title={clan.display_name} />
            <div className="gc-solid mb-4 flex flex-wrap items-center gap-4 rounded-2xl p-3.5 sm:p-4">
                <ClanLogo clan={clan} size="lg" />
                <div className="min-w-0 flex-1">
                    <h1 className="truncate font-display text-xl font-semibold text-white sm:text-2xl">
                        {clan.display_name}
                    </h1>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/55">
                        <span className="font-mono text-sky-400">
                            [{clan.tag}]
                        </span>
                        {clan.game && (
                            <Link
                                href={`/games/${clan.game.slug}`}
                                className="hover:text-white"
                            >
                                {clan.game.name}
                            </Link>
                        )}
                        <span className="inline-flex items-center gap-1">
                            <Users className="size-4" /> {clan.members_count}
                        </span>
                        {clan.treasury !== null && (
                            <span className="inline-flex items-center gap-1 text-amber-200">
                                <Coins className="size-4" />{' '}
                                {num(clan.treasury)} {clan.currency}
                            </span>
                        )}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    {!me && clan.conversation_id && (
                        <a
                            href={
                                chatHub
                                    ? `/hub/${clan.type}-${clan.id}`
                                    : `${base}/chat`
                            }
                            className={ghost}
                        >
                            <MessageCircle className="size-4" /> {tr('Чат')}
                        </a>
                    )}
                    {props.follow && (
                        <button
                            type="button"
                            aria-pressed={props.follow.on}
                            onClick={() => post(`${base}/follow`)}
                            className={props.follow.on ? ghost : btn}
                        >
                            {props.follow.on ? (
                                <BellOff className="size-4" />
                            ) : (
                                <Bell className="size-4" />
                            )}
                            {props.follow.on
                                ? tr('Ви стежите · {n}', {
                                      n: props.follow.count,
                                  })
                                : tr('Стежити')}
                        </button>
                    )}
                    {me?.can['members.manage'] && (
                        <InviteLinkButton
                            url={`${base}/invite-link`}
                            className={ghost}
                        />
                    )}
                    {!me &&
                    !application &&
                    clan.is_recruiting &&
                    clan.questions.length > 0 &&
                    clan.join_mode !== 'open' ? (
                        <JoinForm base={base} questions={clan.questions} />
                    ) : (
                        !me &&
                        !application &&
                        clan.is_recruiting && (
                            <button
                                type="button"
                                onClick={() =>
                                    post(`${base}/join`, { note: '' })
                                }
                                className={btn}
                            >
                                <UserPlus className="size-4" />{' '}
                                {clan.join_mode === 'open'
                                    ? tr('Вступити')
                                    : tr('Подати заявку')}
                            </button>
                        )
                    )}
                    {application && (
                        <button
                            type="button"
                            onClick={() => post(`${base}/leave`)}
                            className={ghost}
                        >
                            {tr('Заявка на розгляді · відкликати')}
                        </button>
                    )}
                    {me && !me.is_owner && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(tr('Вийти з клану?')) &&
                                post(`${base}/leave`)
                            }
                            className={ghost}
                        >
                            <LogOut className="size-4" /> {tr('Вийти')}
                        </button>
                    )}
                    {props.can_staff_delete && (
                        <button
                            type="button"
                            onClick={() => {
                                const reason = prompt(
                                    tr(
                                        'Видалити «{name}» як персонал? Вкажіть причину (піде в журнал).',
                                        { name: clan.name },
                                    ),
                                );
                                if (reason === null) return;
                                router.delete(`/admin/clans/${clan.id}`, {
                                    data: { reason, from_page: true },
                                });
                            }}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-red-500/15 px-3.5 text-sm font-semibold text-red-400 transition hover:bg-red-500/25"
                        >
                            <Trash2 className="size-4" /> {tr('Видалити клан')}
                        </button>
                    )}
                </div>
            </div>

            {/* Розділи — ті самі картки-картинки, що й у сім’ї: розкриваються просто тут. */}
            {cards.length > 0 && (
                <SectionTiles
                    tabs={cards}
                    active={open}
                    open={open}
                    onToggle={setOpen}
                />
            )}
            {!open && (
                <div className="mt-4 space-y-4">{section('overview')}</div>
            )}
            <div className="mx-auto mt-4 w-full max-w-5xl">
                <Discussions subject={{ type: 'clan', id: clan.id }} />
            </div>
        </>
    );
}

function NewsTab({
    base,
    news,
    canPost,
}: {
    base: string;
    news: Props['news'];
    canPost: boolean;
}) {
    const form = useForm({ title: '', body: '', is_pinned: false });

    return (
        <>
            {canPost && (
                <Card title={tr('Нова новина')} icon={Newspaper}>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            form.post(`${base}/news`, {
                                preserveScroll: true,
                                onSuccess: () => form.reset(),
                            });
                        }}
                        className="space-y-2"
                    >
                        <input
                            value={form.data.title}
                            maxLength={120}
                            onChange={(e) =>
                                form.setData('title', e.target.value)
                            }
                            placeholder={tr('Заголовок')}
                            className={input}
                        />
                        <textarea
                            value={form.data.body}
                            rows={4}
                            maxLength={5000}
                            onChange={(e) =>
                                form.setData('body', e.target.value)
                            }
                            placeholder={tr('Текст новини')}
                            className={area}
                        />
                        <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-2 text-sm text-white/70">
                                <input
                                    type="checkbox"
                                    checked={form.data.is_pinned}
                                    onChange={(e) =>
                                        form.setData(
                                            'is_pinned',
                                            e.target.checked,
                                        )
                                    }
                                />{' '}
                                {tr('Закріпити')}
                            </label>
                            <button
                                type="submit"
                                disabled={form.processing}
                                className={cn(btn, 'ml-auto')}
                            >
                                {tr('Опублікувати')}
                            </button>
                        </div>
                    </form>
                </Card>
            )}
            {news.length === 0 && (
                <p className="text-center text-sm text-white/45">
                    {tr('Новин ще немає.')}
                </p>
            )}
            {news.map((n) => (
                <article key={n.id} className="gc-solid rounded-2xl p-4">
                    <div className="mb-1 flex items-center gap-2">
                        {n.is_pinned && (
                            <Pin className="size-4 text-amber-300" />
                        )}
                        <h3 className="flex-1 font-semibold text-white">
                            {n.title}
                        </h3>
                        {(n.mine || canPost) && (
                            <button
                                type="button"
                                onClick={() =>
                                    confirm(tr('Видалити новину?')) &&
                                    router.delete(`${base}/news/${n.id}`, {
                                        preserveScroll: true,
                                    })
                                }
                                className="text-white/40 hover:text-red-400"
                                aria-label={tr('Видалити')}
                            >
                                <Trash2 className="size-4" />
                            </button>
                        )}
                    </div>
                    <p className="text-sm whitespace-pre-line text-white/75">
                        {formatText(n.body)}
                    </p>
                    <p className="mt-2 text-xs text-white/40">
                        {n.user?.name} · {timeAgo(n.created_at)}
                    </p>
                </article>
            ))}
        </>
    );
}

function EventsTab({
    base,
    events,
    canManage,
    bracket,
}: {
    base: string;
    events: Props['events'];
    canManage: boolean;
    bracket: boolean;
}) {
    const form = useForm({
        title: '',
        description: '',
        starts_at: '',
        weekly: false,
        cover: null as File | null,
    });

    return (
        <>
            {canManage && (
                <Card title={tr('Новий захід')} icon={CalendarDays}>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            form.post(`${base}/events`, {
                                preserveScroll: true,
                                onSuccess: () => form.reset(),
                            });
                        }}
                        className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_220px]"
                    >
                        <input
                            value={form.data.title}
                            maxLength={120}
                            onChange={(e) =>
                                form.setData('title', e.target.value)
                            }
                            placeholder={tr('Рейд, турнір, збір…')}
                            className={input}
                        />
                        <input
                            type="datetime-local"
                            value={form.data.starts_at}
                            onChange={(e) =>
                                form.setData('starts_at', e.target.value)
                            }
                            className={input}
                        />
                        <textarea
                            value={form.data.description}
                            rows={2}
                            maxLength={1000}
                            onChange={(e) =>
                                form.setData('description', e.target.value)
                            }
                            placeholder={tr('Деталі (необов’язково)')}
                            className={cn(area, 'sm:col-span-2')}
                        />
                        {form.errors.starts_at && (
                            <p className="text-xs text-red-400 sm:col-span-2">
                                {form.errors.starts_at}
                            </p>
                        )}
                        <label className="flex flex-col gap-1 text-xs text-white/50 sm:col-span-2">
                            {tr('Обкладинка (необов’язково)')}
                            <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                    form.setData(
                                        'cover',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                                className={cn(input, 'py-2')}
                            />
                            {form.errors.cover && (
                                <span className="text-red-400">
                                    {form.errors.cover}
                                </span>
                            )}
                        </label>
                        <label className="flex items-center gap-2 text-sm text-white/70 sm:col-span-2">
                            <input
                                type="checkbox"
                                checked={form.data.weekly}
                                onChange={(e) =>
                                    form.setData('weekly', e.target.checked)
                                }
                            />
                            {tr('Щотижня')}
                        </label>
                        <button
                            type="submit"
                            disabled={form.processing}
                            className={cn(btn, 'sm:col-span-2')}
                        >
                            {tr('Створити захід')}
                        </button>
                    </form>
                </Card>
            )}
            {events.length === 0 && (
                <p className="text-center text-sm text-white/45">
                    {tr('Найближчих заходів немає.')}
                </p>
            )}
            {events.map((e) => (
                <article
                    key={e.id}
                    className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-4"
                >
                    {e.cover_url && (
                        <img
                            loading="lazy"
                            decoding="async"
                            src={e.cover_url}
                            alt=""
                            className="aspect-[3/1] w-full rounded-2xl object-cover"
                        />
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="text-xs text-sky-400">
                            {eventTime(e.starts_at)}
                        </p>
                        <h3 className="font-semibold text-white">{e.title}</h3>
                        {e.description && (
                            <p className="text-sm text-white/60">
                                {formatText(e.description)}
                            </p>
                        )}
                        <p className="mt-1 text-xs text-white/45">
                            {tr('Іде:')} {e.going_count}
                            {e.repeat === 'weekly' ? ` · ${tr('Щотижня')}` : ''}
                        </p>
                        {bracket &&
                            e.bracket &&
                            e.bracket.teams?.some((t) => t.trim() !== '') && (
                                <LiveBracket
                                    url={`${base}/events/${e.id}/bracket`}
                                    initial={e.bracket as BracketData}
                                    startsAt={e.starts_at}
                                />
                            )}
                        {canManage && bracket && (
                            <BracketForm base={base} event={e} />
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => post(`${base}/events/${e.id}/rsvp`)}
                        className={e.going ? btn : ghost}
                    >
                        {e.going ? (
                            <>
                                <Check className="size-4" /> {tr('Іду')}
                            </>
                        ) : (
                            tr('Піду')
                        )}
                    </button>
                    <a
                        href={e.ics_url}
                        className={ghost}
                        title={tr('Додати в календар телефона')}
                    >
                        <Download className="size-4" />
                        <span className="sr-only">{tr('У календар')}</span>
                    </a>
                    {canManage && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(tr('Видалити захід?')) &&
                                router.delete(`${base}/events/${e.id}`, {
                                    preserveScroll: true,
                                })
                            }
                            className="text-white/40 hover:text-red-400"
                            aria-label={tr('Видалити')}
                        >
                            <Trash2 className="size-4" />
                        </button>
                    )}
                </article>
            ))}
        </>
    );
}

function TreasuryTab({
    base,
    clan,
    contributions,
    canManage,
}: {
    base: string;
    clan: Props['clan'];
    contributions: Props['contributions'];
    canManage: boolean;
}) {
    const give = useForm({ amount: '', comment: '' });
    const spend = useForm({ amount: '', comment: '' });
    const label = {
        pending: tr('очікує'),
        approved: '',
        rejected: tr('відхилено'),
    } as const;

    return (
        <>
            <Card
                title={tr('Скарбниця: {num} {currency}', {
                    num: num(clan.treasury ?? 0),
                    currency: clan.currency,
                })}
                icon={Coins}
            >
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        give.post(`${base}/contributions`, {
                            preserveScroll: true,
                            onSuccess: () => give.reset(),
                        });
                    }}
                    className="flex flex-wrap gap-2"
                >
                    <input
                        type="number"
                        min={1}
                        value={give.data.amount}
                        onChange={(e) => give.setData('amount', e.target.value)}
                        placeholder={tr('Сума, {currency}', {
                            currency: clan.currency,
                        })}
                        className={cn(input, 'w-40')}
                    />
                    <input
                        value={give.data.comment}
                        maxLength={200}
                        onChange={(e) =>
                            give.setData('comment', e.target.value)
                        }
                        placeholder={tr('Коментар')}
                        className={cn(input, 'min-w-[160px] flex-1')}
                    />
                    <button
                        type="submit"
                        disabled={give.processing}
                        className={btn}
                    >
                        {tr('Зробити внесок')}
                    </button>
                </form>
                <p className="mt-2 text-xs text-white/45">
                    {tr('Внесок зараховується після підтвердження скарбником.')}
                </p>
                {canManage && (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            spend.post(`${base}/spend`, {
                                preserveScroll: true,
                                onSuccess: () => spend.reset(),
                            });
                        }}
                        className="mt-4 flex flex-wrap gap-2 pt-4"
                    >
                        <input
                            type="number"
                            min={1}
                            value={spend.data.amount}
                            onChange={(e) =>
                                spend.setData('amount', e.target.value)
                            }
                            placeholder={tr('Витрата')}
                            className={cn(input, 'w-40')}
                        />
                        <input
                            value={spend.data.comment}
                            maxLength={200}
                            onChange={(e) =>
                                spend.setData('comment', e.target.value)
                            }
                            placeholder={tr('На що')}
                            className={cn(input, 'min-w-[160px] flex-1')}
                        />
                        <button
                            type="submit"
                            disabled={spend.processing}
                            className={ghost}
                        >
                            {tr('Записати витрату')}
                        </button>
                        {spend.errors.amount && (
                            <p className="w-full text-xs text-red-400">
                                {spend.errors.amount}
                            </p>
                        )}
                    </form>
                )}
            </Card>
            <Card title={tr('Історія')} icon={Coins}>
                {contributions.length === 0 && (
                    <p className="text-sm text-white/45">
                        {tr('Ще немає операцій.')}
                    </p>
                )}
                {contributions.map((c) => (
                    <div
                        key={c.id}
                        className="flex flex-wrap items-center gap-3 py-2 last:border-0"
                    >
                        {c.user && <UserAvatar user={c.user} size="xs" />}
                        <span className="min-w-0 flex-1 text-sm text-white/75">
                            {c.user?.name}{' '}
                            {c.comment && (
                                <span className="text-white/45">
                                    · {formatText(c.comment)}
                                </span>
                            )}
                        </span>
                        <span
                            className={cn(
                                'text-sm font-semibold',
                                c.amount < 0
                                    ? 'text-red-400'
                                    : 'text-emerald-300',
                            )}
                        >
                            {c.amount > 0 ? '+' : ''}
                            {num(c.amount)}
                        </span>
                        {c.status !== 'approved' && (
                            <span className="text-xs text-white/45">
                                {label[c.status]}
                            </span>
                        )}
                        {canManage && c.status === 'pending' && (
                            <span className="flex gap-1">
                                <button
                                    type="button"
                                    onClick={() =>
                                        post(`${base}/contributions/${c.id}`, {
                                            approve: true,
                                        })
                                    }
                                    className="rounded-lg bg-emerald-500/20 p-1.5 text-emerald-200"
                                    aria-label={tr('Підтвердити')}
                                >
                                    <Check className="size-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        post(`${base}/contributions/${c.id}`, {
                                            approve: false,
                                        })
                                    }
                                    className="rounded-lg bg-red-500/15 p-1.5 text-red-400"
                                    aria-label={tr('Відхилити')}
                                >
                                    <X className="size-4" />
                                </button>
                            </span>
                        )}
                    </div>
                ))}
            </Card>
        </>
    );
}

function MembersTab({
    base,
    me,
    members,
    applications,
    rankTitles,
}: {
    base: string;
    me: Props['me'];
    members: Member[];
    applications: Member[];
    rankTitles: Record<number, string>;
}) {
    const manage = !!me?.can['members.manage'];
    const act = (m: Member, action: string, rank?: number) =>
        post(`${base}/members/${m.id}`, { action, ...(rank ? { rank } : {}) });

    return (
        <>
            {manage && applications.length > 0 && (
                <Card
                    title={tr('Заявки ({length})', {
                        length: applications.length,
                    })}
                    icon={UserPlus}
                >
                    {applications.map((m) => (
                        <div
                            key={m.id}
                            className="flex flex-wrap items-center gap-3 py-2"
                        >
                            {m.user && <UserAvatar user={m.user} size="sm" />}
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm text-white">
                                    {m.user?.name}
                                </span>
                                {m.note && (
                                    <span className="block text-xs text-white/50">
                                        {formatText(m.note)}
                                    </span>
                                )}
                                {m.answers && m.answers.length > 0 && (
                                    <span className="block text-xs text-white/45">
                                        {m.answers.join(' · ')}
                                    </span>
                                )}
                            </span>
                            <button
                                type="button"
                                onClick={() => act(m, 'accept')}
                                className={btn}
                            >
                                {tr('Прийняти')}
                            </button>
                            <button
                                type="button"
                                onClick={() => act(m, 'decline')}
                                className={ghost}
                            >
                                {tr('Відхилити')}
                            </button>
                        </div>
                    ))}
                </Card>
            )}
            <Card
                title={tr('Склад ({length})', { length: members.length })}
                icon={Users}
            >
                {members.map((m) => {
                    const canTouch =
                        manage &&
                        !m.is_owner &&
                        me &&
                        m.id !== me.id &&
                        (me.is_owner || me.rank > m.rank);

                    return (
                        <div
                            key={m.id}
                            className="flex flex-wrap items-center gap-3 py-2 last:border-0"
                        >
                            {m.user && <UserAvatar user={m.user} size="sm" />}
                            <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5 text-sm text-white">
                                    {m.nickname || m.user?.name}{' '}
                                    {m.is_owner && (
                                        <Crown className="size-3.5 text-amber-300" />
                                    )}
                                </span>
                                <span className="block text-xs text-white/50">
                                    {m.rank_title}
                                    {m.away && ` · ${tr('давно не заходив')}`}
                                </span>
                            </span>
                            {manage && m.away && me && m.id !== me.id && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        router.post(
                                            `${base}/members/${m.id}/nudge`,
                                            {},
                                            { preserveScroll: true },
                                        )
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-300/10 px-3 text-xs font-medium text-amber-100 hover:bg-amber-300/20"
                                >
                                    <BellRing className="size-3.5" />
                                    {tr('Нагадати')}
                                </button>
                            )}
                            {canTouch && (
                                <>
                                    <select
                                        value={m.rank}
                                        onChange={(e) =>
                                            act(
                                                m,
                                                'rank',
                                                Number(e.target.value),
                                            )
                                        }
                                        className="input-glass h-9 rounded-lg px-2 text-xs text-white"
                                        aria-label={tr('Ранг')}
                                    >
                                        {[1, 2, 3, 4]
                                            .filter(
                                                (r) =>
                                                    me.is_owner || r < me.rank,
                                            )
                                            .map((r) => (
                                                <option key={r} value={r}>
                                                    {rankTitles[r]}
                                                </option>
                                            ))}
                                    </select>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            confirm(
                                                tr('Виключити {name}?', {
                                                    name: m.user?.name,
                                                }),
                                            ) && act(m, 'kick')
                                        }
                                        className="text-xs text-red-400 hover:underline"
                                    >
                                        {tr('Виключити')}
                                    </button>
                                </>
                            )}
                            {me?.is_owner && !m.is_owner && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        confirm(
                                            tr('Передати лідерство {name}?', {
                                                name: m.user?.name,
                                            }),
                                        ) && act(m, 'transfer')
                                    }
                                    className="text-xs text-amber-200 hover:underline"
                                >
                                    {tr('Зробити лідером')}
                                </button>
                            )}
                        </div>
                    );
                })}
            </Card>
        </>
    );
}

function SettingsTab({
    base,
    clan,
    features,
    joinModes,
    settings,
    permissions,
    logs,
    isOwner,
    myRank,
}: {
    base: string;
    clan: Props['clan'];
    features: Props['features'];
    joinModes: Record<string, string>;
    settings: NonNullable<Props['settings']>;
    permissions: Props['permissions'];
    logs: Props['logs'];
    isOwner: boolean;
    myRank: number;
}) {
    const form = useForm({
        ...settings,
        description: settings.description ?? '',
        rules: settings.rules ?? '',
        questions: [0, 1, 2].map((index) => settings.questions?.[index] ?? ''),
        features: clan.features,
        rank_titles: [1, 2, 3, 4, 5].map((r) => clan.rank_titles[r] ?? ''),
        permissions: permissions?.matrix ?? {},
        settings: { ...clan.options } as Record<string, boolean | number>,
        logo: null as File | null,
    });
    const opt = (key: string, value: boolean | number) =>
        form.setData('settings', { ...form.data.settings, [key]: value });
    const save = () =>
        form.post(`${base}/settings`, {
            preserveScroll: true,
            forceFormData: true,
        });
    const toggleFeature = (key: string) =>
        form.setData(
            'features',
            form.data.features.includes(key)
                ? form.data.features.filter((f) => f !== key)
                : [...form.data.features, key],
        );
    const togglePerm = (perm: string, rank: number) => {
        const current = form.data.permissions[perm] ?? [];
        form.setData('permissions', {
            ...form.data.permissions,
            [perm]: current.includes(rank)
                ? current.filter((r) => r !== rank)
                : [...current, rank],
        });
    };

    return (
        <form
            onSubmit={(e) => {
                e.preventDefault();
                save();
            }}
            className="space-y-4"
        >
            <SettingsNav
                items={[
                    { id: 'clan-main', label: tr('Основне'), icon: Settings },
                    {
                        id: 'clan-sections',
                        label: tr('Розділи'),
                        icon: LayoutGrid,
                    },
                    {
                        id: 'clan-functions',
                        label: tr('Функції'),
                        icon: SlidersHorizontal,
                    },
                    {
                        id: 'clan-ranks',
                        label: tr('Ранги й права'),
                        icon: Crown,
                    },
                    ...(logs.length > 0
                        ? [
                              {
                                  id: 'clan-log',
                                  label: tr('Журнал'),
                                  icon: ScrollText,
                              },
                          ]
                        : []),
                ]}
            />
            <SettingsAnchor id="clan-main">
                <Card title={tr('Основне')} icon={Settings}>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px_160px]">
                        <input
                            value={form.data.name}
                            maxLength={60}
                            onChange={(e) =>
                                form.setData('name', e.target.value)
                            }
                            className={input}
                            aria-label={tr('Назва')}
                        />
                        <input
                            value={form.data.tag}
                            maxLength={6}
                            onChange={(e) =>
                                form.setData(
                                    'tag',
                                    e.target.value.toUpperCase(),
                                )
                            }
                            className={input}
                            aria-label={tr('Тег')}
                        />
                        <input
                            value={form.data.currency}
                            maxLength={24}
                            onChange={(e) =>
                                form.setData('currency', e.target.value)
                            }
                            className={input}
                            aria-label={tr('Валюта внесків')}
                            placeholder={tr('Валюта внесків')}
                        />
                    </div>
                    <textarea
                        value={form.data.description}
                        rows={3}
                        maxLength={1000}
                        onChange={(e) =>
                            form.setData('description', e.target.value)
                        }
                        placeholder={tr('Опис')}
                        className={cn(area, 'mt-2')}
                    />
                    <div className="mt-2">
                        <FamilyAiHelper<{ text: string }>
                            url={`/clans/${clan.slug}/ai/rules`}
                            field="brief"
                            multiline
                            label={tr('Статут від помічника')}
                            placeholder={tr(
                                'Що важливо: вступ, події, внески, поведінка… Помічник врахує опис і ранги.',
                            )}
                            button={tr('Написати')}
                            onResult={(r) => form.setData('rules', r.text)}
                        />
                    </div>
                    <textarea
                        value={form.data.rules}
                        rows={4}
                        maxLength={10000}
                        onChange={(e) => form.setData('rules', e.target.value)}
                        placeholder={tr('Статут (розділ «Статут»)')}
                        className={cn(area, 'mt-2')}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        {Object.entries(joinModes).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => form.setData('join_mode', key)}
                                className={cn(
                                    'rounded-xl px-3 py-1.5 text-sm',
                                    form.data.join_mode === key
                                        ? 'bg-sky-500 text-white'
                                        : 'gc-solid-2 text-white/65',
                                )}
                            >
                                {label}
                            </button>
                        ))}
                        <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm text-white/70">
                            {tr('Логотип')}
                            <input
                                type="file"
                                accept="image/*"
                                className="text-xs"
                                onChange={(e) =>
                                    form.setData(
                                        'logo',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                            />
                        </label>
                    </div>
                    <div className="mt-3 space-y-2">
                        <p className="text-xs text-white/45">
                            {tr('Питання в заявці')}
                        </p>
                        {[0, 1, 2].map((index) => (
                            <input
                                key={index}
                                value={form.data.questions[index] ?? ''}
                                maxLength={80}
                                onChange={(e) => {
                                    const next = [...form.data.questions];
                                    next[index] = e.target.value;
                                    form.setData('questions', next);
                                }}
                                placeholder={tr('Питання {n}', {
                                    n: index + 1,
                                })}
                                className={input}
                                aria-label={tr('Питання {n}', { n: index + 1 })}
                            />
                        ))}
                    </div>
                </Card>
            </SettingsAnchor>

            <SettingsAnchor id="clan-sections">
                <Card title={tr('Розділи')} icon={LayoutGrid}>
                    <p className="mb-3 text-xs text-white/45">
                        {tr(
                            'Вимкнений розділ зникає з вкладок для всіх учасників. Дані зберігаються — увімкніть, і все повернеться.',
                        )}
                    </p>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {Object.entries(features).map(([key, f]) => (
                            <FeatureTile
                                key={key}
                                icon={FEATURE_ICONS[key] ?? LayoutGrid}
                                label={f.label}
                                text={f.text}
                                on={form.data.features.includes(key)}
                                onChange={() => toggleFeature(key)}
                            />
                        ))}
                    </div>
                </Card>
            </SettingsAnchor>

            <SettingsAnchor id="clan-functions">
                <Card title={tr('Функції')} icon={SlidersHorizontal}>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        <FeatureTile
                            icon={Crown}
                            label={tr('Гравець місяця')}
                            text={tr(
                                'Учасники голосують, переможця оголошуємо 1-го числа',
                            )}
                            on={form.data.settings.mvp !== false}
                            onChange={(v) => opt('mvp', v)}
                        />
                        <FeatureTile
                            icon={Trophy}
                            label={tr('Турнірна сітка')}
                            text={tr('Жива сітка на 4 команди в заходах клану')}
                            on={form.data.settings.bracket !== false}
                            onChange={(v) => opt('bracket', v)}
                        />
                        <FeatureTile
                            icon={BellRing}
                            label={tr('Нагадування неактивним')}
                            text={tr(
                                'Кнопка «Нагадати» біля тих, хто не заходив 2 тижні',
                            )}
                            on={form.data.settings.nudge !== false}
                            onChange={(v) => opt('nudge', v)}
                        />
                        <FeatureTile
                            icon={Headphones}
                            label={tr('Слухати разом')}
                            text={tr(
                                'Спільна музична кімната на сторінці клану',
                            )}
                            on={form.data.settings.listen !== false}
                            onChange={(v) => opt('listen', v)}
                        />
                    </div>
                    {form.data.features.includes('shifts') && (
                        <div className="mt-4 space-y-2">
                            <p className="text-xs font-semibold text-white/55">
                                {tr('Зміни')}
                            </p>
                            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                <FeatureTile
                                    icon={Hand}
                                    label={tr('Самі беруть вільні зміни')}
                                    text={tr(
                                        'Вимкніть, щоб зміни призначало лише керівництво',
                                    )}
                                    on={
                                        form.data.settings.shifts_self_claim !==
                                        false
                                    }
                                    onChange={(v) =>
                                        opt('shifts_self_claim', v)
                                    }
                                />
                                <FeatureTile
                                    icon={BellRing}
                                    label={tr('Нагадування про зміну')}
                                    text={tr('Сповіщення за годину до початку')}
                                    on={
                                        form.data.settings.shifts_remind !==
                                        false
                                    }
                                    onChange={(v) => opt('shifts_remind', v)}
                                />
                            </div>
                            <label className="gc-solid-2 flex items-center justify-between gap-3 rounded-2xl p-3 text-sm text-white/70">
                                {tr(
                                    'Ліміт змін на людину за тиждень (0 — без ліміту)',
                                )}
                                <input
                                    type="number"
                                    min={0}
                                    max={21}
                                    value={Number(
                                        form.data.settings.shifts_week_limit ??
                                            0,
                                    )}
                                    onChange={(e) =>
                                        opt(
                                            'shifts_week_limit',
                                            Math.max(
                                                0,
                                                Math.min(
                                                    21,
                                                    Number(e.target.value) || 0,
                                                ),
                                            ),
                                        )
                                    }
                                    className={cn(
                                        input,
                                        'h-9 w-20 text-center',
                                    )}
                                />
                            </label>
                        </div>
                    )}
                </Card>
            </SettingsAnchor>

            <SettingsAnchor id="clan-ranks">
                <Card title={tr('Ранги й права')} icon={Crown}>
                    <div className="mb-3">
                        <FamilyAiHelper<{ ranks: Record<string, string> }>
                            url={`/clans/${clan.slug}/ai/ranks`}
                            field="style"
                            label={tr('Назви рангів у вашому стилі')}
                            placeholder={tr(
                                'Напр.: лицарський орден, космічний флот, піратська команда',
                            )}
                            button={tr('Придумати')}
                            onResult={(r) =>
                                form.setData(
                                    'rank_titles',
                                    form.data.rank_titles.map(
                                        (t, i) => r.ranks[String(i + 1)] ?? t,
                                    ),
                                )
                            }
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                        {form.data.rank_titles.map((t, i) => (
                            <label key={i}>
                                <span className="mb-1 block text-xs text-white/45">
                                    {tr('Ранг')} {i + 1}
                                </span>
                                <input
                                    value={t}
                                    maxLength={24}
                                    onChange={(e) =>
                                        form.setData(
                                            'rank_titles',
                                            form.data.rank_titles.map((x, j) =>
                                                j === i ? e.target.value : x,
                                            ),
                                        )
                                    }
                                    className={cn(input, 'h-9 text-xs')}
                                />
                            </label>
                        ))}
                    </div>
                    {permissions && (
                        <div className="mt-4 overflow-x-auto">
                            <table className="w-full min-w-[480px] text-xs">
                                <thead>
                                    <tr className="text-white/40">
                                        <th className="py-2 text-left font-medium">
                                            {tr('Право')}
                                        </th>
                                        {[1, 2, 3, 4].map((r) => (
                                            <th
                                                key={r}
                                                className="w-9 py-2 font-medium"
                                            >
                                                {r}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {Object.entries(permissions.labels).map(
                                        ([perm, label]) => (
                                            <tr key={perm} className=" ">
                                                <td className="py-2 pr-2 text-white/70">
                                                    {label}
                                                </td>
                                                {[1, 2, 3, 4].map((r) => {
                                                    const on = (
                                                        form.data.permissions[
                                                            perm
                                                        ] ?? []
                                                    ).includes(r);
                                                    const locked =
                                                        !isOwner && r >= myRank;

                                                    return (
                                                        <td
                                                            key={r}
                                                            className="text-center"
                                                        >
                                                            <button
                                                                type="button"
                                                                disabled={
                                                                    locked
                                                                }
                                                                onClick={() =>
                                                                    togglePerm(
                                                                        perm,
                                                                        r,
                                                                    )
                                                                }
                                                                className={cn(
                                                                    'size-6 rounded-md disabled:opacity-30',
                                                                    on
                                                                        ? 'bg-sky-500 text-white'
                                                                        : 'gc-solid-2',
                                                                )}
                                                                aria-label={tr(
                                                                    '{label}: ранг {r}',
                                                                    {
                                                                        label,
                                                                        r,
                                                                    },
                                                                )}
                                                            >
                                                                {on && (
                                                                    <Check className="mx-auto size-3.5" />
                                                                )}
                                                            </button>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ),
                                    )}
                                </tbody>
                            </table>
                            <p className="mt-2 text-xs text-white/40">
                                {tr(
                                    'Ранг 5 (лідер) і засновник мають усі права.',
                                )}
                            </p>
                        </div>
                    )}
                </Card>
            </SettingsAnchor>

            <button
                type="submit"
                disabled={form.processing}
                className={cn(btn, 'w-full')}
            >
                {tr('Зберегти налаштування')}
            </button>
            <SaveBar
                dirty={form.isDirty}
                processing={form.processing}
                onSave={save}
                onReset={() => form.reset()}
            />

            {logs.length > 0 && (
                <SettingsAnchor id="clan-log">
                    <Card title={tr('Журнал дій')} icon={ScrollText}>
                        {logs.map((l) => (
                            <p
                                key={l.id}
                                className="py-1 text-xs text-white/60"
                            >
                                <span className="text-white/40">
                                    {timeAgo(l.created_at)}
                                </span>{' '}
                                · {l.actor ?? tr('Система')}: {l.text}
                            </p>
                        ))}
                    </Card>
                </SettingsAnchor>
            )}
        </form>
    );
}

function BracketForm({
    base,
    event,
}: {
    base: string;
    event: Props['events'][number];
}) {
    const form = useForm({
        teams: event.bracket?.teams ?? ['', '', '', ''],
        semi: event.bracket?.semi ?? [
            [null, null],
            [null, null],
        ],
        final: event.bracket?.final ?? [null, null],
    });
    const field =
        'input-glass h-9 w-full rounded-lg px-2 text-xs text-white placeholder:text-white/30 focus:outline-none';

    return (
        <form
            className="mt-3 grid gap-2"
            onSubmit={(e) => {
                e.preventDefault();
                form.post(`${base}/events/${event.id}/bracket`, {
                    preserveScroll: true,
                });
            }}
        >
            <p className="text-xs text-white/45">{tr('Сітка на 4')}</p>
            <div className="grid grid-cols-2 gap-2">
                {form.data.teams.map((name, index) => (
                    <input
                        key={index}
                        value={name}
                        onChange={(e) => {
                            const teams = [...form.data.teams];
                            teams[index] = e.target.value;
                            form.setData('teams', teams);
                        }}
                        placeholder={tr('Команда {n}', { n: index + 1 })}
                        className={field}
                    />
                ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
                {form.data.semi.map((pair, index) => (
                    <div key={index} className="flex gap-1">
                        {pair.map((score, side) => (
                            <input
                                key={side}
                                type="number"
                                min={0}
                                max={99}
                                value={score ?? ''}
                                onChange={(e) => {
                                    const semi = form.data.semi.map((row) => [
                                        ...row,
                                    ]) as [number | null, number | null][];
                                    semi[index][side] =
                                        e.target.value === ''
                                            ? null
                                            : Number(e.target.value);
                                    form.setData('semi', semi);
                                }}
                                placeholder={
                                    index === 0
                                        ? tr('Півфінал')
                                        : tr('Півфінал')
                                }
                                className={field}
                            />
                        ))}
                    </div>
                ))}
            </div>
            <div className="flex gap-1">
                {form.data.final.map((score, side) => (
                    <input
                        key={side}
                        type="number"
                        min={0}
                        max={99}
                        value={score ?? ''}
                        onChange={(e) => {
                            const final = [...form.data.final] as [
                                number | null,
                                number | null,
                            ];
                            final[side] =
                                e.target.value === ''
                                    ? null
                                    : Number(e.target.value);
                            form.setData('final', final);
                        }}
                        placeholder={tr('Фінал')}
                        className={field}
                    />
                ))}
            </div>
            <button
                type="submit"
                className="h-9 rounded-lg bg-white/10 text-xs font-semibold text-white"
            >
                {tr('Зберегти сітку')}
            </button>
        </form>
    );
}
