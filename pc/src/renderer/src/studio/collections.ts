import type { Scene } from './engine';

/** Колекції сцен: окремий набір сцен для кожної гри чи формату (як «Колекції сцен» в OBS). */
export type Collection = { id: string; name: string; scenes: Scene[]; active: string };
export type WithCollections = { scenes: Scene[]; active: string; preview?: string; collections?: Collection[]; collection?: string };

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
