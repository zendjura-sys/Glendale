import { describe, expect, it } from 'vite-plus/test';
import { pickNext } from '@/lib/play-order';

const base = {
    keys: ['a', 'b', 'c', 'd'],
    index: 0,
    shuffle: false,
    repeatAll: false,
    auto: true,
    heard: new Set<string>(),
    planned: null,
};

describe('порядок треків', () => {
    it('по черзі, кінець черги — кінець, «Далі» й повтор — з початку', () => {
        expect(pickNext(base)).toBe(1);
        expect(pickNext({ ...base, index: 3 })).toBeNull();
        expect(pickNext({ ...base, index: 3, auto: false })).toBe(0);
        expect(pickNext({ ...base, index: 3, repeatAll: true })).toBe(0);
        expect(pickNext({ ...base, keys: [] })).toBeNull();
    });

    it('перемішування грає кожен трек один раз', () => {
        const heard = new Set(['a']);
        const order = [0];
        for (;;) {
            const at = pickNext({
                ...base,
                shuffle: true,
                heard,
                index: order[order.length - 1],
            });
            if (at === null) break;
            heard.add(base.keys[at]);
            order.push(at);
        }
        expect([...order].sort((x, y) => x - y)).toEqual([0, 1, 2, 3]);
    });

    it('обраний заздалегідь трек не міняється, доки є в черзі', () => {
        const pick = (planned: string) =>
            pickNext({ ...base, shuffle: true, planned, random: () => 0 });
        expect(pick('d')).toBe(3);
        expect(pick('немає')).toBe(1);
    });
});
