import { DeclinedNote } from '@/components/gc/decline-dialog';
import { DonationJarCard, DonationJarForm } from '@/components/gc/donation-jar';
import { SubscriptionMark } from '@/components/gc/subscription-mark';
import { formatText } from '@/components/gc/inline-format';
import { useChatHub } from '@/components/gc/space-navigation';
import { Discussions } from '@/components/discussions/discussions';

import { ShiftsTab } from '@/components/clans/shifts-tab';
import { ClanLeaguePanel } from '@/components/clans/league';
import { GuildRaidsPanel } from '@/components/clans/guild-raids';
import { ClanTeamStatsPanel } from '@/components/clans/team-stats';

import { LiveBlock } from '@/components/lobby/bento-feed';
import { Head, Link, router } from '@inertiajs/react';
import {
    BarChart3,
    Bell,
    BellOff,
    CalendarClock,
    Crosshair,
    Headphones,
    Mic,
    CalendarDays,
    Coins,
    LogOut,
    MessageCircle,
    Newspaper,
    Medal,
    ScrollText,
    Settings,
    Swords,
    Trash2,
    Trophy,
    UserPlus,
    Users,
    BookMarked,
    Sparkles,
} from 'lucide-react';
import { PackPlus } from '@/components/billing/pack-plus';

import { SharedCollectionsPanel } from '@/components/profile/shared-collections';
import { usePlugin } from '@/lib/plugins';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { InviteLinkButton } from '@/components/gc/invite-link';
import { ListenRoomButton } from '@/components/music/listen-room-button';
import { UserAvatar } from '@/components/gc/user-avatar';
import { VoiceRooms } from '@/components/gc/voice-rooms';

import { cn, formText } from '@/lib/utils';

import { ClanLogo } from '@/components/clans/clan-logo';
import { ScrimsTab, scrimStatus } from '@/components/clans/scrims';

import { GroupPlaylists } from '@/components/music/group-playlists';
import { eventTime } from '@/lib/event-time';
import { CommunityVerification } from '@/components/gc/community-verification';
import { DeleteZone } from '@/components/gc/delete-zone';

import type { LucideIcon } from 'lucide-react';
import { plural } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { GroupBots } from '@/components/bots/group-bots';

import { SectionTiles } from '@/components/families/section-tiles';
import type { Live, SectionTab } from '@/components/families/section-tiles';
import { JoinGuide } from '@/components/leader/join-guide';
import { LeadershipCard } from '@/components/leader/leadership-card';
import { JoinForm } from '@/components/clans/page/join-form';
import { MvpCard } from '@/components/clans/page/mvp-card';
import { NewsTab } from '@/components/clans/page/news-tab';
import { EventsTab } from '@/components/clans/page/events-tab';
import { TreasuryTab } from '@/components/clans/page/treasury-tab';
import { MembersTab } from '@/components/clans/page/members-tab';
import { SettingsTab } from '@/components/clans/page/settings-tab';
import {
    Card,
    btn,
    ghost,
    input,
    num,
    post,
} from '@/components/clans/page/shared';
import type { Props } from '@/components/clans/page/shared';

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
    const playlistsOn = usePlugin('shared_playlist');
    // На огляді — скрім, що чекає на нас, або найближчий.
    const nextScrim =
        props.scrims?.items.find((s) => s.my_turn) ??
        props.scrims?.items.find((s) => s.status === 'accepted') ??
        null;
    const tabs = [
        ['overview', tr('Огляд'), Swords, true],
        ['news', tr('Новини'), Newspaper, me && has('news')],
        ['events', tr('Заходи'), CalendarDays, me && has('events')],
        ['shifts', tr('Зміни'), CalendarClock, me && has('shifts')],
        ['treasury', tr('Внески'), Coins, me && has('treasury')],
        ['rating', tr('Рейтинг'), Trophy, me && has('rating')],
        ['league', tr('Ліга'), Medal, !!props.league],
        [
            'scrims',
            tr('Скріми'),
            Crosshair,
            !!props.scrims &&
                (props.scrims.can_manage || props.scrims.items.length > 0),
        ],
        ['stats', tr('Статистика'), BarChart3, !!props.team_stats],
        ['raids', tr('Рейди'), Swords, !!props.raids],
        ['rules', tr('Статут'), ScrollText, has('rules') && clan.rules],
        [
            'collections',
            tr('Добірки'),
            BookMarked,
            !!me && (collectionsOn || playlistsOn),
        ],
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
                    <div className="gc-bento gc-lobby-bento gc-hub-page">
                        <LiveBlock wide>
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
                            <LiveBlock>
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
                        {nextScrim && (
                            <LiveBlock>
                                <Card
                                    title={scrimStatus(nextScrim)}
                                    icon={Swords}
                                >
                                    <button
                                        type="button"
                                        onClick={() => setTab('scrims')}
                                        className="block w-full text-left"
                                    >
                                        <span className="block font-display text-lg font-semibold text-white">
                                            {nextScrim.home.tag} vs{' '}
                                            {nextScrim.away.tag}
                                        </span>
                                        <span className="mt-1 block text-xs text-white/60">
                                            {eventTime(nextScrim.starts_at)}
                                            {nextScrim.note
                                                ? ` · ${nextScrim.note}`
                                                : ''}
                                        </span>
                                    </button>
                                </Card>
                            </LiveBlock>
                        )}
                        <LiveBlock>
                            <Card title={tr('Союзники')} icon={Swords}>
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
                            <LiveBlock>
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
                            <LiveBlock>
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
                    <DonationJarCard
                        jar={props.donation}
                        title={tr('Підтримати клан')}
                    />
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
                <div className="space-y-3.5">
                    <GroupPlaylists scope="clan" id={clan.id} />
                    <SharedCollectionsPanel scope="clan" id={clan.id} />
                </div>
            )}
            {tab === 'scrims' && props.scrims && (
                <ScrimsTab board={props.scrims} base={base} />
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
                    clanId={clan.id}
                    absence={props.absence}
                    deputy={props.deputy}
                    me={me}
                    members={members}
                    applications={applications}
                    declineReplies={props.decline_replies}
                    rankTitles={clan.rank_titles}
                />
            )}
            {tab === 'plus' && props.plus_pack && (
                <PackPlus
                    pack={props.plus_pack}
                    title={clan.type === 'guild' ? tr('Гільдія+') : tr('Клан+')}
                    icon={
                        <SubscriptionMark
                            kind={clan.type}
                            detail
                            className="size-9"
                        />
                    }
                    input={{ clan_id: clan.id }}
                />
            )}
            {tab === 'settings' && props.jar && (
                <Card title={tr('Банка')} icon={Coins}>
                    <DonationJarForm
                        action={`${base}/settings/jar`}
                        initial={props.jar}
                        hint={tr(
                            'Картка «Підтримати» зі збором з’явиться на сторінці клану.',
                        )}
                    />
                </Card>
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
            ? { value: '—', note: news[0].title }
            : { value: '—', note: tr('Новин ще немає') },
        events: next
            ? {
                  value: String(events.length),
                  note: `${eventTime(next.starts_at)} · ${next.title}`,
                  hot: true,
              }
            : { value: '—', note: tr('Заходів поки немає') },
        shifts: props.shifts?.length
            ? {
                  value: String(props.shifts.length),
                  note: plural(props.shifts.length, [
                      'зміна в графіку',
                      'зміни в графіку',
                      'змін у графіку',
                  ]),
              }
            : { value: '—', note: tr('Графік порожній') },
        scrims: { value: '—', note: tr('Домовитися про гру') },
        stats: { value: '—', note: tr('Перемоги й карти') },
        raids: { value: '—', note: tr('Склад і здобич') },
        collections: { value: '—', note: tr('Спільні списки й музика') },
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
                  note: plural(applications.length, [
                      'заявка чекає',
                      'заявки чекають',
                      'заявок чекають',
                  ]),
                  hot: true,
              }
            : {
                  value: String(clan.members_count),
                  note: plural(clan.members_count, [
                      'учасник',
                      'учасники',
                      'учасників',
                  ]),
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
    const group = (key: string) =>
        ['chat', 'voice', 'listen', 'news'].includes(key)
            ? 'talk'
            : [
                    'events',
                    'shifts',
                    'league',
                    'scrims',
                    'raids',
                    'stats',
                ].includes(key)
              ? 'play'
              : ['members', 'rating', 'treasury'].includes(key)
                ? 'people'
                : 'order';
    const cards: SectionTab<string>[] = [
        ...live.map(([key, label, icon, content]) => ({
            section: key,
            group: group(key),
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
                group: group(key),
                label,
                href: `${base}?tab=${key}`,
                icon,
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
                    <h1 className="flex items-center gap-2 font-display text-xl font-semibold text-white sm:text-2xl">
                        <span className="truncate">{clan.name}</span>
                        {clan.plus && (
                            <SubscriptionMark
                                kind={clan.type}
                                className="size-6"
                            />
                        )}
                    </h1>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/55">
                        <span>
                            {clan.type_label}{' '}
                            <span className="font-semibold text-sky-400">
                                [{clan.tag}]
                            </span>
                        </span>
                        {clan.game && (
                            <Link
                                href={`/games/${clan.game.slug}`}
                                className="hover:text-white"
                            >
                                {clan.game.name}
                            </Link>
                        )}
                        <span>
                            {clan.members_count}{' '}
                            {plural(clan.members_count, [
                                'учасник',
                                'учасники',
                                'учасників',
                            ])}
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
                            className={ghost}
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
                    !props.declined?.retry_at &&
                    clan.is_recruiting &&
                    clan.questions.length > 0 &&
                    clan.join_mode !== 'open' ? (
                        <JoinForm base={base} questions={clan.questions} />
                    ) : (
                        !me &&
                        !application &&
                        !props.declined?.retry_at &&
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

            <LeadershipCard state={props.leadership} />
            {props.declined && (
                <div className="mb-4">
                    <DeclinedNote data={props.declined} />
                </div>
            )}
            {!me && !application && (
                <JoinGuide
                    kind="clan"
                    mode={clan.is_recruiting ? clan.join_mode : 'closed'}
                    className="mb-4"
                />
            )}

            {/* Розділи — ті самі картки-картинки, що й у сім’ї: розкриваються просто тут. */}
            {cards.length > 0 && (
                <SectionTiles
                    tabs={cards}
                    active={open}
                    open={open}
                    onToggle={setOpen}
                    groups={[
                        { key: 'talk', label: tr('Спілкування') },
                        { key: 'play', label: tr('Гра') },
                        { key: 'people', label: tr('Люди') },
                        { key: 'order', label: tr('Порядок') },
                    ]}
                />
            )}
            {!open && (
                <div className="mt-4 space-y-4">{section('overview')}</div>
            )}
            {!open && (
                <div className="mt-4">
                    <Discussions subject={{ type: 'clan', id: clan.id }} />
                </div>
            )}
        </>
    );
}
