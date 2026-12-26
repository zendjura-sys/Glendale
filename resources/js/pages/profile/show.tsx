import { ProfilePreviewFrame } from '@/components/profile/profile-preview';
import { useProfilePreview } from '@/lib/profile-preview';
import { formatText } from '@/components/gc/inline-format';
import { Ticket, Ellipsis, Eye } from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import { SkinMusic } from '@/components/profile/skin-music';
import type { SkinTrack } from '@/components/profile/skin-music';
import { SupportAuthorButton } from '@/components/billing/support-author';
import { AnimatePresence, m as motion, useReducedMotion } from 'motion/react';
import {
    Deferred,
    Head,
    InfiniteScroll,
    Link,
    router,
    usePage,
} from '@inertiajs/react';
import { ErrorBoundary } from '@/components/gc/error-boundary';
import { AuthorStatsButton } from '@/components/profile/author-stats';
import { AccountCard } from '@/components/profile/account-card';
import type { AccountCardData } from '@/components/profile/account-card';
import { GamerIds } from '@/components/profile/gamer-ids';
import type { GamerId } from '@/components/profile/gamer-ids';
import { MySetup } from '@/components/profile/my-setup';
import { ProfileTrack } from '@/components/profile/profile-track';
import {
    ProfileSocialBlocks,
    ProfileSocialStrip,
} from '@/components/profile/profile-social';
import { CardShowcase } from '@/components/cards/game-card';
import type { ShowcaseData } from '@/components/cards/game-card';
import type { TrackCard } from '@/types/music';
import type { SetupData } from '@/components/profile/my-setup';
import { StreamSchedule } from '@/components/profile/stream-schedule';
import { CinemaStats } from '@/components/profile/cinema-stats';
import type { CinemaStatsData } from '@/components/profile/cinema-stats';
import type { StreamSlot } from '@/components/profile/stream-schedule';
import {
    Cs2InventoryBlock,
    MatchStatsBlock,
} from '@/components/profile/match-stats';
import { SteamAchievements } from '@/components/profile/steam-achievements';
import {
    ProfileSectionBody,
    ProfileSectionTabs,
} from '@/components/profile/profile-sections';
import type { ProfileSection } from '@/components/profile/profile-sections';
import { RecordingsList } from '@/components/recordings/recordings-list';
import { ProfileVisitorsCarousel } from '@/components/profile/profile-visitors';
import { BadgeStrip } from '@/components/profile/tiered-badges';
import type { TieredBadge } from '@/components/profile/tiered-badges';
import { EmbedButton } from '@/components/gc/embed-button';
import { CompatibilityChip } from '@/components/games/compatibility-chip';
import type { Compatibility } from '@/components/games/compatibility-chip';
import {
    Pin,
    Ban,
    CalendarDays,
    Camera,
    Cake,
    QrCode,
    Globe,
    ImageIcon,
    Lock,
    MapPin,
    MessageCircle,
    Music2,
    PenLine,
    ShieldCheck,
    UserPlus,
    UsersRound,
    Grid3x3,
    Swords,
    Video,
    X,
    Settings,
    SlidersHorizontal,
    Coins,
    Link2,
    Flag,
    Gift,
    Gamepad2,
    ChevronDown,
} from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { FriendButton } from '@/components/gc/friend-button';
import { PhoneBadge } from '@/components/phone/phone-badge';
import { PostCard } from '@/components/gc/post-card';
import { PostComposer } from '@/components/gc/post-composer';
import { PostSkeleton } from '@/components/gc/post-skeleton';
import { ReportDialog } from '@/components/gc/report-dialog';
import { UserAvatar } from '@/components/gc/user-avatar';
import { VerifiedBadge } from '@/components/gc/verified-badge';
import { PlusBadge, plusNameProps } from '@/components/gc/plus';
import {
    CosmeticBadge,
    cosmeticNameStyle,
} from '@/components/season/cosmetics';
import { WatchedTogether } from '@/components/profile/watched-together';
import type { TogetherPerson } from '@/components/profile/watched-together';
import { EmptyState, Widget } from '@/components/gc/widget';
import { NowPlayingCard } from '@/components/music/now-playing';
import { AchievementsCard } from '@/components/gc/achievements';
import { StatusDialog, statusUntilLabel } from '@/components/gc/status-dialog';
import { BacklogWidget } from '@/components/games/backlog';
import type { BacklogSummary } from '@/components/games/backlog';
import { JoinGameButton, PlayingBadge } from '@/components/gc/playing';
import type { AchievementsData } from '@/components/gc/achievements';
import { CharactersWidget } from '@/components/characters/character-card';
import type { CharacterCardData } from '@/components/characters/character-card';
import {
    compactNumber,
    formatDate,
    languageName,
    genderForm,
    lastSeen,
    plural,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
    NowPlaying,
    PhoneCard,
    PostItem,
    Relation,
    ScrollData,
    UserCard,
    VideoBackground,
} from '@/types';
import { AffiliationBadges } from '@/components/gc/affiliation-badges';
import { UserRoles, UserTitle } from '@/components/gc/user-title';
import { LOCALE, tr } from '@/lib/i18n';
import { LiveBadge, ProfileStream } from '@/components/streams/stream';
import { ClipShowcase } from '@/components/profile/clip-showcase';
import type { ShowcaseClip } from '@/components/profile/clip-showcase';
import { StreamerShowcase } from '@/components/streams/streamer-showcase';
import type { StreamInfo } from '@/components/streams/stream';
import { PlayerCard } from '@/components/party/player-card';
import { MoreBlocks } from '@/components/profile/more-blocks';
import { useFeature, usePlugin } from '@/lib/plugins';
import { setPageBackgroundVideo } from '@/lib/backgrounds';

const setupFilled = (setup?: SetupData | null) =>
    !!setup &&
    (Object.values(setup.pc ?? {}).some(Boolean) ||
        Object.values(setup.gear ?? {}).some(Boolean));

/** Порожні блоки бачить лише власник — вони стоять після заповнених. */
function filledFirst(order: string[], empty: Set<string>): string[] {
    const known = [...new Set(order)];

    return [
        ...known.filter((key) => !empty.has(key)),
        ...known.filter((key) => empty.has(key)),
    ];
}

type Profile = UserCard & {
    last_name: string;
    cover_url: string | null;
    skin_image?: string | null;
    skin_track?: SkinTrack | null;
    cover_video_url?: string | null;
    has_tiers?: boolean;
    /** GameCon+: кольори сторінки. */
    accent?: string[] | null;
    /** Візерунок ексклюзивної теми GameCon+. */
    pattern?: 'grid' | 'stars' | 'waves' | 'hex' | null;
    /** GameCon+: ефект шапки — сяйво внизу обкладинки або жива рамка. */
    header_fx?: 'aurora' | 'rim' | null;
    /** GameCon+: відеофон власника з бібліотеки — фон сторінки й для гостей. */
    background_video?: VideoBackground | null;
    /** Внутрішній номер (якщо власник показує його в профілі). */
    phone?: (PhoneCard & { can_call: boolean }) | null;
    about: string | null;
    city: string | null;
    birthday: string | null;
    website: string | null;
    gender: string | null;
    is_private: boolean;
    last_seen_at: string | null;
    joined_at: string | null;
    role: string;
    looking_for_group?: boolean;
    languages?: string[];
    pin?: { title: string; hint: string; href: string } | null;
    alias?: string | null;
    note?: string | null;
    list?: 'raid' | 'cinema' | 'work' | null;
    platforms?: {
        steam: string | null;
        xbox: string | null;
        xbox_name: string | null;
        playstation: string | null;
        playstation_name: string | null;
        ids?: GamerId[];
    } | null;
};

type Props = {
    compatibility?: Compatibility | null;
    setup?: SetupData | null;
    cardShowcase?: ShowcaseData | null;
    clipShowcase?: ShowcaseClip[] | null;
    cinemaStats?: CinemaStatsData | null;
    profileTrack?: TrackCard | null;
    streamSchedule?: StreamSlot[] | null;
    account?: AccountCardData | null;
    steamAchievements?: boolean;
    matchStats?: boolean;
    cs2Inventory?: boolean;
    profile: Profile;
    relation: Relation;
    canSeeContent: boolean;
    limited?: boolean;
    blocked?: boolean;
    friendsSince?: string | null;
    anniversary?: boolean;
    anniversaryYears?: number;
    birthdayToday?: boolean;
    showVisitors?: boolean;
    visitors?: (UserCard & { visited_at: string })[];
    blockOrder?: string[];
    canPost: boolean;
    canMessage: boolean;
    stats?: {
        friends: number;
        posts: number;
        photos: number;
        mutual: number;
        thanks?: number;
    };
    friends?: UserCard[];
    photos?: {
        id: number;
        url: string;
        href: string;
        alt?: string | null;
        is_sensitive?: boolean;
    }[];
    photosHref: string | null;
    achievements?: AchievementsData;
    tieredBadges?: TieredBadge[];
    questPoints?: number | null;
    linkedAccounts?: { kind: string; label: string; href: string | null }[];
    wishlistVisible?: boolean;
    backlog?: BacklogSummary | null;
    ready?: {
        game: { name: string; slug: string } | null;
        until: string;
    } | null;
    audio: { href: string; tracks: number } | null;
    nowPlaying?: NowPlaying | null;
    posts?: ScrollData<PostItem>;
    steamLibrary?: { name: string; hours: number; href: string | null }[];
    characters?: CharacterCardData[];
    stream?: StreamInfo | null;
    together?: TogetherPerson[];
    togetherOff?: boolean;
};

/** Bento-лічильники: 4 рівні комірки (Аудіо завжди з цифрою, навіть 0). */
function ProfileBentoStats({
    stats,
    audio,
    isSelf,
    photosHref,
}: {
    stats: { friends: number; posts: number; photos: number; thanks?: number };
    audio?: { tracks: number; href: string } | null;
    isSelf: boolean;
    photosHref?: string | null;
}) {
    const cells: {
        key: string;
        label: string;
        value: number;
        href?: string;
    }[] = [
        {
            key: 'posts',
            label: tr('Записи'),
            value: stats?.posts ?? 0,
            href: '#wall',
        },
        {
            key: 'friends',
            label: tr('Друзі'),
            value: stats?.friends ?? 0,
            href: isSelf ? '/friends' : undefined,
        },
        {
            key: 'photos',
            label: tr('Фото'),
            value: stats?.photos ?? 0,
            href: photosHref ?? undefined,
        },
        {
            key: 'audio',
            label: tr('Аудіо'),
            value: audio?.tracks ?? 0,
            href: audio?.href,
        },
    ];

    return (
        <nav aria-label={tr('Розділи профілю')} className="gc-ph-stats">
            {cells.map((t) => {
                const body = (
                    <>
                        <strong>{compactNumber(t.value)}</strong>
                        <span>{t.label}</span>
                    </>
                );

                if (!t.href) return <span key={t.key}>{body}</span>;

                return t.href.startsWith('#') ? (
                    <a key={t.key} href={t.href}>
                        {body}
                    </a>
                ) : (
                    <Link key={t.key} href={t.href}>
                        {body}
                    </Link>
                );
            })}
            {(stats?.thanks ?? 0) > 0 && (
                <span>
                    <strong>{compactNumber(stats.thanks ?? 0)}</strong>
                    <span>{tr('Подяки')}</span>
                </span>
            )}
        </nav>
    );
}

function Uploader({
    field,
    url,
    children,
    className,
}: {
    field: 'avatar' | 'cover';
    url: string;
    children: React.ReactNode;
    className?: string;
}) {
    const input = useRef<HTMLInputElement>(null);

    return (
        <>
            <input
                ref={input}
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file)
                        router.post(
                            url,
                            { [field]: file },
                            { forceFormData: true, preserveScroll: true },
                        );
                }}
            />
            <button
                type="button"
                onClick={() => input.current?.click()}
                aria-label={
                    field === 'avatar'
                        ? tr('Змінити фото профілю')
                        : tr('Змінити обкладинку')
                }
                className={className}
            >
                {children}
            </button>
        </>
    );
}

export default function ProfileShow({
    compatibility = null,
    setup = null,
    cardShowcase = null,
    clipShowcase = null,
    cinemaStats = null,
    profileTrack = null,
    streamSchedule = null,
    account = null,
    steamAchievements = false,
    matchStats = false,
    cs2Inventory = false,
    profile,
    relation,
    canSeeContent,
    limited = false,
    blocked = false,
    friendsSince = null,
    anniversary = false,
    anniversaryYears = 0,
    birthdayToday = false,
    showVisitors = false,
    visitors = [],
    blockOrder = [],
    canPost,
    canMessage,
    stats = { friends: 0, posts: 0, photos: 0, mutual: 0 },
    friends = [],
    photos = [],
    photosHref,
    achievements,
    tieredBadges = [],
    questPoints = null,
    linkedAccounts = [],
    wishlistVisible = false,
    backlog = null,
    ready = null,
    audio,
    nowPlaying,
    posts = { data: [] },
    steamLibrary,
    together = [],
    togetherOff = false,
    characters = [],
    stream = null,
}: Props) {
    // deferIf / Deferred можуть віддати null або не-масив — не покладаємось на дефолти параметрів.
    const asList = <T,>(value: T[] | null | undefined): T[] =>
        Array.isArray(value) ? value : [];
    const safeStats = {
        friends: stats?.friends ?? 0,
        posts: stats?.posts ?? 0,
        photos: stats?.photos ?? 0,
        mutual: stats?.mutual ?? 0,
        thanks: stats?.thanks,
    };
    const safeFriends = asList(friends);
    const safePhotos = asList(photos);
    const safeVisitors = asList(visitors);
    const safeBlockOrder = asList(blockOrder);
    const safeTieredBadges = asList(tieredBadges);
    const safeLinkedAccounts = asList(linkedAccounts);
    const safeTogether = asList(together);
    const safeCharacters = asList(characters);
    const safeSteamLibrary = asList(steamLibrary);
    const safePosts = {
        data: asList(posts?.data),
    };
    const { modules, auth } = usePage().props;
    const partyOn = modules.includes('party');
    const isSelf = relation === 'self';
    const emptyBlocks = new Set(
        isSelf
            ? Object.entries({
                  about: !profile.about,
                  track: !profileTrack,
                  platforms:
                      !profile.platforms?.steam &&
                      !profile.platforms?.ids?.length,
                  setup: !setupFilled(setup),
                  stream_schedule: !streamSchedule?.length,
                  characters: asList(characters).length === 0,
              })
                  .filter(([, empty]) => empty)
                  .map(([key]) => key)
            : [],
    );
    const [section, setSection] = useState<ProfileSection>('main');
    const wishlistVisibility =
        ((auth.user as { wishlist_visibility?: string } | null)
            ?.wishlist_visibility as 'all' | 'friends' | 'none' | undefined) ??
        'friends';
    const statusOn = usePlugin('status_emoji');
    const gamerIdsOn = usePlugin('gamer_ids');
    const profileTrackOn = usePlugin('profile_track');
    const pixelOn = usePlugin('pixel_avatar');
    const duelsOn = usePlugin('duels');
    const videoCoverOn = usePlugin('plus_video_cover');
    const [statusOpen, setStatusOpen] = useState(false);
    const [reportOpen, setReportOpen] = useState(false);
    const [toolsOpen, setToolsOpen] = useState(false);
    const [detailsOpen, setDetailsOpen] = useState(false);
    const reduce = useReducedMotion();
    // Профіль відкритий гостям і пошуковикам — замість дій лише запрошення приєднатися.
    const preview = useProfilePreview();
    const previewOn = usePlugin('profile_preview');
    const guest = !auth.user || preview === 'guest';
    // Кольори ефекту шапки: кольори сторінки, інакше колір ніку, інакше акцент сайту.
    const headerColors = profile.accent?.length
        ? profile.accent
        : profile.plus?.name?.length
          ? [...profile.plus.name, '#a855f7']
          : ['#6366f1', '#a855f7', '#22d3ee'];
    const nameProps = profile.plus
        ? plusNameProps(profile.plus)
        : {
              style: cosmeticNameStyle(profile.cosmetics),
              className: undefined,
          };
    // Відеофон учасника GameCon+ замінює фон сайту, поки відкрита його сторінка.
    useEffect(() => {
        setPageBackgroundVideo(profile.background_video ?? null);

        return () => setPageBackgroundVideo(null);
    }, [profile.background_video]);
    const charactersOn = usePlugin('rp_characters');
    const liveOn = useFeature('live');
    const recordingsOn = usePlugin('broadcast_recordings');
    const playingOn = useFeature('playing');
    // Роль команди: назва з Адмінка → Команда → Ролі, інакше — загальна.
    const roleBadge =
        profile.staff_title?.name ??
        (profile.role === 'admin'
            ? tr('Адміністратор')
            : profile.role === 'moderator'
              ? tr('Модератор')
              : null);

    return (
        <ProfilePreviewFrame>
            <Head title={profile.name} />

            {/* Шапка профілю: чиста обкладинка, під нею — аватар, ім’я й дії. Тексту на фото немає. */}
            <section className="gc-web-profile gc-ph gc-solid">
                <div className="gc-ph-cover" aria-hidden>
                    {profile.cover_video_url && !reduce ? (
                        <video
                            src={profile.cover_video_url}
                            poster={
                                profile.skin_image ||
                                profile.cover_url ||
                                undefined
                            }
                            autoPlay
                            muted
                            loop
                            playsInline
                        />
                    ) : profile.skin_image || profile.cover_url ? (
                        <img
                            src={
                                profile.skin_image ||
                                profile.cover_url ||
                                undefined
                            }
                            alt=""
                            onError={(e) => {
                                e.currentTarget.hidden = true;
                            }}
                        />
                    ) : (
                        <div
                            className="gc-ph-cover__empty"
                            style={
                                profile.accent
                                    ? {
                                          backgroundImage: `linear-gradient(120deg, ${profile.accent.join(', ')})`,
                                      }
                                    : undefined
                            }
                        />
                    )}
                    {/* Візерунок скіна профілю чи теми GameCon+ — тонко поверх обкладинки. */}
                    {profile.pattern && (
                        <div
                            className={`profile-pattern profile-pattern-${profile.pattern}`}
                        />
                    )}
                </div>
                {profile.header_fx === 'rim' && (
                    <div
                        aria-hidden
                        className="profile-rim"
                        style={{
                            backgroundImage: `linear-gradient(120deg, ${headerColors.join(', ')}, ${headerColors[0]})`,
                        }}
                    />
                )}

                {/* Дії сторінки — одним рядом у куті обкладинки. */}
                <div className="gc-ph-tools" data-on-dark>
                    {profile.skin_track?.url && (
                        <SkinMusic
                            key={profile.skin_track.url}
                            track={profile.skin_track}
                        />
                    )}
                    <Link
                        href={`/${profile.username}/card`}
                        aria-label="Game Card"
                        title="Game Card"
                    >
                        <QrCode size={18} />
                    </Link>
                    {(isSelf || !guest) && (
                        <DropdownMenu>
                            <DropdownMenuTrigger
                                aria-label={tr('Меню профілю')}
                            >
                                <Ellipsis size={20} />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                align="end"
                                className="gc-web-pop min-w-60 rounded-2xl p-2"
                            >
                                {isSelf ? (
                                    <>
                                        <DropdownMenuItem asChild>
                                            <Link href="/settings/profile">
                                                <PenLine />
                                                {tr('Редагувати профіль')}
                                            </Link>
                                        </DropdownMenuItem>
                                        {previewOn && (
                                            <DropdownMenuItem asChild>
                                                <Link
                                                    href={`/${profile.username}?as=member`}
                                                >
                                                    <Eye />
                                                    {tr('Як мене бачать')}
                                                </Link>
                                            </DropdownMenuItem>
                                        )}
                                        <DropdownMenuItem asChild>
                                            <Link href="/settings/appearance">
                                                <Settings />
                                                {tr('Налаштування')}
                                            </Link>
                                        </DropdownMenuItem>
                                        {modules.includes('quests') && (
                                            <DropdownMenuItem asChild>
                                                <Link href="/season">
                                                    <Ticket />
                                                    {tr('Сезонний пропуск')}
                                                </Link>
                                            </DropdownMenuItem>
                                        )}
                                        <DropdownMenuItem
                                            onSelect={() => {
                                                setToolsOpen(!toolsOpen);
                                                if (!toolsOpen)
                                                    requestAnimationFrame(() =>
                                                        document
                                                            .getElementById(
                                                                'profile-tools',
                                                            )
                                                            ?.scrollIntoView({
                                                                block: 'nearest',
                                                            }),
                                                    );
                                            }}
                                        >
                                            <SlidersHorizontal />
                                            {tr('Інструменти сторінки')}
                                        </DropdownMenuItem>
                                    </>
                                ) : (
                                    <>
                                        {duelsOn && (
                                            <DropdownMenuItem asChild>
                                                <Link
                                                    href={`/duels?to=${profile.username}`}
                                                >
                                                    <Swords />
                                                    {tr('Викликати на дуель')}
                                                </Link>
                                            </DropdownMenuItem>
                                        )}
                                        <DropdownMenuItem asChild>
                                            <Link
                                                href={`/plus?gift=${profile.username}#gift`}
                                            >
                                                <Gift />
                                                {tr('Подарувати GameCon+')}
                                            </Link>
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onSelect={() =>
                                                router.post(
                                                    `/block/${profile.username}`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                        >
                                            <Ban />
                                            {blocked
                                                ? tr('Зняти обмеження')
                                                : tr('Обмежити')}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onSelect={() => setReportOpen(true)}
                                        >
                                            <Flag />
                                            {tr('Поскаржитися')}
                                        </DropdownMenuItem>
                                    </>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>
                {!guest && !isSelf && (
                    <ReportDialog
                        target={{
                            type: 'user',
                            username: profile.username,
                            name: profile.name,
                        }}
                        open={reportOpen}
                        onOpenChange={setReportOpen}
                    />
                )}

                <div className="gc-ph-body">
                    <div className="gc-ph-avatar gc-art-landing group">
                        <UserAvatar
                            user={profile}
                            size="xl"
                            className="!size-full !text-3xl"
                        />
                        {isSelf && (
                            <Uploader
                                field="avatar"
                                url="/me/avatar"
                                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition group-hover:opacity-100 focus-within:opacity-100"
                            >
                                <Camera className="size-5" />
                            </Uploader>
                        )}
                    </div>

                    <div className="gc-ph-who">
                        <div className="flex min-w-0 items-center gap-1.5">
                            <h1
                                className={cn('truncate', nameProps.className)}
                                style={nameProps.style}
                            >
                                {profile.alias || profile.name}
                            </h1>
                            {profile.is_verified && (
                                <VerifiedBadge
                                    kind={profile.verified_kind}
                                    className="size-[18px] shrink-0"
                                />
                            )}
                            {profile.plus && (
                                <Link
                                    href="/plus"
                                    title="GameCon+"
                                    className="inline-flex shrink-0"
                                >
                                    <PlusBadge className="size-[15px]" />
                                </Link>
                            )}
                            {liveOn && stream?.live && <LiveBadge />}
                        </div>
                        <p className="gc-ph-handle">
                            @{profile.username} ·{' '}
                            {profile.is_online ? (
                                <span className="gc-ph-online">
                                    {tr('онлайн')}
                                </span>
                            ) : (
                                lastSeen(profile.last_seen_at, profile.gender)
                            )}
                        </p>
                        {statusOn &&
                            (isSelf ||
                                profile.status ||
                                profile.status_emoji) && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (isSelf) setStatusOpen(true);
                                    }}
                                    disabled={!isSelf}
                                    className="gc-ph-status"
                                >
                                    <span aria-hidden>
                                        {profile.status_emoji || '😊'}
                                    </span>
                                    <span className="min-w-0 truncate">
                                        {profile.status ||
                                            (isSelf
                                                ? tr('Встановити статус')
                                                : '')}
                                        {profile.status_until &&
                                            ` · ${statusUntilLabel(profile.status_until)}`}
                                    </span>
                                </button>
                            )}
                        {isSelf && statusOn && (
                            <StatusDialog
                                user={profile}
                                open={statusOpen}
                                onOpenChange={setStatusOpen}
                            />
                        )}
                    </div>

                    <div
                        className={cn(
                            'gc-ph-actions',
                            !isSelf && 'gc-ph-actions--wide',
                        )}
                    >
                        {isSelf ? (
                            <Link
                                href="/settings/profile"
                                className="gc-ph-btn"
                            >
                                <PenLine className="size-4" />
                                {tr('Редагувати')}
                            </Link>
                        ) : guest ? (
                            <Link
                                href="/register"
                                className="gc-ph-btn gc-ph-btn--main"
                            >
                                <UserPlus className="size-4" />
                                {tr('Приєднатися')}
                            </Link>
                        ) : (
                            <>
                                <FriendButton
                                    username={profile.username}
                                    relation={relation}
                                />
                                {modules.includes('messages') && canMessage && (
                                    <Link
                                        href={`/messages/with/${profile.username}${
                                            relation === 'friends' &&
                                            birthdayToday
                                                ? `?text=${encodeURIComponent(tr('З днем народження!'))}`
                                                : ''
                                        }`}
                                        className="gc-ph-btn"
                                    >
                                        {relation === 'friends' &&
                                        birthdayToday ? (
                                            <>
                                                <Cake className="size-4" />
                                                {tr('Привітати')}
                                            </>
                                        ) : (
                                            <>
                                                <MessageCircle className="size-4" />
                                                {tr('Написати')}
                                            </>
                                        )}
                                    </Link>
                                )}
                                {profile.has_tiers && (
                                    <SupportAuthorButton
                                        username={profile.username}
                                        name={profile.name}
                                    />
                                )}
                            </>
                        )}
                    </div>
                </div>

                <ProfileBentoStats
                    stats={safeStats}
                    audio={audio}
                    isSelf={isSelf}
                    photosHref={photosHref}
                />

                {/* 4. Ролі / ранг + ігри / соцмережі — рівні ряди, на телефоні з перенесенням */}
                <div className="gc-ph-chips">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <CosmeticBadge
                            cosmetics={profile.cosmetics}
                            className="!h-7 !w-7"
                        />
                        <span className="inline-flex h-7 shrink-0 items-center">
                            <AffiliationBadges
                                badges={profile.badges}
                                size={24}
                            />
                        </span>
                        {!roleBadge && profile.title && (
                            <UserTitle
                                user={{ title: profile.title }}
                                className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                            />
                        )}
                        <UserRoles
                            roles={profile.roles}
                            className="flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                        />
                        {roleBadge && (
                            <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-gold/30 bg-gold/10 px-2.5 text-[11px] font-medium text-gold">
                                <ShieldCheck className="size-3" /> {roleBadge}
                            </span>
                        )}
                        <Deferred data="questPoints" fallback={<span hidden />}>
                            {questPoints !== null && questPoints > 0 ? (
                                <span
                                    title={tr('Очки за виконані завдання')}
                                    className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-amber-400/10 px-2.5 text-[11px] font-medium text-amber-300 tabular-nums"
                                >
                                    <Coins className="size-3.5" />
                                    {tr('{n} очок', {
                                        n: questPoints.toLocaleString('uk-UA'),
                                    })}
                                </span>
                            ) : null}
                        </Deferred>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
                        <ErrorBoundary fallback={null}>
                            <Deferred
                                data="tieredBadges"
                                fallback={<span hidden />}
                            >
                                <span className="contents [&_*]:!h-7 [&_a]:shrink-0 [&_button]:shrink-0">
                                    <BadgeStrip
                                        badges={safeTieredBadges}
                                        isSelf={isSelf}
                                    />
                                </span>
                            </Deferred>
                        </ErrorBoundary>
                        {safeLinkedAccounts.map((a) =>
                            a.href ? (
                                <a
                                    key={a.kind}
                                    href={a.href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--gc-l2)] px-2.5 text-[11px] text-white/75 transition hover:text-white"
                                >
                                    <Link2 className="size-3.5" />
                                    {a.label}
                                </a>
                            ) : null,
                        )}
                        {profile.looking_for_group && (
                            <span className="inline-flex h-7 shrink-0 items-center rounded-lg bg-[var(--gc-l2)] px-2.5 text-[11px] font-medium text-white">
                                {tr('Шукаю групу')}
                            </span>
                        )}
                        {ready && (
                            <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-400/10 px-2.5 text-[11px] font-semibold text-emerald-300">
                                <span className="size-1.5 rounded-full bg-emerald-400" />
                                {ready.game
                                    ? tr('Готовий грати в {game}', {
                                          game: ready.game.name,
                                      })
                                    : tr('Готовий грати зараз')}
                            </span>
                        )}
                        {profile.pin && (
                            <Link
                                href={profile.pin.href}
                                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--gc-l2)] px-2.5 text-[11px] text-white/80"
                            >
                                <span className="text-white/40">
                                    {tr(profile.pin.hint)}
                                </span>
                                {profile.pin.title}
                            </Link>
                        )}
                        {profile.playing && playingOn && (
                            <PlayingBadge
                                playing={profile.playing}
                                className="h-7 min-w-0 py-0"
                            />
                        )}
                        {profile.playing && playingOn && !isSelf && (
                            <JoinGameButton
                                playing={profile.playing}
                                className="h-7"
                            />
                        )}
                        {!guest && (
                            <ErrorBoundary fallback={null}>
                                <ProfileSocialStrip
                                    username={profile.username}
                                />
                            </ErrorBoundary>
                        )}
                    </div>
                    <ErrorBoundary fallback={null}>
                        <Deferred data="together" fallback={<span hidden />}>
                            <WatchedTogether
                                key={profile.id}
                                people={safeTogether}
                                isSelf={isSelf}
                                hiddenForOthers={togetherOff}
                            />
                        </Deferred>
                    </ErrorBoundary>
                    <ErrorBoundary fallback={null}>
                        <Deferred
                            data="compatibility"
                            fallback={<span hidden />}
                        >
                            {compatibility && compatibility.score > 0 ? (
                                <CompatibilityChip data={compatibility} />
                            ) : null}
                        </Deferred>
                    </ErrorBoundary>
                    {profile.alias && (
                        <p className="text-xs text-white/45">{profile.name}</p>
                    )}
                    {profile.note && (
                        <p className="text-xs text-white/60">
                            {formatText(profile.note)}
                        </p>
                    )}
                </div>

                {/* Шестерня: інструменти + зміна обкладинки (функція лишається, банера немає). */}
                <AnimatePresence initial={false}>
                    {isSelf && toolsOpen && (
                        <motion.div
                            id="profile-tools"
                            initial={
                                reduce
                                    ? { opacity: 0 }
                                    : { opacity: 0, height: 0 }
                            }
                            animate={
                                reduce
                                    ? { opacity: 1 }
                                    : { opacity: 1, height: 'auto' }
                            }
                            exit={
                                reduce
                                    ? { opacity: 0 }
                                    : { opacity: 0, height: 0 }
                            }
                            className="overflow-hidden"
                        >
                            <div className="mb-3 flex flex-wrap gap-2 px-4">
                                {!profile.is_private && (
                                    <EmbedButton
                                        path={`/widget/u/${profile.username}`}
                                    />
                                )}
                                <AuthorStatsButton />
                                {pixelOn && (
                                    <Link
                                        href="/settings/pixel-avatar"
                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                                    >
                                        <Grid3x3 className="size-3.5" />
                                        {tr('Піксель-аватар')}
                                    </Link>
                                )}
                                <Uploader
                                    field="cover"
                                    url="/me/cover"
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                                >
                                    <Camera className="size-3.5" />
                                    {tr('Змінити обкладинку')}
                                </Uploader>
                                {videoCoverOn &&
                                    new Date(
                                        auth.user?.plus_until ?? 0,
                                    ).getTime() > Date.now() && (
                                        <>
                                            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]">
                                                <Video className="size-3.5" />
                                                {profile.cover_video_url
                                                    ? tr('Інше відео')
                                                    : tr('Відеообкладинка')}
                                                <input
                                                    type="file"
                                                    accept="video/mp4,video/webm"
                                                    hidden
                                                    onChange={(event) => {
                                                        const file =
                                                            event.target
                                                                .files?.[0];
                                                        if (file)
                                                            router.post(
                                                                '/me/cover-video',
                                                                {
                                                                    video: file,
                                                                },
                                                                {
                                                                    forceFormData: true,
                                                                    preserveScroll: true,
                                                                },
                                                            );
                                                    }}
                                                />
                                            </label>
                                            {profile.cover_video_url && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        router.delete(
                                                            '/me/cover-video',
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        )
                                                    }
                                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[var(--gc-l2)] px-3 text-xs font-semibold text-white transition hover:bg-[var(--gc-l3)]"
                                                >
                                                    <X className="size-3.5" />
                                                    {tr('Прибрати відео')}
                                                </button>
                                            )}
                                        </>
                                    )}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* 5. Спойлер «Детальна інформація» */}
                {(friendsSince ||
                    profile.phone ||
                    profile.gender ||
                    profile.city ||
                    profile.birthday ||
                    profile.website ||
                    profile.joined_at ||
                    (profile.languages?.length ?? 0) > 0) && (
                    <div className="gc-ph-details">
                        <button
                            type="button"
                            data-preview-ok
                            onClick={() => setDetailsOpen((v) => !v)}
                            aria-expanded={detailsOpen}
                            className="gc-ph-details__row"
                        >
                            <span className="flex min-w-0 items-center gap-1.5 truncate">
                                {profile.city && (
                                    <>
                                        <MapPin className="size-3.5 shrink-0 text-sky-400" />
                                        <span className="truncate">
                                            {profile.city}
                                        </span>
                                    </>
                                )}
                                {profile.city && profile.birthday && (
                                    <span className="text-white/25">•</span>
                                )}
                                {profile.birthday && (
                                    <>
                                        <Cake className="size-3.5 shrink-0 text-gc-pink" />
                                        <span className="truncate">
                                            {formatDate(
                                                profile.birthday,
                                                false,
                                            )}
                                        </span>
                                    </>
                                )}
                                {!profile.city && !profile.birthday && (
                                    <span>{tr('Детальна інформація')}</span>
                                )}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1 text-white/50">
                                {tr('Докладніше')}
                                <ChevronDown
                                    className={cn(
                                        'size-3.5 transition-transform',
                                        detailsOpen && 'rotate-180',
                                    )}
                                />
                            </span>
                        </button>
                        <AnimatePresence initial={false}>
                            {detailsOpen && (
                                <motion.div
                                    initial={
                                        reduce
                                            ? { opacity: 0 }
                                            : { opacity: 0, height: 0 }
                                    }
                                    animate={
                                        reduce
                                            ? { opacity: 1 }
                                            : { opacity: 1, height: 'auto' }
                                    }
                                    exit={
                                        reduce
                                            ? { opacity: 0 }
                                            : { opacity: 0, height: 0 }
                                    }
                                    className="overflow-hidden"
                                >
                                    <div className="grid grid-cols-2 gap-3 pt-1 pb-3 text-[13px] text-[var(--gc-text-2)]">
                                        {(profile.gender === 'male' ||
                                            profile.gender === 'female') && (
                                            <span>
                                                {profile.gender === 'male'
                                                    ? tr('Стать: чоловіча')
                                                    : tr('Стать: жіноча')}
                                            </span>
                                        )}
                                        {friendsSince && (
                                            <span className="col-span-2 inline-flex items-center gap-1.5">
                                                <CalendarDays className="size-3.5" />
                                                {anniversary
                                                    ? tr(
                                                          'Річниця дружби · {years}',
                                                          {
                                                              years: anniversaryYears,
                                                          },
                                                      )
                                                    : tr('Друзі з {date}', {
                                                          date: formatDate(
                                                              friendsSince,
                                                              false,
                                                          ),
                                                      })}
                                            </span>
                                        )}
                                        {profile.phone &&
                                            (profile.phone.can_call ? (
                                                <Link
                                                    href={`/phone?dial=${encodeURIComponent(profile.phone.number)}`}
                                                    title={tr('Набрати номер')}
                                                    className="inline-flex items-center rounded-lg transition hover:opacity-80"
                                                >
                                                    <PhoneBadge
                                                        phone={profile.phone}
                                                        size="sm"
                                                    />
                                                </Link>
                                            ) : (
                                                <PhoneBadge
                                                    phone={profile.phone}
                                                    size="sm"
                                                />
                                            ))}
                                        {profile.website && (
                                            <a
                                                href={profile.website}
                                                target="_blank"
                                                rel="noreferrer nofollow"
                                                className="inline-flex min-w-0 items-center gap-1.5 hover:text-white"
                                            >
                                                <Globe className="size-3.5 shrink-0 text-gc-cyan" />
                                                <span className="truncate">
                                                    {profile.website.replace(
                                                        /^https?:\/\//,
                                                        '',
                                                    )}
                                                </span>
                                            </a>
                                        )}
                                        {(profile.languages?.length ?? 0) >
                                            0 && (
                                            <div className="col-span-2 flex flex-wrap gap-1.5">
                                                {profile.languages?.map(
                                                    (code) => (
                                                        <span
                                                            key={code}
                                                            className="rounded-lg bg-[var(--gc-l2)] px-2 py-0.5 text-[11px] text-white/70"
                                                        >
                                                            {languageName(
                                                                code,
                                                                LOCALE,
                                                            )}
                                                        </span>
                                                    ),
                                                )}
                                            </div>
                                        )}
                                        {profile.joined_at && (
                                            <span className="col-span-2 inline-flex items-center gap-1.5 text-white/50">
                                                <CalendarDays className="size-3.5 text-white/40" />
                                                {tr('В GameCon з')}{' '}
                                                {formatDate(profile.joined_at)}
                                            </span>
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                )}
            </section>

            {!canSeeContent ? (
                <div className="mt-5">
                    <EmptyState
                        icon={Lock}
                        title={
                            limited
                                ? tr('Перегляд обмежено')
                                : tr('Це закритий профіль')
                        }
                        text={
                            limited
                                ? tr('Власник сторінки показує вам менше.')
                                : tr(
                                      'Додайте {first_name} у друзі, щоб бачити записи, фото та інформацію.',
                                      { first_name: profile.first_name },
                                  )
                        }
                    />
                </div>
            ) : (
                <>
                    <ProfileSectionTabs
                        value={section}
                        onChange={setSection}
                        wishlist={wishlistVisible}
                    />
                    {section !== 'main' && (
                        <div className="mt-4">
                            {/* key + ErrorBoundary: зміна вкладки не лишає stale-дані й не валить увесь профіль. */}
                            <ErrorBoundary
                                key={`${section}:${profile.username}`}
                                resetKey={`${section}:${profile.username}`}
                                fallback={
                                    <EmptyState
                                        icon={Gamepad2}
                                        title={tr('Не вдалося відкрити розділ')}
                                        text={tr(
                                            'Спробуйте ще раз або поверніться на Головне.',
                                        )}
                                    />
                                }
                            >
                                <ProfileSectionBody
                                    key={`${section}:${profile.username}`}
                                    section={section}
                                    username={profile.username}
                                    isSelf={isSelf}
                                    visibility={wishlistVisibility}
                                />
                            </ErrorBoundary>
                        </div>
                    )}
                    {section === 'main' &&
                        clipShowcase &&
                        clipShowcase.length > 0 && (
                            <ErrorBoundary fallback={null}>
                                <ClipShowcase
                                    key={profile.id}
                                    clips={clipShowcase}
                                    isSelf={isSelf}
                                />
                            </ErrorBoundary>
                        )}
                    {section === 'main' && liveOn && recordingsOn && (
                        <div className="mt-4">
                            <RecordingsList
                                user={profile.id}
                                hideEmpty
                                title={tr('Записи ефірів')}
                            />
                        </div>
                    )}
                    {section === 'main' &&
                        liveOn &&
                        account?.type === 'streamer' && (
                            <ErrorBoundary fallback={null}>
                                <StreamerShowcase
                                    stream={stream ?? null}
                                    account={account}
                                    schedule={streamSchedule}
                                />
                            </ErrorBoundary>
                        )}
                    <div
                        className={cn(
                            'mt-5 flex flex-col gap-5 xl:flex-row',
                            section !== 'main' && 'hidden',
                        )}
                    >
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
                                    <ProfileVisitorsCarousel
                                        visitors={safeVisitors}
                                    />
                                </div>
                            )}
                            {liveOn &&
                                stream &&
                                account?.type !== 'streamer' && (
                                    <ProfileStream stream={stream} />
                                )}
                            {account && (
                                <ErrorBoundary fallback={null}>
                                    <AccountCard data={account} />
                                </ErrorBoundary>
                            )}
                            <MoreBlocks>
                                {filledFirst(safeBlockOrder, emptyBlocks).map(
                                    (key) => {
                                        const widgets: Record<
                                            string,
                                            ReactNode
                                        > = {
                                            // Ігрові блоки — лише в режимах, де є «Граю в…» (не в «Класиці», «Кіномані»…).
                                            track: (
                                                <Deferred
                                                    data="profileTrack"
                                                    fallback={<span hidden />}
                                                >
                                                    {(profileTrack ||
                                                        (isSelf &&
                                                            profileTrackOn)) && (
                                                        <ProfileTrack
                                                            track={profileTrack}
                                                            isSelf={
                                                                isSelf &&
                                                                profileTrackOn
                                                            }
                                                        />
                                                    )}
                                                </Deferred>
                                            ),
                                            platforms: playingOn &&
                                                profile.platforms && (
                                                    <GamerIds
                                                        steam={
                                                            profile.platforms
                                                                .steam
                                                        }
                                                        ids={
                                                            profile.platforms
                                                                .ids ?? []
                                                        }
                                                        isSelf={
                                                            isSelf && gamerIdsOn
                                                        }
                                                    />
                                                ),
                                            steam: playingOn && (
                                                <Deferred
                                                    data="steamLibrary"
                                                    fallback={<span hidden />}
                                                >
                                                    {safeSteamLibrary.length >
                                                    0 ? (
                                                        <Widget
                                                            title={tr(
                                                                'Бібліотека Steam',
                                                            )}
                                                        >
                                                            <div className="space-y-1 px-1">
                                                                {safeSteamLibrary.map(
                                                                    (game) =>
                                                                        game.href ? (
                                                                            <Link
                                                                                key={
                                                                                    game.name
                                                                                }
                                                                                href={
                                                                                    game.href
                                                                                }
                                                                                className="flex justify-between gap-3 text-sm text-white"
                                                                            >
                                                                                <span className="truncate">
                                                                                    {
                                                                                        game.name
                                                                                    }
                                                                                </span>
                                                                                <span className="text-xs text-white/40">
                                                                                    {tr(
                                                                                        '{n} год',
                                                                                        {
                                                                                            n: game.hours,
                                                                                        },
                                                                                    )}
                                                                                </span>
                                                                            </Link>
                                                                        ) : (
                                                                            <div
                                                                                key={
                                                                                    game.name
                                                                                }
                                                                                className="flex justify-between gap-3 text-sm text-white/80"
                                                                            >
                                                                                <span className="truncate">
                                                                                    {
                                                                                        game.name
                                                                                    }
                                                                                </span>
                                                                                <span className="text-xs text-white/40">
                                                                                    {tr(
                                                                                        '{n} год',
                                                                                        {
                                                                                            n: game.hours,
                                                                                        },
                                                                                    )}
                                                                                </span>
                                                                            </div>
                                                                        ),
                                                                )}
                                                            </div>
                                                        </Widget>
                                                    ) : null}
                                                </Deferred>
                                            ),
                                            steam_achievements:
                                                steamAchievements &&
                                                    canSeeContent && (
                                                        <SteamAchievements
                                                            username={
                                                                profile.username
                                                            }
                                                        />
                                                    ),
                                            matches: matchStats &&
                                                canSeeContent && (
                                                    <MatchStatsBlock
                                                        username={
                                                            profile.username
                                                        }
                                                        isSelf={isSelf}
                                                        canCompare={!guest}
                                                    />
                                                ),
                                            inventory: cs2Inventory &&
                                                canSeeContent && (
                                                    <Cs2InventoryBlock
                                                        username={
                                                            profile.username
                                                        }
                                                    />
                                                ),
                                            setup: (
                                                <Deferred
                                                    data="setup"
                                                    fallback={<span hidden />}
                                                >
                                                    {setup ? (
                                                        <MySetup
                                                            data={setup}
                                                            isSelf={isSelf}
                                                        />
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
                                                            slots={
                                                                streamSchedule
                                                            }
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
                                                        <CinemaStats
                                                            data={cinemaStats}
                                                        />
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
                                                        {formatText(
                                                            profile.about,
                                                        )}
                                                    </p>
                                                </Widget>
                                            ),
                                            characters: (
                                                <Deferred
                                                    data="characters"
                                                    fallback={<span hidden />}
                                                >
                                                    {(safeCharacters.length >
                                                        0 ||
                                                        (isSelf &&
                                                            charactersOn)) && (
                                                        <CharactersWidget
                                                            characters={
                                                                safeCharacters
                                                            }
                                                            isSelf={isSelf}
                                                        />
                                                    )}
                                                </Deferred>
                                            ),
                                            games: (
                                                <Deferred
                                                    data="backlog"
                                                    fallback={<span hidden />}
                                                >
                                                    {backlog ? (
                                                        <BacklogWidget
                                                            data={backlog}
                                                            isSelf={isSelf}
                                                        />
                                                    ) : null}
                                                    {partyOn && (
                                                        <PlayerCard
                                                            username={
                                                                profile.username
                                                            }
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
                                                        fallback={
                                                            <span hidden />
                                                        }
                                                    >
                                                        {nowPlaying ? (
                                                            <NowPlayingCard
                                                                track={
                                                                    nowPlaying
                                                                }
                                                            />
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
                                                                    {tr(
                                                                        'Аудіозаписи',
                                                                    )}
                                                                </span>
                                                                <span className="block text-xs text-white/45">
                                                                    {
                                                                        audio.tracks
                                                                    }{' '}
                                                                    {plural(
                                                                        audio.tracks,
                                                                        [
                                                                            'трек',
                                                                            'треки',
                                                                            'треків',
                                                                        ],
                                                                    )}
                                                                </span>
                                                            </span>
                                                            <span className="text-xs text-white/40 transition group-hover:text-white">
                                                                {tr(
                                                                    'Слухати →',
                                                                )}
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
                                                                {
                                                                    safeStats.mutual
                                                                }{' '}
                                                                {plural(
                                                                    safeStats.mutual,
                                                                    [
                                                                        'спільний',
                                                                        'спільні',
                                                                        'спільних',
                                                                    ],
                                                                )}
                                                            </span>
                                                        ) : undefined
                                                    }
                                                >
                                                    {safeFriends.length ===
                                                    0 ? (
                                                        <p className="px-1 text-sm text-white/45">
                                                            {tr(
                                                                'Поки немає друзів.',
                                                            )}
                                                        </p>
                                                    ) : (
                                                        <div className="grid grid-cols-3 gap-2">
                                                            {safeFriends.map(
                                                                (friend) => (
                                                                    <Link
                                                                        key={
                                                                            friend.id
                                                                        }
                                                                        href={`/${friend.username}`}
                                                                        className="flex flex-col items-center gap-1.5 rounded-2xl p-2 text-center transition hover:bg-[var(--gc-l3)]"
                                                                    >
                                                                        <UserAvatar
                                                                            user={
                                                                                friend
                                                                            }
                                                                            size="lg"
                                                                        />
                                                                        <span className="w-full truncate text-xs text-white/75">
                                                                            {
                                                                                friend.first_name
                                                                            }
                                                                        </span>
                                                                    </Link>
                                                                ),
                                                            )}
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
                                                                href={
                                                                    photosHref
                                                                }
                                                                className="text-xs text-cyan-300/80 transition hover:text-cyan-200"
                                                            >
                                                                {tr('Усі')}{' '}
                                                                {
                                                                    safeStats.photos
                                                                }
                                                            </Link>
                                                        ) : undefined
                                                    }
                                                >
                                                    <div className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-2xl">
                                                        {safePhotos.map(
                                                            (photo) => (
                                                                <Link
                                                                    key={
                                                                        photo.id
                                                                    }
                                                                    href={
                                                                        photo.href
                                                                    }
                                                                    aria-label={
                                                                        photo.alt ||
                                                                        tr(
                                                                            'Відкрити фото',
                                                                        )
                                                                    }
                                                                    className="group aspect-square overflow-hidden bg-white/5"
                                                                >
                                                                    <img
                                                                        src={
                                                                            photo.url
                                                                        }
                                                                        alt={
                                                                            photo.alt ??
                                                                            ''
                                                                        }
                                                                        loading="lazy"
                                                                        className={cn(
                                                                            'size-full object-cover transition duration-500',
                                                                            photo.is_sensitive
                                                                                ? 'scale-110 blur-2xl'
                                                                                : 'group-hover:scale-110',
                                                                        )}
                                                                    />
                                                                </Link>
                                                            ),
                                                        )}
                                                    </div>
                                                </Widget>
                                            ),
                                        };
                                        const node = widgets[key];
                                        if (!node) return null;

                                        // Віджет не валить усю сторінку — лише ховається.
                                        return (
                                            <ErrorBoundary
                                                key={key}
                                                fallback={null}
                                            >
                                                {node}
                                            </ErrorBoundary>
                                        );
                                    },
                                )}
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

                        <div
                            id="wall"
                            className="min-w-0 flex-1 scroll-mt-24 space-y-4"
                        >
                            <ErrorBoundary fallback={null}>
                                {canPost && (
                                    <PostComposer
                                        wall={isSelf ? null : profile}
                                    />
                                )}

                                {(safePosts.data?.length ?? 0) === 0 ? (
                                    <EmptyState
                                        icon={PenLine}
                                        title={tr('На стіні поки порожньо')}
                                        text={
                                            isSelf
                                                ? tr(
                                                      'Розкажіть світу щось цікаве — перший запис завжди найкращий.',
                                                  )
                                                : genderForm(profile.gender, {
                                                      male: tr(
                                                          '{first_name} ще нічого не публікував.',
                                                          {
                                                              first_name:
                                                                  profile.first_name,
                                                          },
                                                      ),
                                                      female: tr(
                                                          '{first_name} ще нічого не публікувала.',
                                                          {
                                                              first_name:
                                                                  profile.first_name,
                                                          },
                                                      ),
                                                      neutral: tr(
                                                          'Тут поки немає публікацій.',
                                                      ),
                                                  })
                                        }
                                    />
                                ) : (
                                    <InfiniteScroll
                                        data="posts"
                                        preserveUrl
                                        buffer={600}
                                        loading={<PostSkeleton />}
                                        className={cn('space-y-4')}
                                    >
                                        {(safePosts.data ?? []).some(
                                            (p) => p.is_pinned,
                                        ) && (
                                            <p className="flex items-center gap-1.5 px-1 text-xs font-semibold text-white/50">
                                                <Pin className="size-3.5" />
                                                {tr('Закріплене')}
                                            </p>
                                        )}
                                        {(safePosts.data ?? []).map(
                                            (post, i) => (
                                                <Fragment key={post.id}>
                                                    {/* Межа між закріпленими й рештою стрічки. */}
                                                    {i > 0 &&
                                                        !post.is_pinned &&
                                                        (safePosts.data ?? [])[
                                                            i - 1
                                                        ]?.is_pinned && (
                                                            <p className="px-1 pt-2 text-xs font-semibold text-white/50">
                                                                {tr(
                                                                    'Усі записи',
                                                                )}
                                                            </p>
                                                        )}
                                                    <PostCard post={post} />
                                                </Fragment>
                                            ),
                                        )}
                                    </InfiniteScroll>
                                )}
                            </ErrorBoundary>
                        </div>
                    </div>
                </>
            )}
        </ProfilePreviewFrame>
    );
}
