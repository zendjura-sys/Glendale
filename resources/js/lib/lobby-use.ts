/**
 * Лобі під людину: що вона відкриває, те стоїть вище; що не відкриває багато днів, пропонуємо прибрати.
 * Рахуємо лише в цьому браузері: на сервер звички людини не йдуть.
 */
type Row = {
    /** Скільки днів поспіль блок був на екрані без жодного дотику. */
    idle: number;
    /** День, коли блок бачили востаннє (РРРР-ММ-ДД). */
    seen: string;
    /** Скільки разів відкривали (не більше MAX_OPENS). */
    opens: number;
};
export type LobbyUse = {
    blocks: Record<string, Row>;
    visits: Record<string, number>;
};

export const IDLE_DAYS = 10;
/** «Лишити»: більше не питаємо стільки днів показу. */
const KEEP_DAYS = 60;
const MAX_OPENS = 20;

/** Розділ за адресою сторінки → категорія лобі. */
const PATHS: Record<string, string> = {
    '/hub': 'messages',
    '/messages': 'messages',
    '/friends': 'friends',
    '/people': 'friends',
    '/families': 'families',
    '/f': 'families',
    '/clans': 'clans',
    '/games': 'games',
    '/servers': 'servers',
    '/music': 'music',
    '/cinema': 'cinema',
    '/moments': 'moments',
    '/quests': 'quests',
    '/season': 'quests',
    '/cards': 'quests',
    '/events': 'events',
    '/party': 'party',
    '/shows': 'live',
    '/livecast': 'live',
};

const keyOf = (userId: number) => `gc.lobby.use.${userId}`;
export const today = () => new Date().toLocaleDateString('sv');

export function readUse(userId: number): LobbyUse {
    try {
        const raw = JSON.parse(localStorage.getItem(keyOf(userId)) ?? '{}');

        return { blocks: raw?.blocks ?? {}, visits: raw?.visits ?? {} };
    } catch {
        return { blocks: {}, visits: {} };
    }
}

function update(userId: number, change: (use: LobbyUse) => LobbyUse) {
    try {
        localStorage.setItem(
            keyOf(userId),
            JSON.stringify(change(readUse(userId))),
        );
    } catch {
        // Без сховища лобі просто лишається у звичайному порядку.
    }
}

/** Блоки були на екрані сьогодні (рахуємо раз на день). */
export function markSeen(use: LobbyUse, keys: string[], day: string): LobbyUse {
    const blocks = { ...use.blocks };
    for (const key of keys) {
        const row = blocks[key] ?? { idle: 0, seen: '', opens: 0 };
        if (row.seen === day) continue;
        blocks[key] = { ...row, idle: row.idle + 1, seen: day };
    }

    return { ...use, blocks };
}

export function markOpen(use: LobbyUse, key: string, day: string): LobbyUse {
    const opens = Math.min(MAX_OPENS, (use.blocks[key]?.opens ?? 0) + 1);

    return {
        ...use,
        blocks: { ...use.blocks, [key]: { idle: 0, seen: day, opens } },
    };
}

/** Чим частіше відкривають блок і ходять у його розділ, тим вище він стоїть. */
export function scoreOf(use: LobbyUse, key: string): number {
    const row = use.blocks[key];
    const visits = Math.min(MAX_OPENS, use.visits[key.split('.')[0]] ?? 0);

    return (row?.opens ?? 0) * 2 + visits - Math.max(0, row?.idle ?? 0) / 2;
}

/** Блоки, які давно на екрані, але їх не відкривають. Не більше трьох за раз. */
export function idleBlocks(use: LobbyUse, keys: string[]): string[] {
    return keys
        .filter((key) => (use.blocks[key]?.idle ?? 0) >= IDLE_DAYS)
        .slice(0, 3);
}

export const saveSeen = (userId: number, keys: string[]) =>
    update(userId, (use) => markSeen(use, keys, today()));
export const saveOpen = (userId: number, key: string) =>
    update(userId, (use) => markOpen(use, key, today()));
export const keepBlocks = (userId: number, keys: string[]) =>
    update(userId, (use) => ({
        ...use,
        blocks: {
            ...use.blocks,
            ...Object.fromEntries(
                keys.map((key) => [
                    key,
                    {
                        ...(use.blocks[key] ?? { seen: today(), opens: 0 }),
                        idle: IDLE_DAYS - KEEP_DAYS,
                    },
                ]),
            ),
        },
    }));

let lastPath = '';
/** Людина відкрила розділ сайту (викликається після переходу). */
export function countVisit(userId: number | undefined, url: string) {
    const section = `/${url.split(/[?#]/)[0].split('/')[1] ?? ''}`;
    if (!userId || section === lastPath) return;
    lastPath = section;
    const category = PATHS[section];
    if (!category) return;
    update(userId, (use) => ({
        ...use,
        visits: { ...use.visits, [category]: (use.visits[category] ?? 0) + 1 },
    }));
}
