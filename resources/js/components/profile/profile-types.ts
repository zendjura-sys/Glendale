import type { SkinTrack } from '@/components/profile/skin-music';
import type { AccountCardData } from '@/components/profile/account-card';
import type { GamerId } from '@/components/profile/gamer-ids';
import type { ShowcaseData } from '@/components/cards/game-card';
import type { TrackCard } from '@/types/music';
import type { SetupData } from '@/components/profile/my-setup';
import type { CinemaStatsData } from '@/components/profile/cinema-stats';
import type { StreamSlot } from '@/components/profile/stream-schedule';
import type { TieredBadge } from '@/components/profile/tiered-badges';
import type { Compatibility } from '@/components/games/compatibility-chip';
import type { TogetherPerson } from '@/components/profile/watched-together';
import type { BacklogSummary } from '@/components/games/backlog';
import type { AchievementsData } from '@/components/gc/achievements';
import type { CharacterCardData } from '@/components/characters/character-card';
import type {
    NowPlaying,
    PhoneCard,
    PostItem,
    Relation,
    ScrollData,
    UserCard,
    VideoBackground,
} from '@/types';
import type { ShowcaseClip } from '@/components/profile/clip-showcase';
import type { StreamInfo } from '@/components/streams/stream';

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

export type Props = {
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
