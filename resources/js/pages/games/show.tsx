import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Discussions } from '@/components/discussions/discussions';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import {
    Download,
    Music2,
    MonitorCog,
    Newspaper,
    Trophy,
    Hash,
    Wallpaper,
    Tag,
    ArrowLeft,
    BookOpen,
    Clapperboard,
    Building2,
    CalendarDays,
    Check,
    Clock,
    ExternalLink,
    Gamepad2,
    Globe,
    Images,
    Languages,
    LogIn,
    Play,
    Plus,
    ShieldCheck,
    Star,
    Swords,
    Users,
    X,
    GraduationCap,
    Gauge,
    Target,
    LayoutList,
    MessageCircleQuestion,
    ThumbsDown,
    ThumbsUp,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { EventList, GameEventForm } from '@/components/events/event-card';
import type { CalendarEvent } from '@/components/events/event-card';
import { PlayingNow } from '@/components/gc/playing';
import { FollowButton } from '@/components/gc/follow-button';
import { PinButton } from '@/components/gc/pin-button';
import { ThanksButton } from '@/components/gc/thanks-button';
import { SaveButton } from '@/components/gc/save-button';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { timeAgo } from '@/lib/format';
import type { ClanCard, GameCard, UserCard } from '@/types';
import { GameCover } from './index';
import { LOCALE, tr } from '@/lib/i18n';
import { MomentCard } from '@/components/moments/moment-card';
import type { MomentCardData } from '@/components/moments/moment-card';
import { usePlugin } from '@/lib/plugins';
import { GameReviews } from '@/components/games/game-reviews';
import { ReleaseCountdown } from '@/components/games/release-countdown';
import { GamePrices } from '@/components/games/game-prices';
import { PcCheck } from '@/components/games/pc-check';
import { GameNews } from '@/components/games/game-news';
import { GameLeaderboard } from '@/components/games/game-leaderboard';
import { GameMentors } from '@/components/games/game-mentors';
import { GameGoals } from '@/components/games/game-goals';
import { FpsReports } from '@/components/games/fps-reports';
import { GameQa } from '@/components/games/game-qa';
import { MyGameAchievements } from '@/components/games/my-achievements';
import type { LeaderboardData } from '@/components/games/game-leaderboard';
import { GameSoundtracks } from '@/components/games/game-soundtracks';
import type { Soundtrack } from '@/components/games/game-soundtracks';
import { BacklogPicker } from '@/components/games/backlog';
import type { BacklogStatus } from '@/components/games/backlog';
import { CommunityRating } from '@/components/games/community-rating';
import type { CommunityRatingData } from '@/components/games/community-rating';

type Details = {
    summary?: string;
    storyline?: string;
    screenshots?: string[];
    artworks?: string[];
    videos?: { id: string; name: string }[];
    developers?: string[];
    publishers?: string[];
    engines?: string[];
    franchises?: string[];
    themes?: string[];
    perspectives?: string[];
    multiplayer?: {
        online_max?: number;
        offline_max?: number;
        online_coop_max?: number;
        offline_coop_max?: number;
        online_coop?: boolean;
        offline_coop?: boolean;
        lan?: boolean;
        campaign_coop?: boolean;
        split_screen?: boolean;
        drop_in?: boolean;
    };
    age_ratings?: string[];
    release_dates?: { platform: string; date: string | null }[];
    languages?: {
        name: string;
        audio: boolean;
        subtitles: boolean;
        interface: boolean;
    }[];
    websites?: { kind: string; label: string; url: string }[];
    ratings?: {
        critics?: number;
        critics_count?: number;
        players?: number;
        players_count?: number;
        total?: number;
        total_count?: number;
    };
    hypes?: number;
    time_to_beat?: { hastily?: number; normally?: number; completely?: number };
    igdb_url?: string;
};

type PosterPalette = {
    base: string;
    accent: string;
    soft: string;
    swatches: Record<string, string>;
} | null;

type Props = {
    palette?: PosterPalette;
    game: GameCard & {
        genres: string[];
        modes: { key: string; label: string }[];
        released: string | null;
        rating: number | null;
        links: { store: string; label: string; url: string }[];
        collections: string[];
        details: Details;
    };
    similar: GameCard[];
    clans: ClanCard[];
    features: Record<string, boolean>;
    playing_now: UserCard[];
    playing_count: number;
    events: CalendarEvent[];
    event_types: Record<string, string>;
    can_add_event: boolean;
    saved: boolean;
    following: boolean;
    pinned: boolean;
    steam_friends: UserCard[];
    leaderboard?: LeaderboardData | null;
    tagged_posts?: {
        id: number;
        body: string;
        author: UserCard;
        created_at: string;
        likes_count: number;
    }[];
    community_rating: CommunityRatingData | null;
    backlog?: BacklogStatus | null;
    backlog_on?: boolean;
    page_title?: string;
    /** Жанр → адреса його добірки (лише якщо така є). */
    genre_links?: Record<string, string>;
    wallpapers?: string[];
    soundtracks?: Soundtrack[] | null;
    can_curate: boolean;
    guides: {
        id: number;
        title: string;
        body: string;
        created_at: string;
        user: UserCard | null;
        mine: boolean;
        thanks?: number;
        thanked?: boolean;
        can_thank?: boolean;
        /** Корисність (№259). */
        helpful?: number;
        unhelpful?: number;
        my_vote?: boolean | null;
        can_vote?: boolean;
    }[];
    moments?: MomentCardData[];
    /** Скільки публічних скриншотів гри в «Скриншотах». */
    screenshots?: number;
};

const STORE_STYLE: Record<string, string> = {
    steam: 'bg-[#1b2838] hover:bg-[#2a475e]',
    gplay: 'bg-[#01875f] hover:bg-[#03a374]',
    appstore: 'bg-[#0a84ff] hover:bg-[#3a9bff]',
    epic: 'bg-[#2a2a2a] hover:bg-[#3a3a3a]',
};

const date = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString(LOCALE) : '—';

function Section({
    title,
    icon: Icon,
    children,
}: {
    title: string;
    icon: typeof Users;
    children: ReactNode;
}) {
    return (
        <section className="gc-solid mt-4 rounded-2xl p-3.5 sm:p-4">
            <div className="mb-3 flex items-center gap-2">
                <Icon className="size-4 text-sky-400" />
                <h2 className="font-display text-base font-semibold text-white">
                    {title}
                </h2>
            </div>
            {children}
        </section>
    );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
    return (
        <div className="gc-solid-2 rounded-2xl p-3">
            <p className="text-xs text-white/40">{label}</p>
            <p className="mt-0.5 text-sm text-white/85">{value}</p>
        </div>
    );
}

function Score({
    label,
    value,
    count,
}: {
    label: string;
    value?: number;
    count?: number;
}) {
    if (!value) return null;
    const tone =
        value >= 75
            ? 'text-emerald-300'
            : value >= 50
              ? 'text-amber-200'
              : 'text-red-400';

    return (
        <div className="gc-solid-2 rounded-2xl p-3 text-center">
            <p
                className={cn(
                    'font-display text-xl font-semibold sm:text-2xl',
                    tone,
                )}
            >
                {value}
            </p>
            <p className="text-xs text-white/55">{label}</p>
            {count ? (
                <p className="text-xs text-white/35">
                    {tr('{n} оцінок', { n: count })}
                </p>
            ) : null}
        </div>
    );
}

function GuideForm({ slug }: { slug: string }) {
    const form = useForm({ title: '', body: '' });

    return (
        <form
            className="mb-4 space-y-2"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(`/games/${slug}/guides`, {
                    preserveScroll: true,
                    onSuccess: () => form.reset(),
                });
            }}
        >
            <input
                value={form.data.title}
                maxLength={80}
                onChange={(event) => form.setData('title', event.target.value)}
                placeholder={tr('Назва гайду')}
                className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/30"
            />
            <textarea
                value={form.data.body}
                maxLength={5000}
                rows={4}
                onChange={(event) => form.setData('body', event.target.value)}
                placeholder={tr('Коротко: як почати, що зібрати, чого уникати')}
                className="input-glass w-full rounded-xl px-3 py-2 text-sm text-white placeholder:text-white/30"
            />
            <button
                type="submit"
                disabled={form.processing}
                className="btn-glow h-10 rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
            >
                {tr('Опублікувати гайд')}
            </button>
        </form>
    );
}

/** Сторінка гри: опис, медіа, мультиплеєр, рейтинги, компанії, мови, магазини, спільнота й клани. */
/**
 * Акцент сайту на сторінці гри — з постера (свотчі Palette API, порахував сервер).
 * Змінні перевизначаються лише всередині сторінки, тож кнопки, мітки й посилання беруть колір гри.
 */
function paletteStyle(palette: PosterPalette): CSSProperties | undefined {
    if (!palette) return undefined;

    return {
        '--color-gc-blue': palette.accent,
        '--color-gc-indigo': palette.accent,
        '--color-gc-purple': palette.soft,
        '--color-gc-pink': palette.accent,
        '--color-gc-lilac-200': palette.soft,
        '--color-gc-lilac-300': palette.soft,
        '--color-gc-lilac-400': palette.accent,
        '--color-gc-lilac-500': palette.accent,
        '--primary': palette.accent,
        '--ring': palette.accent,
        '--gc-gradient': `linear-gradient(120deg, ${palette.accent}, ${palette.soft})`,
    } as CSSProperties;
}

/** Матове «рідке скло» для кнопок під постером. */
const POSTER_GLASS =
    'h-10 rounded-xl  bg-gc-indigo/[0.14] px-3.5 text-white  backdrop-blur-xl backdrop-saturate-150 hover:bg-gc-indigo/25';

export default function GameShow({
    palette = null,
    game,
    similar,
    clans,
    features,
    playing_now,
    playing_count,
    events,
    event_types,
    can_add_event,
    saved,
    following,
    pinned,
    guides,
    steam_friends,
    leaderboard = null,
    tagged_posts = [],
    community_rating,
    backlog = null,
    backlog_on = false,
    page_title,
    genre_links = {},
    wallpapers = [],
    soundtracks = null,
    can_curate,
    moments = [],
    screenshots = 0,
}: Props) {
    const d = game.details ?? {};
    // Гість бачить сторінку гри (відкрита пошуковикам), але без дій — лише запрошення увійти.
    const guest = !usePage().props.auth.user;
    // Розділи режиму людини: клани й події гри — лише коли вони є в режимі.
    const activeModules = usePage().props.modules ?? [];
    const sectionOn = (key: string) =>
        guest || activeModules.length === 0 || activeModules.includes(key);
    const guidesOn = usePlugin('game_guides');
    const dealsOn = usePlugin('game_deals');
    const pcCheckOn = usePlugin('pc_check');
    const onSteam = game.links.some((l) => l.store === 'steam');
    // Магазин чи Steam не відповіли — блок зникає цілком, без порожньої рамки.
    const [pricesFailed, setPricesFailed] = useState(false);
    const newsOn = usePlugin('steam_patch_news');
    const qaOn = usePlugin('game_qa');
    const reviewsOn = usePlugin('game_reviews');
    const releaseOn = usePlugin('release_alerts');
    const mentorsOn = usePlugin('game_mentors');
    const tierOn = usePlugin('tier_lists');
    const goalsOn = usePlugin('game_goals');
    const fpsOn = usePlugin('fps_reports');
    const achievementsOn = usePlugin('steam_achievements');
    const [newsEmpty, setNewsEmpty] = useState(false);
    const hideNews = useCallback(() => setNewsEmpty(true), []);
    const [pcFailed, setPcFailed] = useState(false);
    const hidePrices = useCallback(() => setPricesFailed(true), []);
    const hidePc = useCallback(() => setPcFailed(true), []);
    const [video, setVideo] = useState<string | null>(null);
    const [shot, setShot] = useState<string | null>(null);
    const mp = d.multiplayer ?? {};
    const mpFacts: [string, string][] = [
        ...(mp.online_max
            ? [
                  [
                      tr('Онлайн'),
                      tr('до {online_max} гравців', {
                          online_max: mp.online_max,
                      }),
                  ] as [string, string],
              ]
            : []),
        ...(mp.online_coop_max
            ? [
                  [
                      tr('Онлайн-кооператив'),
                      tr('до {online_coop_max}', {
                          online_coop_max: mp.online_coop_max,
                      }),
                  ] as [string, string],
              ]
            : []),
        ...(mp.offline_max
            ? [
                  [
                      tr('На одному пристрої'),
                      tr('до {offline_max}', { offline_max: mp.offline_max }),
                  ] as [string, string],
              ]
            : []),
        ...(mp.offline_coop_max
            ? [
                  [
                      tr('Локальний кооператив'),
                      tr('до {offline_coop_max}', {
                          offline_coop_max: mp.offline_coop_max,
                      }),
                  ] as [string, string],
              ]
            : []),
    ];
    const mpFlags = [
        mp.online_coop && tr('Онлайн-кооператив'),
        mp.offline_coop && tr('Локальний кооператив'),
        mp.campaign_coop && tr('Сюжет у кооперативі'),
        mp.lan && 'LAN',
        mp.split_screen && tr('Розділений екран'),
        mp.drop_in && tr('Вхід посеред гри'),
    ].filter(Boolean) as string[];
    const ua = d.languages?.find((l) => l.name === 'Українська');
    const beat = d.time_to_beat;

    return (
        <div className="relative isolate" style={paletteStyle(palette)}>
            {palette && (
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-[-12px] -top-6 -z-10 h-[620px] opacity-70 blur-3xl"
                    style={{
                        background: `radial-gradient(60% 55% at 25% 25%, ${palette.accent}66, transparent 70%), radial-gradient(55% 50% at 85% 45%, ${palette.soft}33, transparent 75%)`,
                    }}
                />
            )}
            <Head title={page_title ?? game.name} />
            <Link
                href="/games"
                className="mb-3 inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white"
            >
                <ArrowLeft className="size-4" /> {tr('Каталог ігор')}
            </Link>
            <div
                className="gc-solid overflow-hidden rounded-2xl"
                style={
                    palette
                        ? {
                              backgroundImage: `linear-gradient(to bottom, ${palette.base}e6, ${palette.accent}26 360px, transparent 760px)`,
                          }
                        : undefined
                }
            >
                <div className="relative flex min-h-[300px] flex-col justify-start overflow-hidden sm:min-h-[340px]">
                    <div
                        className="gc-art-landing absolute inset-0 [mask-image:linear-gradient(to_bottom,black_45%,transparent)]"
                        aria-hidden
                    >
                        {d.artworks?.[0] ? (
                            <img
                                decoding="async"
                                fetchPriority="high"
                                src={d.artworks[0]}
                                alt=""
                                className="size-full object-cover"
                            />
                        ) : (
                            <GameCover game={game} />
                        )}
                    </div>
                    <div className="scrim scrim-top scrim-dark absolute inset-x-0 top-0 h-2/3" />
                    <div data-on-dark className="relative space-y-3 p-4 sm:p-6">
                        <h1 className="font-display text-[28px] leading-[1.1] font-bold tracking-tight break-words text-white drop-shadow-[0_2px_12px_rgb(0_0_0/0.6)] sm:text-4xl">
                            {game.name}
                        </h1>
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-white/85">
                            {game.released && (
                                <span>{game.released.slice(0, 4)}</span>
                            )}
                            {releaseOn && game.released && (
                                <ReleaseCountdown date={game.released} />
                            )}
                            {game.platforms.length > 0 && (
                                <span>
                                    {game.platforms
                                        .map((p) => p.label)
                                        .join(' · ')}
                                </span>
                            )}
                            {game.rating ? (
                                <span className="inline-flex items-center gap-1">
                                    <Star className="size-3.5 fill-amber-300 text-amber-300" />
                                    {game.rating.toFixed(1)}
                                </span>
                            ) : null}
                        </p>
                        {(d.age_ratings?.length ?? 0) > 0 && (
                            <p className="flex flex-wrap gap-1.5">
                                {d.age_ratings?.map((a) => (
                                    <span
                                        key={a}
                                        className="rounded-md bg-black/20 px-1.5 py-0.5 text-xs font-medium text-white/85 backdrop-blur-md"
                                    >
                                        {a}
                                    </span>
                                ))}
                            </p>
                        )}
                    </div>
                </div>
                <div className="space-y-4 p-4 sm:p-5">
                    {guest ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <Link
                                href="/register"
                                className={cn(
                                    'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold',
                                    POSTER_GLASS,
                                )}
                            >
                                <LogIn className="size-4" />
                                {tr('Приєднатися до GameCon')}
                            </Link>
                            <span className="text-sm text-white/60">
                                {tr(
                                    'Стежте за грою, шукайте тімейтів і дивіться, хто з друзів грає.',
                                )}
                            </span>
                        </div>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            <FollowButton
                                kind="game"
                                id={game.id}
                                following={following}
                                className={POSTER_GLASS}
                            />
                            <PinButton
                                kind="game"
                                id={game.id}
                                pinned={pinned}
                                className={POSTER_GLASS}
                            />
                            <SaveButton
                                kind="game"
                                id={game.id}
                                saved={saved}
                                className={POSTER_GLASS}
                            />
                        </div>
                    )}
                    {!guest && backlog_on && (
                        <BacklogPicker slug={game.slug} initial={backlog} />
                    )}
                    {(game.modes.length > 0 || game.genres.length > 0) && (
                        <div className="flex flex-wrap gap-1.5">
                            {game.modes.map((m) => (
                                <Link
                                    key={m.key}
                                    href={`/games?mode=${m.key}`}
                                    className="rounded-lg bg-gc-indigo/20 px-2.5 py-1 text-xs text-sky-400 hover:bg-gc-indigo/30"
                                >
                                    {m.label}
                                </Link>
                            ))}
                            {game.genres.map((g) => (
                                <Link
                                    key={g}
                                    href={
                                        genre_links[g] ??
                                        `/games?genre=${encodeURIComponent(g)}`
                                    }
                                    className="gc-solid-2 rounded-lg px-2.5 py-1 text-xs text-white/70 hover:bg-white/10"
                                >
                                    {g}
                                </Link>
                            ))}
                        </div>
                    )}
                    {d.summary && (
                        <p className="text-sm whitespace-pre-line text-white/75">
                            {formatText(d.summary)}
                        </p>
                    )}
                    {game.links.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                            {game.links.map((l) => (
                                <a
                                    key={l.store + l.url}
                                    href={l.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={cn(
                                        'inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition',
                                        STORE_STYLE[l.store] ??
                                            'bg-white/[0.08] hover:bg-white/15',
                                    )}
                                >
                                    {l.label}{' '}
                                    <ExternalLink className="size-4 opacity-70" />
                                </a>
                            ))}
                        </div>
                    ) : (
                        <p className="text-sm text-white/45">
                            {tr(
                                'Посилання на магазини з’являться після наступного оновлення каталогу.',
                            )}
                        </p>
                    )}
                </div>
            </div>

            <div className="mt-4">
                <PlayingNow users={playing_now} count={playing_count} />
            </div>

            {(steam_friends.length > 0 || can_curate) && (
                <section className="gc-solid mt-4 space-y-3 rounded-2xl p-3.5 sm:p-4">
                    {steam_friends.length > 0 && (
                        <div>
                            <h2 className="font-display text-base font-semibold text-white">
                                {tr('Друзі з цією грою в Steam')}
                            </h2>
                            <p className="mt-2 text-sm text-white/70">
                                {steam_friends
                                    .map((friend) => friend.name)
                                    .join(', ')}
                            </p>
                        </div>
                    )}
                    {can_curate && (
                        <form
                            className="flex flex-wrap gap-3 text-sm text-white/80"
                            onSubmit={(event) => {
                                event.preventDefault();
                                const data = new FormData(event.currentTarget);
                                router.post(`/games/${game.slug}/collections`, {
                                    duo: data.get('duo') === 'on',
                                    evening: data.get('evening') === 'on',
                                });
                            }}
                        >
                            <label className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    name="duo"
                                    defaultChecked={game.collections.includes(
                                        'duo',
                                    )}
                                />
                                {tr('На двох')}
                            </label>
                            <label className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    name="evening"
                                    defaultChecked={game.collections.includes(
                                        'evening',
                                    )}
                                />
                                {tr('На вечір')}
                            </label>
                            <button
                                type="submit"
                                className="rounded-xl bg-white px-3 py-1.5 text-sm font-semibold text-black"
                            >
                                {tr('Зберегти добірку')}
                            </button>
                        </form>
                    )}
                </section>
            )}

            {!guest && onSteam && achievementsOn && (
                <MyGameAchievements slug={game.slug} />
            )}

            {leaderboard && leaderboard.top.length > 0 && (
                <Section title={tr('Лідерборд за 30 днів')} icon={Trophy}>
                    <GameLeaderboard data={leaderboard} />
                </Section>
            )}

            {tagged_posts.length > 0 && (
                <Section title={tr('Пишуть про гру')} icon={Hash}>
                    <ul className="divide-y divide-white/[0.06]">
                        {tagged_posts.map((post) => (
                            <li
                                key={post.id}
                                className="py-3 first:pt-0 last:pb-0"
                            >
                                <Link
                                    href={`/posts/${post.id}`}
                                    className="group flex gap-3"
                                >
                                    <UserAvatar user={post.author} size="sm" />
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-2 text-sm">
                                            <span className="font-semibold text-white">
                                                {post.author.name}
                                            </span>
                                            <span className="text-xs text-white/40">
                                                {timeAgo(post.created_at)}
                                            </span>
                                        </span>
                                        <span className="mt-0.5 line-clamp-2 text-sm text-white/70 group-hover:text-white">
                                            {formatText(post.body)}
                                        </span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                </Section>
            )}

            {goalsOn && !guest && (
                <Section title={tr('Мої цілі')} icon={Target}>
                    <GameGoals slug={game.slug} />
                </Section>
            )}

            {fpsOn && (
                <Section title={tr('FPS у гравців')} icon={Gauge}>
                    <FpsReports slug={game.slug} />
                </Section>
            )}

            {reviewsOn && (
                <div id="reviews" className="scroll-mt-24">
                    <Section title={tr('Огляди гравців')} icon={Star}>
                        <GameReviews slug={game.slug} signedIn={!guest} />
                    </Section>
                </div>
            )}

            {qaOn && (
                <div id="questions" className="scroll-mt-24">
                    <Section
                        title={tr('Питання гравців')}
                        icon={MessageCircleQuestion}
                    >
                        <GameQa slug={game.slug} />
                    </Section>
                </div>
            )}

            {mentorsOn && (
                <Section title={tr('Наставники')} icon={GraduationCap}>
                    <GameMentors slug={game.slug} gameName={game.name} />
                </Section>
            )}

            {tierOn && !guest && (
                <Link
                    href={`/tierlists?game=${game.slug}`}
                    className="gc-solid mt-4 flex items-center gap-3 rounded-2xl p-4 transition hover:bg-[var(--gc-l3)]"
                >
                    <LayoutList className="size-5 text-sky-400" />
                    <span className="flex-1 text-sm font-medium text-white">
                        {tr('Тір-листи гри')}
                    </span>
                    <span className="text-xs text-white/45">
                        {tr('Подивитися чи зробити свій')}
                    </span>
                </Link>
            )}

            {onSteam && newsOn && !newsEmpty && (
                <div id="news" className="scroll-mt-24">
                    <Section title={tr('Новини й патчі')} icon={Newspaper}>
                        <GameNews slug={game.slug} onEmpty={hideNews} />
                    </Section>
                </div>
            )}

            {!guest && onSteam && dealsOn && !pricesFailed && (
                <Section title={tr('Ціни й знижки')} icon={Tag}>
                    <GamePrices slug={game.slug} onFail={hidePrices} />
                </Section>
            )}

            {!guest && onSteam && pcCheckOn && !pcFailed && (
                <Section title={tr('Чи потягне мій ПК')} icon={MonitorCog}>
                    <PcCheck slug={game.slug} onFail={hidePc} />
                </Section>
            )}

            {(events.length > 0 || can_add_event) && (
                <section className="gc-solid mt-4 rounded-2xl p-3.5 sm:p-4">
                    <div className="mb-3 flex items-center gap-2">
                        <CalendarDays className="size-4 text-sky-400" />
                        <h2 className="flex-1 font-display text-base font-semibold text-white">
                            {tr('Події гри')}
                        </h2>
                        {sectionOn('events') && (
                            <Link
                                href="/events?kind=game"
                                className="text-sm text-sky-400 hover:text-white"
                            >
                                {tr('Календар')}
                            </Link>
                        )}
                    </div>
                    {events.length === 0 ? (
                        <p className="text-sm text-white/45">
                            {tr('Найближчих подій немає.')}
                        </p>
                    ) : (
                        <EventList events={events} />
                    )}
                    {can_add_event && (
                        <details className="gc-solid-2 mt-4 rounded-2xl p-3">
                            <summary className="cursor-pointer text-sm font-semibold text-white/80">
                                {tr('Нова подія гри')}
                            </summary>
                            <div className="mt-3">
                                <GameEventForm
                                    gameSlug={game.slug}
                                    types={event_types}
                                />
                            </div>
                        </details>
                    )}
                </section>
            )}

            {(d.videos?.length || d.screenshots?.length) && (
                <Section title={tr('Трейлери й скриншоти')} icon={Images}>
                    <div className="flex [scrollbar-width:thin] gap-2 overflow-x-auto pb-1">
                        {d.videos?.map((v) => (
                            <button
                                key={v.id}
                                type="button"
                                onClick={() => setVideo(v.id)}
                                className="group relative h-32 w-56 shrink-0 overflow-hidden rounded-2xl bg-black"
                                title={v.name}
                            >
                                <img
                                    src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`}
                                    alt=""
                                    loading="lazy"
                                    className="size-full object-cover opacity-80 transition group-hover:opacity-100"
                                />
                                <span className="absolute inset-0 flex items-center justify-center">
                                    <span className="flex size-11 items-center justify-center rounded-full bg-black/60">
                                        <Play className="size-5 fill-white text-white" />
                                    </span>
                                </span>
                                <span className="absolute inset-x-2 bottom-1.5 truncate text-left text-xs text-white/85">
                                    {v.name}
                                </span>
                            </button>
                        ))}
                        {d.screenshots?.map((s) => (
                            <button
                                key={s}
                                type="button"
                                onClick={() => setShot(s)}
                                aria-label={tr('Відкрити скриншот гри')}
                                className="h-32 w-56 shrink-0 overflow-hidden rounded-2xl bg-black"
                            >
                                <img
                                    src={s}
                                    alt=""
                                    loading="lazy"
                                    className="size-full object-cover"
                                />
                            </button>
                        ))}
                    </div>
                </Section>
            )}

            {soundtracks && (
                <Section title={tr('Музика гри')} icon={Music2}>
                    <GameSoundtracks
                        slug={game.slug}
                        initial={soundtracks}
                        readOnly={guest}
                    />
                </Section>
            )}

            {wallpapers.length > 0 && (
                <Section title={tr('Шпалери')} icon={Wallpaper}>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {wallpapers.map((url, index) => (
                            <figure
                                key={url}
                                className="group gc-solid-2 relative overflow-hidden rounded-xl"
                            >
                                <img
                                    src={url.replace(
                                        '/t_1080p/',
                                        '/t_screenshot_med/',
                                    )}
                                    alt=""
                                    loading="lazy"
                                    className="aspect-video w-full object-cover"
                                />
                                <a
                                    href={`/games/${game.slug}/wallpapers/${index}`}
                                    download
                                    className="absolute right-2 bottom-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-black/60 px-2.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-black/80"
                                >
                                    <Download className="size-3.5" />
                                    {tr('Завантажити')}
                                </a>
                            </figure>
                        ))}
                    </div>
                    <p className="mt-2 text-[11px] text-white/35">
                        {tr(
                            '1920×1080 — арти й скриншоти з каталогу IGDB. Лише для особистого використання.',
                        )}
                    </p>
                </Section>
            )}

            {(mpFacts.length > 0 || mpFlags.length > 0) && (
                <Section title={tr('Мультиплеєр')} icon={Users}>
                    {mpFacts.length > 0 && (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {mpFacts.map(([label, value]) => (
                                <Fact key={label} label={label} value={value} />
                            ))}
                        </div>
                    )}
                    {mpFlags.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                            {mpFlags.map((f) => (
                                <span
                                    key={f}
                                    className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-200"
                                >
                                    {f}
                                </span>
                            ))}
                        </div>
                    )}
                </Section>
            )}

            {d.ratings &&
                (d.ratings.critics || d.ratings.players || d.ratings.total) && (
                    <Section title={tr('Рейтинги')} icon={Star}>
                        <div className="grid grid-cols-3 gap-2">
                            <Score
                                label={tr('Загальний')}
                                value={d.ratings.total}
                                count={d.ratings.total_count}
                            />
                            <Score
                                label={tr('Критики')}
                                value={d.ratings.critics}
                                count={d.ratings.critics_count}
                            />
                            <Score
                                label={tr('Гравці')}
                                value={d.ratings.players}
                                count={d.ratings.players_count}
                            />
                        </div>
                    </Section>
                )}

            {community_rating && (
                <Section title={tr('Оцінка гравців GameCon')} icon={Star}>
                    <CommunityRating
                        slug={game.slug}
                        initial={community_rating}
                        readOnly={guest}
                    />
                </Section>
            )}

            <Section title={tr('Про гру')} icon={Gamepad2}>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {d.developers?.length ? (
                        <Fact
                            label={tr('Розробник')}
                            value={d.developers.join(', ')}
                        />
                    ) : null}
                    {d.publishers?.length ? (
                        <Fact
                            label={tr('Видавець')}
                            value={d.publishers.join(', ')}
                        />
                    ) : null}
                    {game.released && (
                        <Fact label={tr('Вихід')} value={date(game.released)} />
                    )}
                    {d.engines?.length ? (
                        <Fact
                            label={tr('Рушій')}
                            value={d.engines.join(', ')}
                        />
                    ) : null}
                    {d.franchises?.length ? (
                        <Fact
                            label={tr('Серія')}
                            value={d.franchises.join(', ')}
                        />
                    ) : null}
                    {d.perspectives?.length ? (
                        <Fact
                            label={tr('Камера')}
                            value={d.perspectives.join(', ')}
                        />
                    ) : null}
                    {d.themes?.length ? (
                        <Fact label={tr('Теми')} value={d.themes.join(', ')} />
                    ) : null}
                    {beat && (beat.normally || beat.hastily) ? (
                        <Fact
                            label={tr('Проходження')}
                            value={
                                <span className="inline-flex items-center gap-1">
                                    <Clock className="size-3.5" />
                                    {[
                                        beat.hastily &&
                                            tr('швидко {hastily} год', {
                                                hastily: beat.hastily,
                                            }),
                                        beat.normally &&
                                            tr('зазвичай {normally} год', {
                                                normally: beat.normally,
                                            }),
                                        beat.completely &&
                                            tr('на 100% {completely} год', {
                                                completely: beat.completely,
                                            }),
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            }
                        />
                    ) : null}
                    {d.hypes ? (
                        <Fact
                            label={tr('Очікують')}
                            value={tr('{hypes} гравців', { hypes: d.hypes })}
                        />
                    ) : null}
                </div>
                {d.storyline && (
                    <details className="gc-solid-2 mt-3 rounded-2xl p-3 text-sm text-white/70">
                        <summary className="flex cursor-pointer items-center gap-1.5 text-white/85">
                            <BookOpen className="size-4" /> {tr('Сюжет')}
                        </summary>
                        <p className="mt-2 whitespace-pre-line">
                            {d.storyline}
                        </p>
                    </details>
                )}
            </Section>

            {d.release_dates && d.release_dates.length > 1 && (
                <Section title={tr('Дати виходу')} icon={CalendarDays}>
                    <div className="flex flex-wrap gap-2">
                        {d.release_dates.map((r) => (
                            <span
                                key={r.platform}
                                className="gc-solid-2 rounded-xl px-3 py-1.5 text-sm text-white/75"
                            >
                                {r.platform}:{' '}
                                <span className="text-white">
                                    {date(r.date)}
                                </span>
                            </span>
                        ))}
                    </div>
                </Section>
            )}

            {d.languages && d.languages.length > 0 && (
                <Section title={tr('Мови')} icon={Languages}>
                    <p
                        className={cn(
                            'mb-3 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm',
                            ua
                                ? 'bg-emerald-500/15 text-emerald-200'
                                : 'gc-solid-2 text-white/55',
                        )}
                    >
                        <ShieldCheck className="size-4" />
                        {ua
                            ? tr('Українська: {v}', {
                                  v:
                                      [
                                          ua.interface && tr('інтерфейс'),
                                          ua.subtitles && tr('субтитри'),
                                          ua.audio && tr('озвучення'),
                                      ]
                                          .filter(Boolean)
                                          .join(', ') || tr('є'),
                              })
                            : tr('Української локалізації немає')}
                    </p>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[420px] text-xs">
                            <thead>
                                <tr className="text-white/40">
                                    <th className="py-1.5 text-left font-medium">
                                        {tr('Мова')}
                                    </th>
                                    <th className="font-medium">
                                        {tr('Інтерфейс')}
                                    </th>
                                    <th className="font-medium">
                                        {tr('Субтитри')}
                                    </th>
                                    <th className="font-medium">
                                        {tr('Озвучення')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {d.languages.map((l) => (
                                    <tr key={l.name} className="text-white/70">
                                        <td className="py-1.5">{l.name}</td>
                                        {(
                                            [
                                                'interface',
                                                'subtitles',
                                                'audio',
                                            ] as const
                                        ).map((k) => (
                                            <td key={k} className="text-center">
                                                {l[k] ? (
                                                    <Check
                                                        className="mx-auto size-4 text-emerald-300"
                                                        aria-label={tr('Так')}
                                                    />
                                                ) : (
                                                    '—'
                                                )}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Section>
            )}

            {screenshots > 0 && (
                <Link
                    href={`/screenshots?game=${game.slug}`}
                    className="gc-solid flex items-center gap-3 rounded-2xl p-4 hover:bg-[var(--gc-l3)]"
                >
                    <Images className="size-5 text-sky-400" />
                    <span className="flex-1 font-semibold text-white">
                        {tr('Скриншоти гравців')}
                    </span>
                    <span className="text-sm text-white/55 tabular-nums">
                        {screenshots}
                    </span>
                </Link>
            )}

            {moments.length > 0 && (
                <Section title={tr('Моменти')} icon={Clapperboard}>
                    <div className="grid grid-cols-1 gap-4 min-[1920px]:grid-cols-4 min-[2400px]:grid-cols-5 sm:grid-cols-2 xl:grid-cols-3">
                        {moments.map((moment) => (
                            <MomentCard key={moment.id} moment={moment} />
                        ))}
                    </div>
                    <Link
                        href={`/moments?game=${game.slug}`}
                        className="mt-4 inline-flex text-sm font-medium text-sky-400 hover:text-white"
                    >
                        {tr('Усі моменти гри →')}
                    </Link>
                </Section>
            )}

            {guidesOn && (
                <Section title={tr('Гайди')} icon={BookOpen}>
                    {!guest && <GuideForm slug={game.slug} />}
                    {guides.length === 0 ? (
                        <p className="text-sm text-white/45">
                            {tr('Гайдів ще немає. Напишіть перший.')}
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {guides.map((guide) => (
                                <article
                                    key={guide.id}
                                    className="gc-solid-2 rounded-2xl p-4"
                                >
                                    <div className="flex items-start gap-3">
                                        <div className="min-w-0 flex-1">
                                            <h3 className="font-semibold text-white">
                                                {guide.title}
                                            </h3>
                                            {guide.user && (
                                                <Link
                                                    href={`/${guide.user.username}`}
                                                    className="text-xs text-white/45 hover:text-white"
                                                >
                                                    {guide.user.name}
                                                </Link>
                                            )}
                                            <p className="mt-2 text-sm whitespace-pre-line text-white/75">
                                                {formatText(guide.body)}
                                            </p>
                                            <GuideVotes
                                                slug={game.slug}
                                                guide={guide}
                                            />
                                            {(guide.can_thank ||
                                                (guide.thanks ?? 0) > 0) && (
                                                <div className="mt-2 text-xs text-white/50">
                                                    {guide.can_thank ? (
                                                        <ThanksButton
                                                            kind="guide"
                                                            id={guide.id}
                                                            thanked={
                                                                guide.thanked ??
                                                                false
                                                            }
                                                            count={
                                                                guide.thanks ??
                                                                0
                                                            }
                                                        />
                                                    ) : (
                                                        tr('Подяк: {n}', {
                                                            n:
                                                                guide.thanks ??
                                                                0,
                                                        })
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        {guide.mine && (
                                            <button
                                                type="button"
                                                className="text-xs text-red-400 hover:text-red-400"
                                                onClick={() =>
                                                    router.delete(
                                                        `/games/${game.slug}/guides/${guide.id}`,
                                                    )
                                                }
                                            >
                                                {tr('Видалити')}
                                            </button>
                                        )}
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}
                </Section>
            )}

            {(d.websites?.length || d.igdb_url) && (
                <Section title={tr('Спільнота й посилання')} icon={Globe}>
                    <div className="flex flex-wrap gap-2">
                        {d.websites?.map((w) => (
                            <a
                                key={w.kind}
                                href={w.url}
                                target="_blank"
                                rel="noreferrer"
                                className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/80 hover:bg-white/10"
                            >
                                {w.label}{' '}
                                <ExternalLink className="size-3.5 opacity-60" />
                            </a>
                        ))}
                        {d.igdb_url && (
                            <a
                                href={d.igdb_url}
                                target="_blank"
                                rel="noreferrer"
                                className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/80 hover:bg-white/10"
                            >
                                IGDB{' '}
                                <ExternalLink className="size-3.5 opacity-60" />
                            </a>
                        )}
                    </div>
                </Section>
            )}

            {features.clans !== false && sectionOn('clans') && (
                <section className="gc-solid mt-4 rounded-2xl p-3.5 sm:p-4">
                    <div className="mb-3 flex items-center gap-2">
                        <Swords className="size-4 text-sky-400" />
                        <h2 className="flex-1 font-display text-base font-semibold text-white">
                            {tr('Клани й гільдії')}
                        </h2>
                        <Link
                            href={`/clans/create?game=${game.slug}`}
                            className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold"
                        >
                            <Plus className="size-4" /> {tr('Створити')}
                        </Link>
                    </div>
                    {clans.length === 0 ? (
                        <p className="text-sm text-white/45">
                            {tr(
                                'Ще немає жодного клану для цієї гри — створіть перший.',
                            )}
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {clans.map((c) => (
                                <Link
                                    key={c.id}
                                    href={`/clans/${c.slug}`}
                                    className="gc-solid-2 flex items-center gap-3 rounded-2xl p-3 transition hover:bg-[var(--gc-l3)]"
                                >
                                    <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10 text-sm font-bold text-white">
                                        {c.logo_url ? (
                                            <img
                                                loading="lazy"
                                                decoding="async"
                                                src={thumb(c.logo_url, 160)}
                                                alt=""
                                                className="size-full object-cover"
                                            />
                                        ) : (
                                            c.tag
                                        )}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold text-white">
                                            {c.display_name}
                                        </span>
                                        <span className="flex items-center gap-1 text-xs text-white/45">
                                            <Users className="size-3.5" />{' '}
                                            {c.members_count}
                                            {c.is_recruiting && (
                                                <span className="ml-2 text-emerald-300">
                                                    {tr('набір відкрито')}
                                                </span>
                                            )}
                                        </span>
                                    </span>
                                </Link>
                            ))}
                        </div>
                    )}
                </section>
            )}

            {similar.length > 0 && (
                <Section title={tr('Схожі ігри')} icon={Building2}>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                        {similar.map((g) => (
                            <Link
                                key={g.id}
                                href={`/games/${g.slug}`}
                                className="gc-solid-2 overflow-hidden rounded-2xl transition hover:bg-[var(--gc-l3)]"
                            >
                                <span className="block aspect-[16/9] overflow-hidden">
                                    <GameCover game={g} />
                                </span>
                                <span className="block truncate px-2.5 py-2 text-sm text-white">
                                    {g.name}
                                </span>
                            </Link>
                        ))}
                    </div>
                </Section>
            )}

            {(video || shot) && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={video ? tr('Трейлер') : tr('Скриншот гри')}
                    data-modal-dismiss
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
                    onClick={() => {
                        setVideo(null);
                        setShot(null);
                    }}
                >
                    <button
                        type="button"
                        className="absolute top-4 right-4 rounded-full bg-white/10 p-2 text-white"
                        aria-label={tr('Закрити')}
                    >
                        <X className="size-5" />
                    </button>
                    {video ? (
                        <iframe
                            src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1`}
                            title={tr('Трейлер')}
                            allow="autoplay; encrypted-media; fullscreen"
                            allowFullScreen
                            className="aspect-video w-full max-w-4xl rounded-2xl"
                        />
                    ) : (
                        <img
                            loading="lazy"
                            decoding="async"
                            src={shot!.replace('t_screenshot_big', 't_1080p')}
                            alt=""
                            className="max-h-full max-w-full rounded-2xl"
                        />
                    )}
                </div>
            )}
            <div className="mx-auto mt-4 w-full max-w-5xl">
                <Discussions subject={{ type: 'game', id: game.id }} />
            </div>
        </div>
    );
}

/** «Корисно / Не дуже» під гайдом (№259): частка корисних і кількість голосів. */
function GuideVotes({
    slug,
    guide,
}: {
    slug: string;
    guide: {
        id: number;
        helpful?: number;
        unhelpful?: number;
        my_vote?: boolean | null;
        can_vote?: boolean;
    };
}) {
    const [state, setState] = useState({
        helpful: guide.helpful ?? 0,
        unhelpful: guide.unhelpful ?? 0,
        mine: guide.my_vote ?? null,
    });
    const total = state.helpful + state.unhelpful;
    if (!guide.can_vote && total === 0) return null;

    const vote = (helpful: boolean) => {
        const next = state.mine === helpful ? null : helpful;
        api<{ helpful: number; unhelpful: number; my_vote: boolean | null }>(
            'POST',
            `/games/${slug}/guides/${guide.id}/vote`,
            { helpful: next },
        )
            .then((r) =>
                setState({
                    helpful: r.helpful,
                    unhelpful: r.unhelpful,
                    mine: r.my_vote,
                }),
            )
            .catch(() => toast.error(tr('Не вдалося зберегти оцінку.')));
    };

    return (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--gc-text-2)]">
            {total > 0 && (
                <span className="mr-1">
                    {tr('Корисно для {pct} % · {n} оцінок', {
                        pct: Math.round((state.helpful / total) * 100),
                        n: total,
                    })}
                </span>
            )}
            {guide.can_vote && (
                <>
                    <button
                        type="button"
                        aria-pressed={state.mine === true}
                        onClick={() => vote(true)}
                        className={cn(
                            'gc-vote-btn',
                            state.mine === true && 'is-on',
                        )}
                    >
                        <ThumbsUp className="size-3.5" />
                        {tr('Корисно')}
                    </button>
                    <button
                        type="button"
                        aria-pressed={state.mine === false}
                        onClick={() => vote(false)}
                        className={cn(
                            'gc-vote-btn',
                            state.mine === false && 'is-on',
                        )}
                    >
                        <ThumbsDown className="size-3.5" />
                        {tr('Не дуже')}
                    </button>
                </>
            )}
        </div>
    );
}
