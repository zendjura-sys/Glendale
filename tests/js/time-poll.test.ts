import { expect, it } from 'vitest';
import {
    answerOf,
    bestOption,
    dayAfter,
    firstTimes,
    nextPast,
    type TimePoll,
} from '@/lib/time-poll';

const at = (day: number) =>
    `2026-12-${String(day).padStart(2, '0')}T18:00:00+00:00`;
const option = (id: number, day: number, yes: number, maybe: number) => ({
    id,
    starts_at: at(day),
    yes: Array.from({ length: yes }, (_, i) => i + 1),
    maybe: Array.from({ length: maybe }, (_, i) => i + 50),
    no: [99],
});
const poll = (...options: ReturnType<typeof option>[]): TimePoll => ({
    options,
    people: [],
    closed: false,
    outcome: null,
    chosen_id: null,
    can: { call: true, event: false },
});

it('найкращий — де більше людей може, порівну — раніший, минулі не беремо', () => {
    const now = Date.parse(at(10));
    expect(
        bestOption(poll(option(1, 20, 2, 0), option(2, 21, 3, 0)), now)?.id,
    ).toBe(2);
    expect(
        bestOption(poll(option(1, 20, 2, 2), option(2, 21, 3, 0)), now)?.id,
    ).toBe(1);
    expect(
        bestOption(poll(option(1, 9, 9, 0), option(2, 21, 1, 0)), now)?.id,
    ).toBe(2);
    expect(bestOption(poll(option(1, 20, 0, 0)), now)).toBeNull();
    expect(nextPast(poll(option(1, 9, 1, 0), option(2, 11, 1, 0)), now)).toBe(
        86_400_000,
    );
    expect(answerOf(option(1, 20, 1, 0), 99)).toBe('no');
    expect(answerOf(option(1, 20, 1, 0), 77)).toBeNull();
});

it('варіанти за замовчуванням — вечори о 20:00', () => {
    const [a, b] = firstTimes(new Date(2026, 11, 26, 12, 0).getTime());
    expect([new Date(a).getHours(), new Date(b).getHours()]).toEqual([20, 20]);
    expect(new Date(b).getDate()).toBe(27);
    expect(
        new Date(
            firstTimes(new Date(2026, 11, 26, 19, 30).getTime())[0],
        ).getDate(),
    ).toBe(27);
    // Перехід на літній час не зсуває годину на годиннику.
    expect(
        new Date(dayAfter(new Date(2027, 2, 27, 20, 0).getTime())).getHours(),
    ).toBe(20);
});
