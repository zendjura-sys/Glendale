import type { PlusMark } from './social';

export type User = {
    /** Свій вибір мережевого статусу (online | idle | dnd | invisible). */
    presence_choice?: string;
    invisible_except?: string;
    /** Пауза сповіщень: ISO-час завершення, «on» — доки не вимкне, null — паузи немає. */
    paused_until?: string | null;
    id: number;
    username: string;
    name: string;
    first_name: string;
    gender?: 'male' | 'female' | null;
    last_name: string;
    email: string;
    avatar_url: string | null;
    cover_url: string | null;
    is_online: boolean;
    is_verified: boolean;
    verified_kind?: string | null;
    account_type?: string | null;
    plus?: PlusMark | null;
    status: string | null;
    status_emoji?: string | null;
    status_until?: string | null;
    role: 'user' | 'moderator' | 'admin';
    is_admin: boolean;
    email_verified_at: string | null;
    two_factor_enabled?: boolean;
    /** Ключі розділів нижньої панелі на телефоні (без «Меню»). */
    nav_tabs: string[];
    /** Розділи шапки на ПК і планшеті; порожньо — автоматично. */
    header_tabs?: string[];
    palette?: string;
    /** Компактна стрічка (№297). */
    feed_compact?: boolean;
    /** Реакція на подвійний дотик; порожньо — вимкнено. */
    quick_reaction?: string;
    /** Режим «Простий»: крупніше, з підписами, без анімацій. */
    simple_ui?: boolean;
    /** Тур по розділах ще не пройдено (новий акаунт). */
    tour_pending?: boolean;
    /** Свій акцентний колір (№296), null — колір стилю. */
    accent?: string | null;
    /** Розклад темної теми (№231). */
    theme_schedule?: { from: string; to: string };
    /** Режим соцмережі (id), див. NetworkModes на сервері. */
    network_mode?: string;
    /** Група 1: перемикач режиму в доці й вигляд режиму. */
    mode_switch?: ModeSwitch;
    mode_look?: { theme: 'auto' | 'dark' | 'light'; motion: boolean } | null;
    /** Стиль інтерфейсу: flat (основний), hero, material, flex. */
    skin?: string;
    theme?: 'system' | 'dark' | 'light';
    /** Фон сайту: сцена, чи рухається вона, і відео YouTube (лише з GameCon+). */
    background?: SiteBackgroundPrefs;
    /** Внутрішній номер GameCon (+555 випадковий / +777 куплений). */
    phone?: PhoneCard | null;
    hide_spoilers?: boolean;
    /** GameCon+ активний до (ISO), null — немає. */
    plus_until?: string | null;
    profanity_mask?: string | null;
    /** «Показувати, що я слухаю»: інші бачать, що грає (усі джерела). */
    show_listening?: boolean;
    morning_digest?: boolean;
    weekly_digest?: boolean;
    data_saver?: boolean;
    data_saver_auto?: boolean;
    night_feed?: boolean;
    color_vision?: 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';
    streamer_mode?: boolean;
    /** Увімкнено вручну (без урахування ефіру). */
    streamer_mode_manual?: boolean;
    /** Вмикати самому під час власного ефіру (LiveCast / GameCast). */
    streamer_mode_auto?: boolean;
    notify_sound?: 'off' | 'soft' | 'pixel' | 'arcade' | 'drop';
    notify_sounds?: Partial<
        Record<
            'game' | 'family' | 'call',
            'default' | 'custom' | 'off' | 'soft' | 'pixel' | 'arcade' | 'drop'
        >
    >;
    notify_sound_file?: string | null;
    created_at: string;
    updated_at: string;
    /** Сумісність зі стартовими компонентами Laravel. */
    avatar?: string;
};

export type Auth = {
    user: User;
};

export type FirebaseConfig = {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string | null;
};

export type SocialProvider = 'discord' | 'google';

export type SocialConnection = {
    provider: SocialProvider;
    label: string;
    connected: boolean;
    account: string | null;
    available: boolean;
};

export type Passkey = {
    id: number;
    name: string;
    authenticator: string | null;
    created_at_diff: string;
    last_used_at_diff: string | null;
};

export type SiteBackgroundPreset =
    | 'custom'
    | 'dune'
    | 'aurora'
    | 'night'
    | 'ocean'
    | 'mesh'
    | 'none';

/** Відеофон з бібліотеки адміністрації (GameCon+): окремі файли для смартфона й ПК/планшета. */
export type VideoBackground = {
    id: number;
    title: string;
    mobile: string | null;
    desktop: string | null;
    poster: string | null;
};

export type SiteBackgroundPrefs = {
    photo?: string | null;
    preset: SiteBackgroundPreset;
    motion: boolean;
    video: VideoBackground | null;
};

export type PhoneTier =
    | 'regular'
    | 'bronze'
    | 'silver'
    | 'gold'
    | 'platinum'
    | 'diamond';

export type PhoneCard = {
    number: string;
    tier: PhoneTier;
    kind: 'random' | 'purchased';
};

export type ModeSwitch = {
    current: string;
    /** choice — звичайний вибір; manual — перемкнуто з доку; rule — за правилом; device — режим пристрою. */
    source: 'choice' | 'manual' | 'rule' | 'device';
    until: string | null;
    modes: {
        id: string;
        name: string;
        icon: string;
        modules: number;
        look: { theme: 'auto' | 'dark' | 'light'; motion: boolean };
        /** Що зміниться: розділи, які з’являться й зникнуть. */
        gain: string[];
        lose: string[];
    }[];
};
