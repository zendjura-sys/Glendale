/**
 * Який трек грає наступним. Без перемішування — по черзі; з перемішуванням — випадковий із тих, що в цьому колі
 * ще не звучали, тож жоден не повторюється, поки не зіграють усі. null — черга скінчилась.
 */
export function pickNext({
    keys,
    index,
    shuffle,
    repeatAll,
    auto,
    heard,
    planned,
    random = Math.random,
}: {
    keys: string[];
    index: number;
    shuffle: boolean;
    repeatAll: boolean;
    /** true — попередній трек сам дограв, false — людина натиснула «Далі». */
    auto: boolean;
    heard: Set<string>;
    planned: string | null;
    random?: () => number;
}): number | null {
    if (keys.length === 0) return null;
    const again = repeatAll || !auto;
    if (!shuffle || keys.length === 1) {
        if (index + 1 < keys.length) return index + 1;

        return again ? 0 : null;
    }
    const ready = planned === null ? -1 : keys.indexOf(planned);
    if (ready >= 0 && ready !== index) return ready;
    const others = keys.map((_, i) => i).filter((i) => i !== index);
    let pool = others.filter((i) => !heard.has(keys[i]));
    if (pool.length === 0) {
        if (!again) return null;
        heard.clear();
        pool = others;
    }

    return pool[Math.floor(random() * pool.length)];
}
