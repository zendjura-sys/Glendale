import type { ReactNode } from 'react';
import { lazyPage } from '@/lib/lazy-page';

// Кожна сторінка — окремий файл: вікно відкривається швидше й не тримає в пам'яті те, чого не відкривали.
const FamiliesList = lazyPage(() => import('./family/FamiliesList'), 'FamiliesList');
const FamilyPage = lazyPage(() => import('./family/FamilyPage'), 'FamilyPage');
const MessagesPage = lazyPage(() => import('./messages/MessagesPage'), 'MessagesPage');
const HubPage = lazyPage(() => import('./hub/HubPage'), 'HubPage');
const FeedPage = lazyPage(() => import('./social/FeedPage'), 'FeedPage');
const DiscussionsPage = lazyPage(() => import('./discussions/DiscussionsPage'), 'DiscussionsPage');
const GamePage = lazyPage(() => import('./games/Games'), 'GamePage');
const GamesList = lazyPage(() => import('./games/Games'), 'GamesList');
const CinemaList = lazyPage(() => import('./cinema/Cinema'), 'CinemaList');
const MovieView = lazyPage(() => import('./cinema/Cinema'), 'MovieView');
const EventsPage = lazyPage(() => import('./events/Events'), 'EventsPage');
const PartyBoard = lazyPage(() => import('./party/Party'), 'PartyBoard');
const PartyPage = lazyPage(() => import('./party/Party'), 'PartyPage');
const PartyHub = lazyPage(() => import('./party/PartyHub'), 'PartyHub');
const ArticleEditor = lazyPage(() => import('./articles/Articles'), 'ArticleEditor');
const ArticleView = lazyPage(() => import('./articles/Articles'), 'ArticleView');
const ArticlesList = lazyPage(() => import('./articles/Articles'), 'ArticlesList');
const MomentsPage = lazyPage(() => import('./moments/Moments'), 'MomentsPage');
const AlbumPage = lazyPage(() => import('./photos/Photos'), 'AlbumPage');
const PhotosPage = lazyPage(() => import('./photos/Photos'), 'PhotosPage');
const PhonePage = lazyPage(() => import('./phone/Phone'), 'PhonePage');
const PeoplePage = lazyPage(() => import('./people/People'), 'PeoplePage');
const LiveCastList = lazyPage(() => import('./live/LiveCast'), 'LiveCastList');
const LiveCastView = lazyPage(() => import('./live/LiveCast'), 'LiveCastView');
const GameCastList = lazyPage(() => import('./live/GameCast'), 'GameCastList');
const GameCastView = lazyPage(() => import('./live/GameCast'), 'GameCastView');
const RecordingView = lazyPage(() => import('./live/Recordings'), 'RecordingView');
const ServerSeekPage = lazyPage(() => import('./servers/ServerCommunity'), 'ServerSeekPage');
const ServerManagePage = lazyPage(() => import('./servers/ServerOwner'), 'ServerManagePage');
const ServerPage = lazyPage(() => import('./servers/Servers'), 'ServerPage');
const ServersList = lazyPage(() => import('./servers/Servers'), 'ServersList');
const MusicCollection = lazyPage(() => import('./music/Music'), 'MusicCollection');
const MusicPage = lazyPage(() => import('./music/Music'), 'MusicPage');
const ClanPage = lazyPage(() => import('./groups/Clans'), 'ClanPage');
const ClansList = lazyPage(() => import('./groups/Clans'), 'ClansList');
const CommunitiesList = lazyPage(() => import('./groups/Communities'), 'CommunitiesList');
const CommunityPage = lazyPage(() => import('./groups/Communities'), 'CommunityPage');
const FriendsPage = lazyPage(() => import('./social/FriendsPage'), 'FriendsPage');
const NotificationsPage = lazyPage(() => import('./social/NotificationsPage'), 'NotificationsPage');
const ProfilePage = lazyPage(() => import('./social/ProfilePage'), 'ProfilePage');
const PcPage = lazyPage(() => import('./pc/PcPage'), 'PcPage');
const ChangelogPage = lazyPage(() => import('./pc/Changelog'), 'ChangelogPage');
const DraftReportPage = lazyPage(() => import('./pc/DraftReport'), 'DraftReportPage');
const TopicPage = lazyPage(() => import('./social/TopicPage'), 'TopicPage');
const PostPage = lazyPage(() => import('./social/PostPage'), 'PostPage');
const SavedPage = lazyPage(() => import('./social/SavedPage'), 'SavedPage');
const QuestsPage = lazyPage(() => import('./quests/QuestsPage'), 'QuestsPage');
const OnSitePage = lazyPage(() => import('./OnSite'), 'OnSitePage');
const CapsulesPage = lazyPage(() => import('./recaps/Recaps'), 'CapsulesPage');
const MyWeekPage = lazyPage(() => import('./recaps/Recaps'), 'MyWeekPage');

/**
 * Сторінки програми за шляхом (як адреси сайту): /families, /families/<slug> … Кожен розділ
 * переноситься сюди повністю, нативно; модулі й посилання відкривають сторінки всередині програми.
 */
export function resolvePage(path: string): ReactNode | null {
    const [p, query = ''] = path.split('?');
    const tab = new URLSearchParams(query).get('tab') ?? undefined;
    let m: RegExpMatchArray | null;
    if (p === '/families') return <FamiliesList />;
    if (p === '/feed') return <FeedPage />;
    if ((m = p.match(/^\/t\/([^/]+)$/))) return <TopicPage key={m[1]} tag={decodeURIComponent(m[1])} />;
    if (p === '/discussions') return <DiscussionsPage />;
    if ((m = p.match(/^\/discussions\/(\d+)$/))) return <DiscussionsPage key={path} open={Number(m[1])} />;
    if (p === '/music' || p === '/music/playlists') return <MusicPage />;
    if (/^\/music\/(album|artist|genre|mix|mood|playlists)\b/.test(p)) return <MusicCollection key={path} path={path} />;
    if (p === '/servers') return <ServersList />;
    if (p === '/servers/seek') return <ServerSeekPage />;
    if ((m = p.match(/^\/servers\/([^/]+)\/manage$/))) return <ServerManagePage key={m[1]} slug={m[1]} />;
    if ((m = p.match(/^\/servers\/([^/]+)$/)) && m[1] !== 'compare' && m[1] !== 'seek') return <ServerPage key={m[1]} slug={m[1]} />;
    if (p === '/shows') return <GameCastList />;
    if ((m = p.match(/^\/shows\/(\d+)$/))) return <GameCastView key={m[1]} id={Number(m[1])} />;
    if (p === '/livecast') return <LiveCastList />;
    if ((m = p.match(/^\/recordings\/(\d+)$/))) return <RecordingView key={path} id={Number(m[1])} at={Number(new URLSearchParams(query).get('t')) || undefined} />;
    if ((m = p.match(/^\/livecast\/(\d+)$/))) return <LiveCastView key={m[1]} id={Number(m[1])} />;
    if (p === '/people') return <PeoplePage />;
    if (p === '/phone') return <PhonePage />;
    if (p === '/photos') return <PhotosPage username={null} />;
    if ((m = p.match(/^\/photos\/u\/([^/]+)$/))) return <PhotosPage key={m[1]} username={m[1]} />;
    if ((m = p.match(/^\/albums\/(\d+)$/))) return <AlbumPage key={m[1]} id={Number(m[1])} />;
    if (p === '/moments') return <MomentsPage />;
    if (p === '/articles') return <ArticlesList />;
    if (p === '/articles/new' || p === '/articles/create') return <ArticleEditor slug={null} />;
    if ((m = p.match(/^\/articles\/([^/]+)\/edit$/))) return <ArticleEditor key={m[1]} slug={m[1]} />;
    if ((m = p.match(/^\/articles\/([^/]+)$/))) return <ArticleView key={m[1]} slug={m[1]} />;
    if (p === '/party') return <PartyBoard />;
    if (p === '/party/hub') return <PartyHub />;
    if ((m = p.match(/^\/party\/(\d+)$/))) return <PartyPage key={m[1]} id={Number(m[1])} />;
    if (p === '/events') return <EventsPage />;
    if (p === '/cinema') return <CinemaList />;
    if ((m = p.match(/^\/cinema\/([^/]+)$/))) return <MovieView key={m[1]} slug={m[1]} />;
    if (p === '/pc') return <PcPage />;
    if (p === '/changelog') return <ChangelogPage />;
    if (p === '/pc/report') return <DraftReportPage family={new URLSearchParams(query).get('family')} />;
    if (p === '/games') return <GamesList />;
    if ((m = p.match(/^\/games\/([^/]+)$/))) return <GamePage key={m[1]} slug={m[1]} />;
    if (p === '/clans') return <ClansList />;
    if ((m = p.match(/^\/clans\/([^/]+)$/)) && m[1] !== 'create') return <ClanPage key={m[1]} slug={m[1]} />;
    if (p === '/communities') return <CommunitiesList />;
    if ((m = p.match(/^\/c\/([^/]+)/))) return <CommunityPage key={m[1]} slug={m[1]} />;
    if ((m = p.match(/^\/posts\/(\d+)$/))) return <PostPage key={m[1]} id={Number(m[1])} />;
    if (p === '/saved') return <SavedPage />;
    if (p === '/quests') return <QuestsPage />;
    if (p === '/friends') return <FriendsPage />;
    if (p === '/notifications') return <NotificationsPage />;
    if (p === '/my-week') return <MyWeekPage />;
    if (p === '/capsules') return <CapsulesPage />;
    const meName = (window as unknown as { gcUsername?: string }).gcUsername;
    if (p === '/profile' && meName) return <ProfilePage key="me" username={meName} />;
    if ((m = p.match(/^\/(?:u|users)\/([^/]+)$/))) return <ProfilePage key={m[1]} username={decodeURIComponent(m[1])} />;
    // Хаб; посилання зі сповіщення /hub/{простір}?room=ID відкриває бесіду.
    if ((m = p.match(/^\/hub(?:\/([a-z]+-\d+|dm))?$/))) {
        const room = Number(new URLSearchParams(query).get('room'));
        if (room) return <MessagesPage key={path} initial={room} />;
        return <HubPage key={path} initial={m[1] && m[1] !== 'dm' ? m[1] : null} />;
    }
    if ((m = p.match(/^\/messages(?:\/(\d+))?$/))) return <MessagesPage key={path} initial={m[1] ? Number(m[1]) : undefined} answer={Number(new URLSearchParams(query).get('answer')) || undefined} move={new URLSearchParams(query).has('move')} message={Number(new URLSearchParams(query).get('m')) || undefined} />;
    if ((m = p.match(/^\/(?:families|f)\/([^/]+)/))) return <FamilyPage key={path} slug={m[1]} initialTab={tab} />;
    return null;
}

/** Сторінка для вікна програми: рідна, а якщо такої ще немає, картка з кнопкою «Відкрити на сайті». */
export const pageFor = (path: string): ReactNode | null => (path === '/' ? null : (resolvePage(path) ?? <OnSitePage key={path} path={path} />));

/** Чи є в програмі сторінка для цього шляху (інакше посилання не робимо клікабельним). */
export const hasPage = (path: string | null | undefined): path is string => !!path && resolvePage(path) !== null;
