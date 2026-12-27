import type { PostMovie } from './cinema';
import type { TrackCard } from './music';

export type PlayingInfo = {
    kind: 'server' | 'game';
    id: number | null;
    label: string;
    icon: string | null;
    url: string | null;
    /** «Приєднатися»: steam://, fivem://… чи адреса сервера для копіювання. */
    join?: string | null;
    note: string | null;
    until: string;
    auto: boolean;
    /** manual | steam | discord */
    source?: string | null;
    /** З якого часу в цій грі. */
    since?: string | null;
};

export type UserCard = {
    id: number;
    username: string;
    name: string;
    first_name: string;
    avatar_url: string | null;
    is_online: boolean;
    /** Мережевий статус: online | idle | dnd | offline. */
    presence?: string | null;
    is_verified: boolean;
    /** Логотипи сім'ї, клану, сервера й гри біля ніка. */
    badges?: import('@/components/gc/affiliation-badges').AffiliationBadge[];
    /** Команда сайту: 'admin' | 'moderator'. */
    staff?: string | null;
    /** Назва й колір ролі команди, створеної адміністратором. */
    staff_title?: { name: string; color: string } | null;
    /** Власна роль-підпис підписника GameCon+. */
    title?: { name: string; color: string } | null;
    /** Персонаж-аватар (конструктор у налаштуваннях); у шоу говорить замість фото. */
    character?: Partial<import('@/lib/character').CharacterConfig> | null;
    /** Ролі-плашки (звичайні, святкові, нагородні, преміум) з Адмінка → Ролі. */
    roles?: UserRoleCard[];
    /** Вид позначки (верифікація 2.0): identity, creator, business, organization. */
    verified_kind?: string | null;
    /** Спеціальний акаунт (стрімер, бізнес…); null — особистий. */
    account_type?: string | null;
    status: string | null;
    /** Емодзі швидкого статусу («🎮»); null — немає. */
    status_emoji?: string | null;
    /** До якого часу діє статус (ISO); null — постійний. */
    status_until?: string | null;
    /** «Граю в…»: сервер GTA або гра (автоматично чи вручну). */
    playing?: PlayingInfo | null;
    /** GameCon+: null — без підписки. */
    plus?: PlusMark | null;
    /** Вдягнута косметика сезонного пропуску: null — нічого. */
    cosmetics?: Cosmetics | null;
    event_frame?: string | null;
    live?: boolean;
    /** Лише в чаті сім’ї. */
    family_rank?: { rank: number; title: string | null; tag: string };
};

export type Relation = 'none' | 'friends' | 'outgoing' | 'incoming' | 'self';

export type FriendList = 'raid' | 'cinema' | 'work';

/** Чому люди підходять одне одному; підпис — reasonLabel() у party/teammates. */
export type MatchReason =
    | { type: 'game'; name: string }
    | { type: 'time'; times: string[] }
    | {
          type:
              | 'language'
              | 'skill_same'
              | 'skill_near'
              | 'platform'
              | 'mic'
              | 'looking';
      };

/** На кого з друзів чи лідерів глядача схожий незнайомець. */
export type Lookalike = {
    username: string;
    name: string;
    avatar_url: string | null;
    who: 'friend' | 'leader';
    by: 'name' | 'avatar' | 'both';
};

export type PersonCard = UserCard & {
    city?: string | null;
    relation?: Relation;
    mutual?: number;
    /** Заявка від людини, схожої на друга чи лідера глядача. */
    lookalike?: Lookalike | null;
    alias?: string | null;
    note?: string | null;
    list?: FriendList | null;
    markable?: boolean;
    /** Де друг зараз: у грі, у мережі чи ні (секції списку друзів). */
    zone?: 'playing' | 'online' | 'offline' | null;
    /** Чому радимо цю людину. */
    reasons?: MatchReason[];
};

export type Attachment = {
    id: number;
    /** Колірна пляма, доки фото вантажиться (lib/tint.ts). */
    tint?: string;
    type: 'image' | 'video';
    url: string;
    width: number | null;
    height: number | null;
};

export type CommentItem = {
    id: number;
    body: string;
    spoiler?: boolean;
    sticker?: string | null;
    image?: {
        url: string;
        width: number | null;
        height: number | null;
    } | null;
    is_pinned?: boolean;
    can_pin?: boolean;
    parent_id: number | null;
    likes_count: number;
    liked: boolean;
    created_at: string;
    user: UserCard;
    can_delete: boolean;
    can_thank?: boolean;
    thanked?: boolean;
    badge?: { title: string; color: string | null } | null;
    /** Приховано (токсичність або вручну) — показуємо згорнутим. */
    hidden?: { reason: string | null } | null;
    can_moderate?: boolean;
};

export type Visibility = 'public' | 'friends' | 'private' | 'list';

/** #тег гри в тексті запису. */
export type GameTag = { tag: string; slug: string; name: string };

export type PostItem = {
    id: number;
    body: string | null;
    /** #Згадки ігор у тексті. */
    games?: GameTag[];
    spoiler?: boolean;
    sticker?: string | null;
    visibility: Visibility;
    /** Для «list»: список друзів (бачить лише автор). */
    audience?: 'raid' | 'cinema' | 'work' | null;
    is_pinned: boolean;
    comments_enabled: boolean;
    /** Повільний режим коментарів (гарячий запис). */
    slow_mode?: { seconds: number; until: string; auto: boolean } | null;
    likes_count: number;
    comments_count: number;
    views_count: number;
    created_at: string;
    edited_at?: string | null;
    author: UserCard;
    /** Сім'я автора (верифікована): значок «Лідер STARK» і сервер під ім'ям. */
    family?: {
        tag: string;
        name: string;
        href: string;
        rank: number;
        rank_title: string;
        server: string | null;
    } | null;
    badge?: { title: string; color: string | null } | null;
    tag?: { name: string; href: string } | null;
    pending?: boolean;
    lang?: string | null;
    publisher: {
        id: number;
        name: string;
        slug: string;
        href: string;
        avatar_url: string | null;
        is_verified: boolean;
    } | null;
    wall: { name: string; href: string } | null;
    attachments: Attachment[];
    music: TrackCard | null;
    movie: PostMovie | null;
    link?: {
        url: string;
        title: string;
        thumbnail: string | null;
        author: string | null;
        site?: string;
    } | null;
    card?: {
        kind: string;
        id: number;
        title: string;
        hint: string;
        href: string;
        image: string | null;
        /** Картка матчу («Поділитися матчем»): гра й підсумок. */
        game?: 'cs2' | 'dota';
        match?: {
            win: boolean;
            kills: number;
            deaths: number;
            assists: number;
            kd: number;
        };
    } | null;
    saved?: boolean;
    subscribers_only?: boolean;
    /** Хештег, за яким людина стежить: запис прийшов через нього. */
    followed_topic?: string;
    locked?: boolean;
    poll?: {
        id: number;
        question: string;
        total: number;
        voted: number | null;
        anonymous?: boolean;
        options: {
            id: number;
            label: string;
            image?: string | null;
            votes: number;
            voters?: {
                id: number;
                name: string;
                username: string;
                avatar_url: string | null;
            }[];
        }[];
    } | null;
    reaction?: string | null;
    liked: boolean;
    shared?: {
        name: string;
        username: string;
        href: string;
        post_href?: string;
        body: string;
        community?: { name: string; href: string } | null;
    } | null;
    quoted?: {
        id: number;
        name: string;
        username: string;
        href: string;
        body: string;
    } | null;
    muted?: boolean;
    series?: {
        id: number;
        title: string;
        count: number;
        position: number;
    } | null;
    comments: CommentItem[];
    can: {
        delete: boolean;
        edit?: boolean;
        history?: boolean;
        pin: boolean;
        comment: boolean;
        hide?: boolean;
        mute?: boolean;
        share?: boolean;
        quote?: boolean;
        series?: boolean;
        invite_coauthor?: boolean;
        slow_mode?: boolean;
        archive?: boolean;
    };
    /** Другий автор спільного поста — лише після його згоди. */
    coauthor?: UserCard;
    /** Запрошення в співавтори: бачать лише автор (mine: false) і той, кого покликали. */
    coauthor_invite?: { mine: boolean; name: string };
    /** Запис в архіві автора: на стіні й у стрічці не показується. */
    archived?: boolean;
};

export type NavEntry = {
    /** Блок меню; null — людина розставила розділи сама. */
    group?: 'people' | 'play' | 'media' | null;
    key: string;
    label: string;
    icon: string;
    href: string;
};

export type ScrollData<T> = {
    data: T[];
};

export type NotificationItem = {
    id: string;
    kind: string;
    text: string;
    excerpt: string | null;
    url: string | null;
    actor: UserCard | null;
    /** Згруповане сповіщення: скільки людей і до трьох останніх. */
    count?: number;
    actors?: UserCard[];
    /** Тривога: червона — в укриття, жовта — увага; ended — відбій. */
    alert?: {
        severity: 'red' | 'yellow' | 'clear';
        type: string;
        ended: boolean;
        region: string | null;
        /** Колір типу тривоги (#EF4444, #F59E0B, #F97316…). */
        accent?: string | null;
        /** Радіаційна — жовта «зебра». */
        striped?: boolean;
    } | null;
    read: boolean;
    /** Розділ у центрі сповіщень (social, families, events…) і «від близьких». */
    section?: string;
    priority?: boolean;
    /** Дії просто зі сповіщення: «Відповісти», «Піду», «Підмінити». */
    actions?: NotificationAction[];
    /** Можна «Нагадати пізніше» (не дзвінок, не тривога, не безпека). */
    can_snooze?: boolean;
    /** Категорія звуку: друг у грі, сім’я, дзвінок. */
    sound?: string | null;
    created_at: string;
};

export type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    total: number;
    from: number | null;
    to: number | null;
    links: { url: string | null; label: string; active: boolean }[];
};

export type GameCard = {
    id: number;
    slug: string;
    name: string;
    category: 'pc' | 'mobile' | 'console';
    category_label: string;
    platforms: { key: string; label: string }[];
    genres: string[];
    cover: string | null;
    year: number | null;
};

export type ClanCard = {
    id: number;
    /** Діє «Клан+» / «Гільдія+». */
    plus?: boolean;
    slug: string;
    type: 'clan' | 'guild';
    type_label: string;
    name: string;
    display_name: string;
    tag: string;
    logo_url: string | null;
    members_count: number;
    is_recruiting: boolean;
    join_mode: 'open' | 'request' | 'closed';
    game: GameCard | null;
    pending?: boolean;
};

/** Оформлення GameCon+ у картці: готові кольори ніку й рамки (null — стандартні). */
/** Косметика сезонного пропуску на картці користувача (значення лише з сервера). */
export type Cosmetics = {
    frame: string[] | null;
    name: string[] | null;
    badge: { icon: string; color: string; name: string } | null;
};

export type PlusMark = {
    name: string[] | null;
    frame: string[] | null;
    /** Анімація ніку: flow — перелив, shine — відблиск. */
    fx?: 'flow' | 'shine' | 'neon' | 'rainbow' | null;
    /** Рух рамки аватара (GameCon+). */
    motion?: 'spin' | 'pulse' | 'glint' | null;
    /** Шрифт ніку (сімейство Google Fonts з кирилицею). */
    font?: string | null;
};

/** Роль-плашка користувача («old», «Big Sponsor»). */
export type UserRoleCard = {
    id: number;
    name: string;
    kind: string;
    color: string;
    icon: string | null;
    description: string | null;
};

export type NotificationAction = {
    key: string;
    label: string;
    /** OPEN — перехід на сторінку, решта — запит. */
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' | 'OPEN';
    path: string;
    body: Record<string, unknown>;
    input?: string;
    done: string;
};
