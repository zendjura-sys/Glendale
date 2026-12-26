/** Оголошення про оновлення: з'являється за 15 хвилин до нього, зникає за 1 хвилину до нього. */
const SHOW = 15 * 60;
const HIDE = 60;

/** Чи показувати зараз і через скільки мілісекунд перевірити знову (null — більше не треба). */
export function updateNotice(
    at: number | null | undefined,
    now: number,
): { on: boolean; next: number | null } {
    if (!at) return { on: false, next: null };
    const left = at - now / 1000;
    if (left <= HIDE) return { on: false, next: null };
    if (left <= SHOW)
        return { on: true, next: Math.ceil((left - HIDE) * 1000) };

    return { on: false, next: Math.ceil((left - SHOW) * 1000) };
}
