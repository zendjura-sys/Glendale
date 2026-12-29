/** «Коли всім зручно» в чаті. Без імпортів: той самий файл читає ПК. */
export type TimeAnswer = 'yes' | 'maybe' | 'no';

export type TimePollOption = {
    id: number;
    starts_at: string;
    yes: number[];
    maybe: number[];
    no: number[];
};

export type TimePoll = {
    options: TimePollOption[];
    people: {
        id: number;
        name: string;
        username: string;
        avatar_url: string | null;
    }[];
    closed: boolean;
    outcome: 'call' | 'event' | null;
    chosen_id: number | null;
    /** Що може зробити автор: кнопки бачить лише він. */
    can: { call: boolean; event: boolean };
};

export const isPast = (option: TimePollOption, now: number): boolean =>
    Date.parse(option.starts_at) <= now;

export function answerOf(
    option: TimePollOption,
    me: number,
): TimeAnswer | null {
    if (option.yes.includes(me)) return 'yes';
    if (option.maybe.includes(me)) return 'maybe';
    return option.no.includes(me) ? 'no' : null;
}

/** «Можу» важить удвічі більше за «якщо треба»; порівну — раніший. Минулі не рахуємо. */
export function bestOption(poll: TimePoll, now: number): TimePollOption | null {
    let best: TimePollOption | null = null;
    let top = 0;
    for (const option of poll.options) {
        const score = option.yes.length * 2 + option.maybe.length;
        if (!isPast(option, now) && score > top) {
            best = option;
            top = score;
        }
    }
    return best;
}

/** За скільки мілісекунд мине найближчий варіант; null — усі минули. */
export function nextPast(poll: TimePoll, now: number): number | null {
    const left = poll.options
        .map((option) => Date.parse(option.starts_at) - now)
        .filter((wait) => wait > 0);
    return left.length ? Math.min(...left) : null;
}

/** Наступний варіант: той самий час за годинником, день пізніше. */
export function dayAfter(time: number): number {
    const next = new Date(time);
    next.setDate(next.getDate() + 1);
    return next.getTime();
}

/** Два перші варіанти: найближчі вечори о 20:00. */
export function firstTimes(now: number): number[] {
    const evening = new Date(now);
    evening.setHours(20, 0, 0, 0);
    const first =
        evening.getTime() - now > 60 * 60_000
            ? evening.getTime()
            : dayAfter(evening.getTime());
    return [first, dayAfter(first)];
}
