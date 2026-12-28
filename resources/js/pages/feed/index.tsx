import { InstallOffer } from '@/components/app-promo/install-site';
import { MobileSections } from '@/components/gc/section-placement';
import { FamilyForumLink } from '@/components/discussions/family-forum';
import {
    ContactsRow,
    FriendRequests,
    useRail,
} from '@/components/gc/rail-widgets';
import {
    Deferred,
    Head,
    InfiniteScroll,
    Link,
    usePage,
} from '@inertiajs/react';
import { NewcomerWeek } from '@/components/onboarding/newcomer-week';
import type { NewcomerData } from '@/components/onboarding/newcomer-week';
import { Cake, Globe, Compass, Newspaper, Radio, UserPlus } from 'lucide-react';
import type { TomorrowEvent } from '@/components/gc/feed-extras';
import { NoMatches } from '@/components/party/teammates';
import { FriendButton } from '@/components/gc/friend-button';
import { PersonRow } from '@/components/gc/person-card';
import { PostCard } from '@/components/gc/post-card';
import { PostSkeleton } from '@/components/gc/post-skeleton';
import { StoriesBar } from '@/components/gc/stories';
import { UserAvatar } from '@/components/gc/user-avatar';
import { WrappedBanner } from '@/components/gc/wrapped-banner';
import { SiteEventBanner } from '@/components/season/site-event-banner';
import {
    AlertCard,
    FeedPulse,
    SeasonCard,
    ServersCard,
    useHub,
    VoiceCard,
} from '@/components/gc/feed-pulse';
import {
    CategoryPicker,
    isNewIn,
    shownIn,
} from '@/components/lobby/category-picker';
import { LobbyHero } from '@/components/lobby/hero';
import { NowPlayingWidget } from '@/components/lobby/now-playing-widget';
import { useNowBlocks } from '@/components/lobby/lobby';
import type { LiveBlockData } from '@/components/lobby/lobby';
import { DayRecapCard, useDayRecap } from '@/components/recaps/day-recap';
import { BentoCell, LiveBlock } from '@/components/lobby/bento-feed';
import {
    NearbyFriends,
    nearbyFriends,
} from '@/components/lobby/nearby-friends';
import { LobbyLeader } from '@/components/leader/lobby-leader';
import { LobbyClipGames } from '@/components/moments/game-vote';
import { LobbyRecordings } from '@/components/recordings/recordings-list';
import { LiveChips } from '@/components/gc/live-dock';
import { isMediaPost, MediaPostBlock } from '@/components/lobby/media-blocks';
import { QuietBlocks } from '@/components/lobby/quiet-blocks';
import {
    idleBlocks,
    readUse,
    saveOpen,
    saveSeen,
    scoreOf,
} from '@/lib/lobby-use';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { FriendActivity } from '@/components/feed/friend-activity';
import { FreshPosts, useFreshPosts } from '@/components/feed/fresh-posts';
import {
    ContinueList,
    FeedColumnWidgets,
    SideWidgets,
    useSideWidgets,
} from '@/components/feed/side-widgets';
import { NightFeedBanner } from '@/components/feed/night-feed';
import { SimpleStart } from '@/components/onboarding/simple-start';
import type { SimpleStartData } from '@/components/onboarding/simple-start';
import { WhileAway } from '@/components/feed/while-away';
import type { WhileAwayData } from '@/components/feed/while-away';
import { EmptyState, Widget, WidgetSkeleton } from '@/components/gc/widget';
import { formatDate } from '@/lib/format';
import type { PersonCard, PostItem, ScrollData, UserCard } from '@/types';
import type { StreamInfo } from '@/components/streams/stream';
import { WeeklyChallenges } from '@/components/quests/quest-list';
import type { Quest } from '@/components/quests/quest-list';
import { tr } from '@/lib/i18n';
import { useFeature, usePlugin } from '@/lib/plugins';
import {
    LobbyInventory,
    LobbyMatches,
    useInventory,
    useMatchStats,
} from '@/components/profile/match-stats';

type Props = {
    whileAway?: WhileAwayData | null;
    simpleStart?: SimpleStartData | null;
    newcomer?: NewcomerData | null;
    tab: 'friends' | 'activity' | 'discover' | 'country' | 'topics';
    topics?: string[] | null;
    onlyFriends?: boolean;
    night?: boolean;
    lang: string | null;
    languages: string[];
    tomorrow?: TomorrowEvent[];
    streaming?: StreamInfo[];
    quests?: Quest[];
    weekly?: Quest[];
    country: string | null;
    hasFriends: boolean;
    posts: ScrollData<PostItem>;
    suggestions?: PersonCard[];
    onlineFriends?: UserCard[];
    playingNow?: UserCard[];
    picks?: {
        kind: string;
        title: string;
        href: string;
        image: string | null;
    }[];
    sameGame?: (UserCard & { shared_game: string })[];
    birthdays?: (UserCard & { birthday: string })[];
};

/** Блоки, які на ПК і планшеті замінює смуга «Свої поруч». */
const NEARBY_BLOCKS = ['playing', 'contacts', 'online'];

export default function Feed({
    whileAway = null,
    simpleStart = null,
    newcomer = null,
    night = false,
    tab,
    lang,
    tomorrow,
    streaming,
    quests,
    weekly,
    posts,
    suggestions,
    onlineFriends,
    playingNow,
    picks,
    sameGame,
    birthdays,
}: Props) {
    const { modules } = usePage().props;
    // Свої матчі й інвентар CS2 — лише коли Steam прив’язано й функції ввімкнено.
    const me = usePage().props.auth.user as {
        username: string;
        steam_linked?: boolean;
    } | null;
    const steamUser = me?.steam_linked ? me.username : null;
    const myMatches = useMatchStats(
        usePlugin('match_stats') ? steamUser : null,
    );
    const [myInventory] = useInventory(
        usePlugin('cs2_inventory') ? steamUser : null,
    );
    // Режим соцмережі може ховати історії й трансляції друзів.
    const storiesOn = useFeature('stories');
    const engagement = usePage().props.engagement;
    const liveOn = useFeature('live');
    // Spacepark: праворуч заявки в друзі й контакти (дані /me/rail).
    const { data: rail, failed: railFailed, reload: reloadRail } = useRail();
    // Віджети потрібні для «Продовжити» на всіх екранах і для третьої колонки на ПК.
    const widgets = useSideWidgets();
    // Тривоги для картки в стрічці (лише Україна — сервер сам вирішує, чи показувати).
    const hub = useHub();

    const sideWidget = (key: string): ReactNode => {
        switch (key) {
            // Серія днів і «Готові грати» — у Bento-сітці стрічки.
            case 'streak':
            case 'ready':
                return null;
            case 'online':
                // Контакти вже показують друзів — без дубля.
                if (rail && rail.contacts.length > 0) return null;
                return (
                    <div key={key}>
                        <Widget
                            title={tr('Зараз онлайн')}
                            icon={Radio}
                            href="/friends?tab=online"
                        >
                            <Deferred
                                data="onlineFriends"
                                fallback={<WidgetSkeleton rows={1} />}
                            >
                                {onlineFriends && onlineFriends.length > 0 ? (
                                    <div className="flex flex-wrap gap-2 px-1">
                                        {onlineFriends.map((friend) => (
                                            <Link
                                                key={friend.id}
                                                href={`/${friend.username}`}
                                                title={friend.name}
                                                className="transition hover:-translate-y-0.5"
                                            >
                                                <UserAvatar
                                                    user={friend}
                                                    size="md"
                                                />
                                            </Link>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="px-1 text-sm text-white/45">
                                        {tr(
                                            'Ніхто з друзів зараз не в мережі.',
                                        )}
                                    </p>
                                )}
                            </Deferred>
                        </Widget>
                    </div>
                );
            case 'suggestions':
                return (
                    <div key={key}>
                        <Widget
                            title={tr('Можливо, ви знайомі')}
                            icon={UserPlus}
                            href="/friends"
                        >
                            <Deferred
                                data="suggestions"
                                fallback={<WidgetSkeleton />}
                            >
                                <div className="space-y-0.5">
                                    {suggestions?.length === 0 && <NoMatches />}
                                    {(suggestions ?? []).map((person) => (
                                        <PersonRow
                                            key={person.id}
                                            person={person}
                                            action={
                                                <FriendButton
                                                    username={person.username}
                                                    relation="none"
                                                    size="sm"
                                                    className="!px-2.5"
                                                />
                                            }
                                        />
                                    ))}
                                </div>
                            </Deferred>
                        </Widget>
                    </div>
                );
            case 'birthdays':
                return (
                    <div key={key}>
                        <Deferred data="birthdays" fallback={<span hidden />}>
                            {birthdays && birthdays.length > 0 ? (
                                <Widget
                                    title={tr('Дні народження')}
                                    icon={Cake}
                                >
                                    <div className="space-y-0.5">
                                        {birthdays.map((person) => (
                                            <PersonRow
                                                key={person.id}
                                                person={{
                                                    ...person,
                                                    status: formatDate(
                                                        person.birthday,
                                                        false,
                                                    ),
                                                }}
                                            />
                                        ))}
                                    </div>
                                </Widget>
                            ) : null}
                        </Deferred>
                    </div>
                );
            default:
                return null;
        }
    };

    // Кожен блок лобі — віджет: розклад (порядок, розмір, видимість) людина задає сама.
    const continueItems = widgets?.continue ?? [];
    const renderWidget = (key: string): ReactNode => {
        switch (key) {
            case 'pulse':
                return <FeedPulse quests={quests ?? []} />;
            case 'weekly':
                return <WeeklyChallenges quests={weekly ?? []} />;
            case 'stories':
                return storiesOn ? <StoriesBar /> : null;
            case 'continue':
                return continueItems.length > 0 ? (
                    <section
                        aria-label={tr('Продовжити')}
                        className="space-y-2"
                    >
                        <h3 className="px-1 text-sm font-semibold text-[var(--gc-text-2)]">
                            {tr('Продовжити')}
                        </h3>
                        <ContinueList items={continueItems} horizontal />
                    </section>
                ) : null;
            case 'alerts':
                return hub ? <AlertCard hub={hub} /> : null;
            case 'requests':
                return rail && rail.requests.length > 0 ? (
                    <FriendRequests data={rail} reload={reloadRail} />
                ) : null;
            case 'contacts':
                return rail && rail.contacts.length > 0 ? (
                    <ContactsRow data={rail} />
                ) : null;
            case 'voice':
                return <VoiceCard rail={rail} />;
            case 'servers':
                return <ServersCard rail={rail} />;
            case 'season':
                return <SeasonCard rail={rail} />;
            case 'player':
                return modules.includes('music') ? <NowPlayingWidget /> : null;
            case 'media':
                return (
                    <FeedColumnWidgets
                        data={widgets}
                        all
                        className="gc-widget-subgrid"
                    />
                );
            case 'picks':
                return (picks?.length ?? 0) > 0 ? (
                    <div className="flex gap-2 overflow-x-auto">
                        {picks?.map((pick) => (
                            <Link
                                key={pick.href}
                                href={pick.href}
                                className="gc-solid shrink-0 rounded-2xl px-3 py-2 text-sm font-medium text-white"
                            >
                                {pick.title}
                            </Link>
                        ))}
                    </div>
                ) : null;
            case 'same_game':
                return (sameGame?.length ?? 0) > 0 ? (
                    <div className="gc-solid flex gap-2 overflow-x-auto rounded-2xl p-3">
                        {sameGame?.map((person) => (
                            <Link
                                key={person.id}
                                href={`/${person.username}`}
                                className="gc-solid-2 min-w-[140px] rounded-xl px-3 py-2"
                            >
                                <span className="block truncate text-sm font-medium text-white">
                                    {person.first_name}
                                </span>
                                <span className="block truncate text-[11px] text-white/45">
                                    {person.shared_game}
                                </span>
                            </Link>
                        ))}
                    </div>
                ) : null;
            case 'playing':
                return (playingNow?.length ?? 0) > 0 ? (
                    <div className="gc-solid flex gap-2 overflow-x-auto rounded-2xl p-3">
                        {playingNow?.map((person) => (
                            <Link
                                key={person.id}
                                href={
                                    person.playing?.url || `/${person.username}`
                                }
                                className="gc-solid-2 flex min-w-[140px] items-center gap-2 rounded-xl px-2.5 py-2"
                            >
                                <UserAvatar user={person} size="sm" />
                                <span className="min-w-0">
                                    <span className="block truncate text-xs font-medium text-white">
                                        {person.first_name}
                                    </span>
                                    <span className="block truncate text-[11px] text-sky-400">
                                        {person.playing?.label}
                                    </span>
                                </span>
                            </Link>
                        ))}
                    </div>
                ) : null;
            default:
                return sideWidget(key);
        }
    };

    const dayRecapOn = usePlugin('day_recap');
    const dayRecap = useDayRecap(dayRecapOn && me !== null);
    const [selectedState, setSelected] = useState<string[]>(
        engagement?.categories ?? [],
    );
    // Живі блоки: категорія (розділ) + підкатегорія (функціонал), мітка в куті — що відбувається.
    const selected = selectedState;
    const nowBlocks = useNowBlocks({
        rail,
        streams: liveOn ? (streaming ?? []) : [],
        events: tomorrow ?? [],
        resume: continueItems[0] ?? null,
    });
    const userId = usePage().props.auth.user?.id;
    // Звички людини читаємо раз на відкриття: порядок не має стрибати під рукою.
    const [use] = useState(() => (userId ? readUse(userId) : null));
    const media = (only: Parameters<typeof SideWidgets>[0]['only']) => (
        <SideWidgets data={widgets} only={only} />
    );
    const WIDGETS: {
        key: string;
        category: string;
        sub: string;
        badge: string;
        tone?: LiveBlockData['tone'];
        wide?: boolean;
        node: () => ReactNode;
    }[] = [
        {
            key: 'alerts',
            category: 'alerts',
            sub: 'air',
            badge: tr('Тривога'),
            tone: 'alert',
            node: () => renderWidget('alerts'),
        },
        {
            key: 'player',
            category: 'music',
            sub: 'player',
            badge: tr('Грає зараз'),
            tone: 'live',
            node: () => renderWidget('player'),
        },
        {
            key: 'gamecast',
            category: 'live',
            sub: 'gamecast',
            badge: 'GameCast',
            tone: 'live',
            node: () => media(['gamecast']),
        },
        {
            key: 'livecast',
            category: 'live',
            sub: 'livecast',
            badge: 'LiveCast',
            tone: 'live',
            node: () => media(['livecast']),
        },
        {
            key: 'recordings',
            category: 'live',
            sub: 'recordings',
            badge: tr('Запис'),
            node: () =>
                widgets?.recordings && widgets.recordings.length > 0 ? (
                    <LobbyRecordings items={widgets.recordings} />
                ) : null,
        },
        {
            key: 'leader',
            category: 'families',
            sub: 'leader',
            badge: tr('Чекають вас'),
            tone: 'accent',
            node: () =>
                widgets?.leader && widgets.leader.length > 0 ? (
                    <LobbyLeader items={widgets.leader} />
                ) : null,
        },
        {
            key: 'clip-games',
            category: 'moments',
            sub: 'game_week',
            badge: tr('Кліп тижня'),
            tone: 'accent',
            node: () =>
                widgets?.clip_games && widgets.clip_games.length > 0 ? (
                    <LobbyClipGames items={widgets.clip_games} />
                ) : null,
        },
        {
            key: 'day-recap',
            category: 'profile',
            sub: 'day_recap',
            badge: tr('Вечір'),
            tone: 'accent',
            node: () =>
                dayRecap.day ? (
                    <DayRecapCard day={dayRecap.day} onHide={dayRecap.hide} />
                ) : null,
        },
        {
            key: 'profile-social',
            category: 'profile',
            sub: 'player_cards',
            badge: tr('Нове'),
            tone: 'accent',
            node: () =>
                widgets?.profile_social &&
                (widgets.profile_social.cards > 0 ||
                    widgets.profile_social.questions > 0) ? (
                    <Link
                        href={`/${me?.username ?? ''}#questions`}
                        className="flex h-full flex-col justify-between gap-3 p-4"
                    >
                        <span className="font-display text-base font-semibold text-white">
                            {tr('Ваша сторінка')}
                        </span>
                        <span className="space-y-1 text-sm text-white/70">
                            {widgets.profile_social.cards > 0 && (
                                <span className="block">
                                    {tr('Нова картка гравця чекає')}:{' '}
                                    {widgets.profile_social.cards}
                                </span>
                            )}
                            {widgets.profile_social.questions > 0 && (
                                <span className="block">
                                    {tr('Анонімні питання')}:{' '}
                                    {widgets.profile_social.questions}
                                </span>
                            )}
                        </span>
                    </Link>
                ) : null,
        },
        {
            key: 'voice-card',
            category: 'voice',
            sub: 'rooms',
            badge: tr('Голос'),
            tone: 'live',
            node: () => renderWidget('voice'),
        },
        {
            key: 'playing',
            category: 'games',
            sub: 'playing',
            badge: tr('У грі'),
            tone: 'live',
            node: () => renderWidget('playing'),
        },
        {
            key: 'requests',
            category: 'friends',
            sub: 'requests',
            badge: tr('Заявки'),
            tone: 'accent',
            node: () => renderWidget('requests'),
        },
        {
            key: 'pulse',
            category: 'quests',
            sub: 'daily',
            badge: tr('Завдання'),
            tone: 'accent',
            node: () => renderWidget('pulse'),
        },
        {
            key: 'weekly',
            category: 'quests',
            sub: 'weekly',
            badge: tr('Тиждень'),
            tone: 'accent',
            node: () => renderWidget('weekly'),
        },
        {
            key: 'stories',
            category: 'moments',
            sub: 'stories',
            badge: tr('Історії'),
            wide: true,
            node: () => renderWidget('stories'),
        },
        {
            key: 'contacts',
            category: 'friends',
            sub: 'contacts',
            badge: tr('Друзі'),
            node: () => renderWidget('contacts'),
        },
        {
            key: 'online',
            category: 'friends',
            sub: 'online',
            badge: tr('Онлайн'),
            tone: 'live',
            node: () => renderWidget('online'),
        },
        {
            key: 'season',
            category: 'quests',
            sub: 'season',
            badge: tr('Сезон'),
            node: () => renderWidget('season'),
        },
        {
            key: 'servers',
            category: 'servers',
            sub: 'top',
            badge: tr('Онлайн'),
            tone: 'live',
            node: () => renderWidget('servers'),
        },
        {
            key: 'music',
            category: 'music',
            sub: 'new',
            badge: tr('Музика'),
            node: () => media(['music']),
        },
        {
            key: 'cinema',
            category: 'cinema',
            sub: 'watch',
            badge: tr('Кіно'),
            node: () => media(['cinema']),
        },
        {
            key: 'picks',
            category: 'cinema',
            sub: 'picks',
            badge: tr('Добірка'),
            node: () => renderWidget('picks'),
        },
        {
            key: 'same',
            category: 'games',
            sub: 'same',
            badge: tr('Ігри'),
            node: () => renderWidget('same_game'),
        },
        {
            key: 'matches',
            category: 'games',
            sub: 'matches',
            badge: tr('Матчі'),
            node: () =>
                myMatches && (myMatches.cs2 || myMatches.dota) ? (
                    <LobbyMatches data={myMatches} />
                ) : null,
        },
        {
            key: 'inventory',
            category: 'games',
            sub: 'inventory',
            badge: 'CS2',
            node: () =>
                myInventory?.inventory ? (
                    <LobbyInventory inventory={myInventory.inventory} />
                ) : null,
        },
        {
            key: 'giveaways',
            category: 'games',
            sub: 'giveaways',
            badge: tr('Роздачі'),
            node: () => media(['giveaways']),
        },
        {
            key: 'suggestions',
            category: 'friends',
            sub: 'suggestions',
            badge: tr('Люди'),
            node: () => renderWidget('suggestions'),
        },
        {
            key: 'birthdays',
            category: 'friends',
            sub: 'birthdays',
            badge: tr('Свято'),
            tone: 'accent',
            node: () => renderWidget('birthdays'),
        },
    ];
    const catalog = engagement?.catalog ?? [];
    const blocks: LiveBlockData[] = [
        ...nowBlocks,
        ...(use
            ? [...WIDGETS].sort(
                  (a, b) =>
                      Number(b.tone === 'alert') - Number(a.tone === 'alert') ||
                      scoreOf(use, `${b.category}.${b.sub}`) -
                          scoreOf(use, `${a.category}.${a.sub}`),
              )
            : WIDGETS
        ).map((w) => ({ ...w, node: w.node() })),
    ].filter(
        (b) =>
            b.node !== null &&
            b.node !== false &&
            // Розділ, якого в режимі людини немає, не показує й блоків.
            (catalog.length === 0 ||
                catalog.some((c) => c.key === b.category)) &&
            shownIn(selected, b.category, b.sub),
    );
    // Новачкові спершу люди: без друзів решта блоків ще порожня.
    if (newcomer) {
        const people = blocks.findIndex((b) => b.key === 'suggestions');
        if (people > 0) blocks.unshift(...blocks.splice(people, 1));
    }
    const quiet = use
        ? idleBlocks(
              use,
              blocks
                  .filter((b) => b.sub && b.category !== 'alerts')
                  .map((b) => `${b.category}.${b.sub}`),
          )
        : [];
    const postsOn = shownIn(selected, 'feed', 'posts');
    const fresh = useFreshPosts(
        tab,
        lang,
        Math.max(0, ...posts.data.map((p) => p.id)),
    );

    // Поки дані їдуть, смуга вже тримає своє місце, щоб стрічка не стрибала.
    const near =
        shownIn(selected, 'friends', 'nearby') &&
        (!rail || nearbyFriends(rail).length > 0);

    const grid = (
        <>
            <LiveBlock full>
                <div className="gc-lobby-hero-block grid gap-4">
                    <LobbyHero rail={rail} events={tomorrow ?? []} />
                    {near && (rail || !railFailed) && (
                        <NearbyFriends
                            data={rail}
                            party={modules.includes('party')}
                        />
                    )}
                    <MobileSections />
                    {userId && quiet.length > 0 && (
                        <QuietBlocks
                            userId={userId}
                            selected={selectedState}
                            onChange={setSelected}
                            items={quiet.map((key) => {
                                const [category, sub] = key.split('.');
                                const c = catalog.find(
                                    (x) => x.key === category,
                                );
                                const label = c?.subs.find(
                                    (x) => x.key === sub,
                                )?.label;

                                return {
                                    key,
                                    label: [c?.label, label]
                                        .filter((x) => x !== undefined)
                                        .map((x) => tr(x))
                                        .join(': '),
                                };
                            })}
                        />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                        <LiveChips />
                        <CategoryPicker
                            selected={selectedState}
                            onChange={setSelected}
                        />
                        {postsOn && <FreshPosts fresh={fresh} />}
                    </div>
                </div>
            </LiveBlock>
            {newcomer && !simpleStart && (
                <LiveBlock wide badge={tr('Перші кроки')} category="friends">
                    <NewcomerWeek data={newcomer} />
                </LiveBlock>
            )}
            {simpleStart && (
                <LiveBlock wide badge={tr('Перші кроки')} category="friends">
                    <SimpleStart
                        data={simpleStart}
                        newcomer={newcomer}
                        className="px-5 pt-1 pb-4"
                    />
                </LiveBlock>
            )}
            {night && (
                <LiveBlock wide badge={tr('Ніч')} category="feed">
                    <NightFeedBanner night={night} />
                </LiveBlock>
            )}
            {shownIn(selected, 'feed', 'while_away') && (
                <LiveBlock wide badge={tr('Поки вас не було')} category="feed">
                    <WhileAway data={whileAway} />
                </LiveBlock>
            )}
            {shownIn(selected, 'events', 'soon') && (
                <LiveBlock wide badge={tr('Подія')} category="events">
                    <WrappedBanner />
                    <SiteEventBanner />
                </LiveBlock>
            )}
            {modules.includes('families') &&
                modules.includes('discussions') &&
                shownIn(selected, 'families', 'forum') && (
                    <LiveBlock category="families" badge={tr('Форум')}>
                        <FamilyForumLink />
                    </LiveBlock>
                )}
            {blocks.map((b) => (
                <LiveBlock
                    key={b.key}
                    category={b.category}
                    badge={b.badge}
                    tone={b.tone}
                    wide={b.wide}
                    phoneOnly={near && NEARBY_BLOCKS.includes(b.key)}
                    isNew={isNewIn(catalog, b.category, b.sub)}
                    onOpen={
                        userId && b.sub
                            ? () => saveOpen(userId, `${b.category}.${b.sub}`)
                            : undefined
                    }
                    onSeen={
                        userId && b.sub
                            ? () => saveSeen(userId, [`${b.category}.${b.sub}`])
                            : undefined
                    }
                >
                    {b.node}
                </LiveBlock>
            ))}
        </>
    );

    return (
        <>
            <Head title={tr('Лобі')} />
            <div className="gc-lobby-wide space-y-4">
                <InstallOffer />
                {postsOn && <FreshPosts fresh={fresh} floating />}
                {postsOn && tab !== 'activity' && posts.data.length > 0 ? (
                    <InfiniteScroll
                        data="posts"
                        preserveUrl
                        buffer={600}
                        loading={<PostSkeleton />}
                        className="gc-bento gc-lobby-bento gc-lobby-split"
                    >
                        {grid}
                        {posts.data.map((post) => (
                            <BentoCell key={post.id} post={post} feed>
                                {isMediaPost(post) ? (
                                    <MediaPostBlock post={post} />
                                ) : (
                                    <PostCard post={post} />
                                )}
                            </BentoCell>
                        ))}
                    </InfiniteScroll>
                ) : (
                    <div className="gc-bento gc-lobby-bento">{grid}</div>
                )}
                {postsOn && tab === 'activity' && <FriendActivity />}
                {postsOn && tab !== 'activity' && posts.data.length === 0 && (
                    <EmptyState
                        icon={
                            tab === 'country'
                                ? Globe
                                : tab === 'friends'
                                  ? Newspaper
                                  : Compass
                        }
                        title={tr('Стрічка поки порожня')}
                        text={tr(
                            'Напишіть перший запис або знайдіть друзів — і стрічка оживе.',
                        )}
                        action={
                            <Link
                                href="/people"
                                className="gc-primary-btn h-10 px-5"
                            >
                                <UserPlus className="size-4" />{' '}
                                {tr('Знайти друзів')}
                            </Link>
                        }
                    />
                )}
            </div>
        </>
    );
}
