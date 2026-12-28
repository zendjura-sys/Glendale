import type { AccountCardData } from '@/components/profile/account-card';
import type { BacklogSummary } from '@/components/games/backlog';
import type { CharacterCardData } from '@/components/characters/character-card';
import type { CinemaStatsData } from '@/components/profile/cinema-stats';
import type { ShowcaseClip } from '@/components/profile/clip-showcase';
import type { ShowcaseData } from '@/components/cards/game-card';
import type { StreamInfo } from '@/components/streams/stream';
import type { StreamSlot } from '@/components/profile/stream-schedule';
import type { TrackCard } from '@/types/music';
import type { UserCard } from '@/types';
import { formatText } from '@/components/gc/inline-format';
import { Deferred, Link } from '@inertiajs/react';
import { ErrorBoundary } from '@/components/gc/error-boundary';
import { AccountCard } from '@/components/profile/account-card';
import { GamerIds } from '@/components/profile/gamer-ids';
import { MySetup } from '@/components/profile/my-setup';
import { ProfileTrack } from '@/components/profile/profile-track';
import { ProfileSocialBlocks } from '@/components/profile/profile-social';
import { CardShowcase } from '@/components/cards/game-card';
import type { SetupData } from '@/components/profile/my-setup';
import { StreamSchedule } from '@/components/profile/stream-schedule';
import { CinemaStats } from '@/components/profile/cinema-stats';
import {
    Cs2InventoryBlock,
    MatchStatsBlock,
} from '@/components/profile/match-stats';
import { SteamAchievements } from '@/components/profile/steam-achievements';
import { ProfileVisitorsCarousel } from '@/components/profile/profile-visitors';
import { ImageIcon, Music2, UsersRound } from 'lucide-react';
import { type ReactNode } from 'react';
import { UserAvatar } from '@/components/gc/user-avatar';
import { Widget } from '@/components/gc/widget';
import { NowPlayingCard } from '@/components/music/now-playing';
import { AchievementsCard } from '@/components/gc/achievements';
import { BacklogWidget } from '@/components/games/backlog';
import { CharactersWidget } from '@/components/characters/character-card';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';
import { ProfileStream } from '@/components/streams/stream';
import { ClipShowcase } from '@/components/profile/clip-showcase';
import { PlayerCard } from '@/components/party/player-card';
import { MoreBlocks } from '@/components/profile/more-blocks';
import type { Props } from '@/components/profile/profile-types';

/** Порожні блоки бачить лише власник — вони стоять після заповнених. */
function filledFirst(order: string[], empty: Set<string>): string[] {
    const known = [...new Set(order)];

    return [
        ...known.filter((key) => !empty.has(key)),
        ...known.filter((key) => empty.has(key)),
    ];
}

/** Бічна колонка: блоки сторінки в порядку власника. */
export function ProfileSide({
    guest,
    profile,
    isSelf,
    showVisitors,
    safeVisitors,
    liveOn,
    stream,
    account,
    safeBlockOrder,
    emptyBlocks,
    profileTrack,
    profileTrackOn,
    playingOn,
    gamerIdsOn,
    safeSteamLibrary,
    steamAchievements,
    canSeeContent,
    matchStats,
    cs2Inventory,
    setup,
    streamSchedule,
    cinemaStats,
    cardShowcase,
    safeCharacters,
    charactersOn,
    backlog,
    partyOn,
    achievements,
    audio,
    nowPlaying,
    safeStats,
    safeFriends,
    safePhotos,
    photosHref,
    clipShowcase,
}: {
    guest: boolean;
    profile: Props['profile'];
    isSelf: boolean;
    showVisitors: boolean;
    safeVisitors: (UserCard & { visited_at: string })[];
    liveOn: boolean;
    stream: StreamInfo | null;
    account: AccountCardData | null;
    safeBlockOrder: string[];
    emptyBlocks: Set<string>;
    profileTrack: TrackCard | null;
    profileTrackOn: boolean;
    playingOn: boolean;
    gamerIdsOn: boolean;
    safeSteamLibrary: { name: string; hours: number; href: string | null }[];
    steamAchievements: boolean;
    canSeeContent: Props['canSeeContent'];
    matchStats: boolean;
    cs2Inventory: boolean;
    setup: SetupData | null;
    streamSchedule: StreamSlot[] | null;
    cinemaStats: CinemaStatsData | null;
    cardShowcase: ShowcaseData | null;
    safeCharacters: CharacterCardData[];
    charactersOn: boolean;
    backlog: BacklogSummary | null;
    partyOn: boolean;
    achievements: Props['achievements'];
    audio: Props['audio'];
    nowPlaying: Props['nowPlaying'];
    safeStats: {
        friends: number;
        posts: number;
        photos: number;
        mutual: number;
        thanks: number | undefined;
    };
    safeFriends: UserCard[];
    safePhotos: {
        id: number;
        url: string;
        href: string;
        alt?: string | null;
        is_sensitive?: boolean;
    }[];
    photosHref: Props['photosHref'];
    clipShowcase: ShowcaseClip[] | null;
}) {
    return (
        <aside className="w-full shrink-0 space-y-4 xl:sticky xl:top-[var(--gc-stick)] xl:h-fit xl:w-[320px]">
            {!guest && (
                <ErrorBoundary fallback={null}>
                    <ProfileSocialBlocks
                        username={profile.username}
                        isSelf={isSelf}
                        part="filled"
                    />
                </ErrorBoundary>
            )}
            {showVisitors && (
                <div className="gc-solid rounded-2xl px-4 pt-3.5 pb-3.5 ring-1 ring-white/[0.05]">
                    <ProfileVisitorsCarousel visitors={safeVisitors} />
                </div>
            )}
            {liveOn && stream && account?.type !== 'streamer' && (
                <ProfileStream stream={stream} />
            )}
            {account && (
                <ErrorBoundary fallback={null}>
                    <AccountCard data={account} />
                </ErrorBoundary>
            )}
            <MoreBlocks>
                {filledFirst(safeBlockOrder, emptyBlocks).map((key) => {
                    const widgets: Record<string, ReactNode> = {
                        // Ігрові блоки — лише в режимах, де є «Граю в…» (не в «Класиці», «Кіномані»…).
                        track: (
                            <Deferred
                                data="profileTrack"
                                fallback={<span hidden />}
                            >
                                {(profileTrack ||
                                    (isSelf && profileTrackOn)) && (
                                    <ProfileTrack
                                        track={profileTrack}
                                        isSelf={isSelf && profileTrackOn}
                                    />
                                )}
                            </Deferred>
                        ),
                        platforms: playingOn && profile.platforms && (
                            <GamerIds
                                steam={profile.platforms.steam}
                                ids={profile.platforms.ids ?? []}
                                isSelf={isSelf && gamerIdsOn}
                            />
                        ),
                        steam: playingOn && (
                            <Deferred
                                data="steamLibrary"
                                fallback={<span hidden />}
                            >
                                {safeSteamLibrary.length > 0 ? (
                                    <Widget title={tr('Бібліотека Steam')}>
                                        <div className="space-y-1 px-1">
                                            {safeSteamLibrary.map((game) =>
                                                game.href ? (
                                                    <Link
                                                        key={game.name}
                                                        href={game.href}
                                                        className="flex justify-between gap-3 text-sm text-white"
                                                    >
                                                        <span className="truncate">
                                                            {game.name}
                                                        </span>
                                                        <span className="text-xs text-white/40">
                                                            {tr('{n} год', {
                                                                n: game.hours,
                                                            })}
                                                        </span>
                                                    </Link>
                                                ) : (
                                                    <div
                                                        key={game.name}
                                                        className="flex justify-between gap-3 text-sm text-white/80"
                                                    >
                                                        <span className="truncate">
                                                            {game.name}
                                                        </span>
                                                        <span className="text-xs text-white/40">
                                                            {tr('{n} год', {
                                                                n: game.hours,
                                                            })}
                                                        </span>
                                                    </div>
                                                ),
                                            )}
                                        </div>
                                    </Widget>
                                ) : null}
                            </Deferred>
                        ),
                        steam_achievements: steamAchievements &&
                            canSeeContent && (
                                <SteamAchievements
                                    username={profile.username}
                                />
                            ),
                        matches: matchStats && canSeeContent && (
                            <MatchStatsBlock
                                username={profile.username}
                                isSelf={isSelf}
                                canCompare={!guest}
                            />
                        ),
                        inventory: cs2Inventory && canSeeContent && (
                            <Cs2InventoryBlock username={profile.username} />
                        ),
                        setup: (
                            <Deferred data="setup" fallback={<span hidden />}>
                                {setup ? (
                                    <MySetup data={setup} isSelf={isSelf} />
                                ) : null}
                            </Deferred>
                        ),
                        stream_schedule: (
                            <Deferred
                                data="streamSchedule"
                                fallback={<span hidden />}
                            >
                                {streamSchedule ? (
                                    <StreamSchedule
                                        slots={streamSchedule}
                                        isSelf={isSelf}
                                    />
                                ) : null}
                            </Deferred>
                        ),
                        cinema_stats: (
                            <Deferred
                                data="cinemaStats"
                                fallback={<span hidden />}
                            >
                                {cinemaStats ? (
                                    <CinemaStats data={cinemaStats} />
                                ) : null}
                            </Deferred>
                        ),
                        cards: (
                            <Deferred
                                data="cardShowcase"
                                fallback={<span hidden />}
                            >
                                {cardShowcase ? (
                                    <CardShowcase
                                        data={cardShowcase}
                                        isSelf={isSelf}
                                    />
                                ) : null}
                            </Deferred>
                        ),
                        about: profile.about && (
                            <Widget title={tr('Про себе')}>
                                <p className="px-1 text-sm leading-relaxed whitespace-pre-line text-white/75">
                                    {formatText(profile.about)}
                                </p>
                            </Widget>
                        ),
                        characters: (
                            <Deferred
                                data="characters"
                                fallback={<span hidden />}
                            >
                                {(safeCharacters.length > 0 ||
                                    (isSelf && charactersOn)) && (
                                    <CharactersWidget
                                        characters={safeCharacters}
                                        isSelf={isSelf}
                                    />
                                )}
                            </Deferred>
                        ),
                        games: (
                            <Deferred data="backlog" fallback={<span hidden />}>
                                {backlog ? (
                                    <BacklogWidget
                                        data={backlog}
                                        isSelf={isSelf}
                                    />
                                ) : null}
                                {partyOn && (
                                    <PlayerCard
                                        username={profile.username}
                                        isSelf={isSelf}
                                    />
                                )}
                            </Deferred>
                        ),
                        achievements: (
                            <Deferred
                                data="achievements"
                                fallback={<span hidden />}
                            >
                                {achievements ? (
                                    <AchievementsCard
                                        data={achievements}
                                        isSelf={isSelf}
                                    />
                                ) : null}
                            </Deferred>
                        ),
                        audio: audio && (
                            <>
                                <Deferred
                                    data="nowPlaying"
                                    fallback={<span hidden />}
                                >
                                    {nowPlaying ? (
                                        <NowPlayingCard track={nowPlaying} />
                                    ) : null}
                                </Deferred>
                                {audio.tracks > 0 && (
                                    <Link
                                        href={audio.href}
                                        className="gc-solid group flex items-center gap-3 rounded-2xl p-4 transition hover:border-white/15"
                                    >
                                        <span className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-gc-purple to-gc-blue">
                                            <Music2 className="size-5 text-white" />
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-semibold text-white">
                                                {tr('Аудіозаписи')}
                                            </span>
                                            <span className="block text-xs text-white/45">
                                                {audio.tracks}{' '}
                                                {plural(audio.tracks, [
                                                    'трек',
                                                    'треки',
                                                    'треків',
                                                ])}
                                            </span>
                                        </span>
                                        <span className="text-xs text-white/40 transition group-hover:text-white">
                                            {tr('Слухати →')}
                                        </span>
                                    </Link>
                                )}
                            </>
                        ),
                        friends: (
                            <Widget
                                title={tr('Друзі')}
                                icon={UsersRound}
                                action={
                                    safeStats.mutual > 0 ? (
                                        <span className="text-xs text-white/45">
                                            {safeStats.mutual}{' '}
                                            {plural(safeStats.mutual, [
                                                'спільний',
                                                'спільні',
                                                'спільних',
                                            ])}
                                        </span>
                                    ) : undefined
                                }
                            >
                                {safeFriends.length === 0 ? (
                                    <p className="px-1 text-sm text-white/45">
                                        {tr('Поки немає друзів.')}
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-3 gap-2 pt-2">
                                        {safeFriends.map((friend) => (
                                            <Link
                                                key={friend.id}
                                                href={`/${friend.username}`}
                                                className="flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center transition hover:bg-[var(--gc-l3)]"
                                            >
                                                <UserAvatar
                                                    user={friend}
                                                    size="lg"
                                                />
                                                <span className="w-full truncate text-xs text-white/75">
                                                    {friend.first_name}
                                                </span>
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </Widget>
                        ),
                        photos: safePhotos.length > 0 && (
                            <Widget
                                title={tr('Фото')}
                                icon={ImageIcon}
                                action={
                                    photosHref ? (
                                        <Link
                                            href={photosHref}
                                            className="text-xs text-cyan-300/80 transition hover:text-cyan-200"
                                        >
                                            {tr('Усі')} {safeStats.photos}
                                        </Link>
                                    ) : undefined
                                }
                            >
                                <div className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-2xl">
                                    {safePhotos.map((photo) => (
                                        <Link
                                            key={photo.id}
                                            href={photo.href}
                                            aria-label={
                                                photo.alt || tr('Відкрити фото')
                                            }
                                            className="group aspect-square overflow-hidden bg-white/5"
                                        >
                                            <img
                                                src={photo.url}
                                                alt={photo.alt ?? ''}
                                                loading="lazy"
                                                className={cn(
                                                    'size-full object-cover transition duration-500',
                                                    photo.is_sensitive
                                                        ? 'scale-110 blur-2xl'
                                                        : 'group-hover:scale-110',
                                                )}
                                            />
                                        </Link>
                                    ))}
                                </div>
                            </Widget>
                        ),
                    };
                    const node = widgets[key];
                    if (!node) return null;

                    // Віджет не валить усю сторінку — лише ховається.
                    return (
                        <ErrorBoundary key={key} fallback={null}>
                            {node}
                        </ErrorBoundary>
                    );
                })}
                {isSelf && (
                    <ErrorBoundary fallback={null}>
                        <ProfileSocialBlocks
                            username={profile.username}
                            isSelf
                            part="empty"
                        />
                    </ErrorBoundary>
                )}
                {isSelf && clipShowcase?.length === 0 && (
                    <ErrorBoundary fallback={null}>
                        <ClipShowcase
                            key={profile.id}
                            clips={clipShowcase}
                            isSelf
                        />
                    </ErrorBoundary>
                )}
            </MoreBlocks>
        </aside>
    );
}
