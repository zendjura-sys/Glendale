/** Вибір людини у «Мій GameCon» (як NetworkModes::choice на сервері). */
export type SectionsChoice = {
    mode: string;
    goals: string[];
    extra: string[];
    /** Сховане у своєму вигляді: розділи, «feature:…» і «plugin:…». */
    hidden?: string[];
    look?: { theme: 'auto' | 'dark' | 'light'; motion: boolean };
};

type Goal = { id: string; modules: string[]; features: string[] };

/** Залежності розділів (сім’я → чати й події) — як NetworkModes::DEPENDS. */
const SECTION_DEPENDS: Record<string, string[]> = {
    families: ['messages', 'events'],
    clans: ['messages'],
    party: ['messages', 'people'],
    communities: ['messages'],
    discussions: ['communities'],
};

export function withDeps(modules: string[]): string[] {
    const out = [...modules];
    for (let i = 0; i < out.length; i++) {
        for (const dep of SECTION_DEPENDS[out[i]] ?? []) {
            if (!out.includes(dep)) out.push(dep);
        }
    }

    return out;
}

/** Що дають обрані цілі: розділи й можливості («feature:…») одним списком. */
function fromGoals(value: SectionsChoice, goals: Goal[]): string[] {
    return goals
        .filter((goal) => value.goals.includes(goal.id))
        .flatMap((goal) => [
            ...goal.modules,
            ...goal.features.map((key) => `feature:${key}`),
        ]);
}

/** Усе, що людина побачить у своєму вигляді (плагінів тут немає: вони увімкнені, доки не сховані). */
export function ownKeys(value: SectionsChoice, goals: Goal[]): string[] {
    const hidden = value.hidden ?? [];
    const picked = [
        ...new Set([...fromGoals(value, goals), ...value.extra]),
    ].filter((key) => !hidden.includes(key));

    return withDeps(picked);
}

/** Які з показаних розділів не працюють без цього (тоді вимкнути його не можна). */
export function neededBy(
    key: string,
    value: SectionsChoice,
    goals: Goal[],
): string[] {
    return ownKeys(value, goals).filter(
        (other) => other !== key && withDeps([other]).includes(key),
    );
}

/** Увімкнути чи сховати розділ, можливість («feature:…») або дрібну функцію («plugin:…»). */
export function toggleOwn(
    key: string,
    on: boolean,
    value: SectionsChoice,
    goals: Goal[],
): SectionsChoice {
    const hidden = (value.hidden ?? []).filter((item) => item !== key);
    const extra = value.extra.filter((item) => item !== key);
    const plugin = key.startsWith('plugin:');
    const byGoal = fromGoals(value, goals).includes(key);

    return {
        ...value,
        mode: 'custom',
        extra: on && !plugin && !byGoal ? [...extra, key] : extra,
        hidden: !on && (plugin || byGoal) ? [...hidden, key] : hidden,
    };
}

/** Ціль — швидкий набір: увімкнена показує всі свої розділи, навіть сховані раніше. */
export function toggleGoal(
    id: string,
    value: SectionsChoice,
    goals: Goal[],
): SectionsChoice {
    if (value.goals.includes(id)) {
        return {
            ...value,
            mode: 'custom',
            goals: value.goals.filter((goal) => goal !== id),
        };
    }
    const next = { ...value, mode: 'custom', goals: [...value.goals, id] };
    const brings = fromGoals({ ...next, goals: [id] }, goals);

    return {
        ...next,
        hidden: (value.hidden ?? []).filter((key) => !brings.includes(key)),
    };
}
