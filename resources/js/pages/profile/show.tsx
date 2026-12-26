import { ProfilePreviewFrame } from '@/components/profile/profile-preview';
import { useProfilePreview } from '@/lib/profile-preview';
import { SupportAuthorButton } from '@/components/billing/support-author';
import { AnimatePresence, useReducedMotion } from 'motion/react';
import { Head, InfiniteScroll, Link, usePage } from '@inertiajs/react';
import { ErrorBoundary } from '@/components/gc/error-boundary';
import type { SetupData } from '@/components/profile/my-setup';
import {
    ProfileSectionBody,
    ProfileSectionTabs,
} from '@/components/profile/profile-sections';
import type { ProfileSection } from '@/components/profile/profile-sections';
import { RecordingsList } from '@/components/recordings/recordings-list';
import {
    Pin,
    Camera,
    Cake,
    Lock,
    MessageCircle,
    PenLine,
    UserPlus,
    Gamepad2,
} from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { FriendButton } from '@/components/gc/friend-button';
import { PostCard } from '@/components/gc/post-card';
import { PostComposer } from '@/components/gc/post-composer';
import { PostSkeleton } from '@/components/gc/post-skeleton';
import { ReportDialog } from '@/components/gc/report-dialog';
import { UserAvatar } from '@/components/gc/user-avatar';
import { VerifiedBadge } from '@/components/gc/verified-badge';
import { PlusBadge, plusNameProps } from '@/components/gc/plus';
import { cosmeticNameStyle } from '@/components/season/cosmetics';
import { EmptyState } from '@/components/gc/widget';
import { StatusDialog, statusUntilLabel } from '@/components/gc/status-dialog';
import { genderForm, lastSeen } from '@/lib/format';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';
import { LiveBadge } from '@/components/streams/stream';
import { ClipShowcase } from '@/components/profile/clip-showcase';
import { StreamerShowcase } from '@/components/streams/streamer-showcase';
import { useFeature, usePlugin } from '@/lib/plugins';
import { setPageBackgroundVideo } from '@/lib/backgrounds';
import type { Props } from '@/components/profile/profile-types';
import { ProfileBentoStats } from '@/components/profile/bento-stats';
import { Uploader } from '@/components/profile/cover-uploader';
import { ProfileSide } from '@/components/profile/page-side';
import { ProfileDetails } from '@/components/profile/page-details';
import { ProfileOwnerTools } from '@/components/profile/page-owner-tools';
import { ProfileChips } from '@/components/profile/page-chips';
import { ProfileMenu } from '@/components/profile/page-menu';

const setupFilled = (setup?: SetupData | null) =>
    !!setup &&
    (Object.values(setup.pc ?? {}).some(Boolean) ||
        Object.values(setup.gear ?? {}).some(Boolean));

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
                <ProfileMenu
                    profile={profile}
                    isSelf={isSelf}
                    guest={guest}
                    previewOn={previewOn}
                    modules={modules}
                    setToolsOpen={setToolsOpen}
                    toolsOpen={toolsOpen}
                    duelsOn={duelsOn}
                    blocked={blocked}
                    setReportOpen={setReportOpen}
                />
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
                <ProfileChips
                    profile={profile}
                    roleBadge={roleBadge}
                    questPoints={questPoints}
                    safeTieredBadges={safeTieredBadges}
                    isSelf={isSelf}
                    safeLinkedAccounts={safeLinkedAccounts}
                    ready={ready}
                    playingOn={playingOn}
                    guest={guest}
                    safeTogether={safeTogether}
                    togetherOff={togetherOff}
                    compatibility={compatibility}
                />

                {/* Шестерня: інструменти + зміна обкладинки (функція лишається, банера немає). */}
                <AnimatePresence initial={false}>
                    {isSelf && toolsOpen && (
                        <ProfileOwnerTools
                            reduce={reduce}
                            profile={profile}
                            pixelOn={pixelOn}
                            videoCoverOn={videoCoverOn}
                            auth={auth}
                        />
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
                    <ProfileDetails
                        setDetailsOpen={setDetailsOpen}
                        detailsOpen={detailsOpen}
                        profile={profile}
                        reduce={reduce}
                        friendsSince={friendsSince}
                        anniversary={anniversary}
                        anniversaryYears={anniversaryYears}
                    />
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
                        <ProfileSide
                            guest={guest}
                            profile={profile}
                            isSelf={isSelf}
                            showVisitors={showVisitors}
                            safeVisitors={safeVisitors}
                            liveOn={liveOn}
                            stream={stream}
                            account={account}
                            safeBlockOrder={safeBlockOrder}
                            emptyBlocks={emptyBlocks}
                            profileTrack={profileTrack}
                            profileTrackOn={profileTrackOn}
                            playingOn={playingOn}
                            gamerIdsOn={gamerIdsOn}
                            safeSteamLibrary={safeSteamLibrary}
                            steamAchievements={steamAchievements}
                            canSeeContent={canSeeContent}
                            matchStats={matchStats}
                            cs2Inventory={cs2Inventory}
                            setup={setup}
                            streamSchedule={streamSchedule}
                            cinemaStats={cinemaStats}
                            cardShowcase={cardShowcase}
                            safeCharacters={safeCharacters}
                            charactersOn={charactersOn}
                            backlog={backlog}
                            partyOn={partyOn}
                            achievements={achievements}
                            audio={audio}
                            nowPlaying={nowPlaying}
                            safeStats={safeStats}
                            safeFriends={safeFriends}
                            safePhotos={safePhotos}
                            photosHref={photosHref}
                            clipShowcase={clipShowcase}
                        />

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
