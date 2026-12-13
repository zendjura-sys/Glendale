import type { Scene } from './engine';

/** Колекції сцен: окремий набір сцен для кожної гри чи формату (як «Колекції сцен» в OBS). */
/** Профіль виводу колекції: своя роздільність, FPS, бітрейт і кодувальник (напр. 1080p60 для CS2, 720p30 для RP). */
export type OutputProfile = { output: { width: number; height: number; fps: number; bitrate: number }; encoder?: { id: string; preset: string } };
export type Collection = { id: string; name: string; scenes: Scene[]; active: string; profile?: OutputProfile };
export type WithCollections = {
    scenes: Scene[];
    active: string;
    preview?: string;
    collections?: Collection[];
    collection?: string;
    output?: OutputProfile['output'];
    encoder?: OutputProfile['encoder'];
    /** Спільний профіль колекцій без власного. */
    baseProfile?: OutputProfile;
};

/** Зняти поточні налаштування виводу в профіль (копією). */
export function captureProfile(config: WithCollections): OutputProfile | undefined {
    if (!config.output) return undefined;
    return { output: { ...config.output }, encoder: config.encoder ? { ...config.encoder } : undefined };
}

/** Поточний набір сцен завжди лежить у scenes/active; у collections — збережені копії інших. */
export function ensureCollections(config: WithCollections, makeId: () => string): Collection[] {
    if (!config.collections?.length) {
        const id = makeId();
        config.collections = [{ id, name: 'Основна', scenes: [], active: '' }];
        config.collection = id;
    }
    if (!config.collections.some((c) => c.id === config.collection)) config.collection = config.collections[0].id;
    return config.collections;
}

/** Перейти на іншу колекцію: поточні сцени зберігаються у свою, сцени цілі стають робочими. */
export function switchCollection(config: WithCollections, target: string): boolean {
    const list = config.collections ?? [];
    const next = list.find((c) => c.id === target);
    if (!next || target === config.collection) return false;
    const current = list.find((c) => c.id === config.collection);
    if (current) {
        current.scenes = config.scenes;
        current.active = config.active;
        // Колекція зі своїм профілем пам’ятає, що змінили, поки вона була відкрита.
        if (current.profile) current.profile = captureProfile(config);
        else config.baseProfile = captureProfile(config);
    }
    const profile = next.profile ?? config.baseProfile;
    if (profile && config.output) {
        Object.assign(config.output, profile.output);
        if (profile.encoder) config.encoder = { ...profile.encoder };
    }
    config.scenes = next.scenes;
    config.active = next.active;
    config.preview = next.active;
    config.collection = next.id;
    return true;
}

/** Нова колекція (порожня чи з готовими сценами — після імпорту з OBS) і одразу перейти на неї. */
export function addCollection(config: WithCollections, name: string, scenes: Scene[], active: string, makeId: () => string): Collection {
    ensureCollections(config, makeId);
    const c: Collection = { id: makeId(), name: name.trim() || 'Нова колекція', scenes, active };
    config.collections!.push(c);
    switchCollection(config, c.id);
    return c;
}

/** Видалити поточну колекцію (останню не можна) — перейти на сусідню. */
export function removeCollection(config: WithCollections): boolean {
    const list = config.collections ?? [];
    if (list.length < 2) return false;
    const index = list.findIndex((c) => c.id === config.collection);
    const next = list[index === 0 ? 1 : index - 1];
    config.scenes = next.scenes;
    config.active = next.active;
    config.preview = next.active;
    config.collection = next.id;
    list.splice(index, 1);
    return true;
}
