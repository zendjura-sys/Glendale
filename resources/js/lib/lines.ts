/**
 * «Лінії» (DESIGN.md): як у метро, кожен розділ сайту належить до однієї з шести ліній зі своїм кольором.
 * Колір показує, де людина зараз: шапка, док, заголовок сторінки, мітки блоків лобі. Дії (кнопки) завжди сині.
 */
export type Line = 'home' | 'talk' | 'club' | 'play' | 'media' | 'event';

/** Ключ розділу (config/modules.php), категорія лобі (config/lobby.php) або перший сегмент адреси → лінія. */
const LINES: Record<Line, string[]> = {
    home: ['feed', 'profile', 'settings', 'saved', 'articles', 'help', 'admin'],
    talk: [
        'messages',
        'hub',
        'phone',
        'calls',
        'voice',
        'friends',
        'people',
        'discussions',
        'chats',
    ],
    club: ['families', 'f', 'clans', 'guilds', 'communities', 'c', 'bizwars'],
    play: [
        'games',
        'servers',
        'party',
        'quests',
        'season',
        'cards',
        'tournaments',
        'game-nights',
        'duels',
        'tierlists',
    ],
    media: [
        'music',
        'cinema',
        'moments',
        'stories',
        'shows',
        'podcasts',
        'recordings',
        'releases',
        'photos',
        'live',
        'livecast',
        'gamecast',
        'cast',
        'clips',
    ],
    event: ['events', 'season-events', 'alerts', 'wrapped', 'plus', 'shop'],
};

const BY_KEY = new Map<string, Line>(
    (Object.entries(LINES) as [Line, string[]][]).flatMap(([line, keys]) =>
        keys.map((key) => [key, line] as const),
    ),
);

/** Піктограма категорії лобі (імена — components/gc/module-icon.tsx). */
export const CATEGORY_ICON: Record<string, string> = {
    messages: 'message-circle',
    friends: 'users-round',
    feed: 'newspaper',
    profile: 'user-round',
    discussions: 'messages-square',
    phone: 'phone',
    communities: 'shield',
    photos: 'image',
    families: 'crown',
    clans: 'swords',
    servers: 'server',
    music: 'music',
    cinema: 'film',
    games: 'gamepad-2',
    party: 'user-round-search',
    events: 'calendar-days',
    quests: 'target',
    moments: 'clapperboard',
    articles: 'newspaper',
    voice: 'mic',
    live: 'radio',
    alerts: 'bell',
};

export function lineOf(key: string | undefined): Line {
    return (key && BY_KEY.get(key)) || 'home';
}

/** Лінія сторінки за адресою: «/families/corleone?tab=…» → club. */
export function lineOfUrl(url: string): Line {
    return lineOf(url.split(/[?#]/)[0].split('/')[1]);
}

/** Розділ усередині сім’ї, клану чи спільноти → лінія: колір знака на плитці. */
const SECTION_LINE: Record<string, Line> = {
    chat: 'talk',
    voice: 'talk',
    channels: 'talk',
    polls: 'talk',
    listen: 'media',
    photos: 'media',
    collections: 'media',
    stickers: 'media',
    bank: 'play',
    treasury: 'play',
    warehouse: 'play',
    assets: 'play',
    map: 'play',
    events: 'event',
    calendar: 'event',
    shifts: 'event',
    rating: 'event',
    league: 'event',
    raids: 'event',
    plus: 'event',
    members: 'club',
    discipline: 'club',
    relations: 'club',
    charter: 'club',
    rules: 'club',
    scrims: 'club',
};

export function lineOfSection(section: string): Line {
    return SECTION_LINE[section] ?? 'home';
}
