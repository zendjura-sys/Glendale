import { expect, test } from 'vite-plus/test';
import {
    IDLE_DAYS,
    idleBlocks,
    markOpen,
    markSeen,
    scoreOf,
} from '@/lib/lobby-use';
import type { LobbyUse } from '@/lib/lobby-use';

const empty: LobbyUse = { blocks: {}, visits: {} };
const seenFor = (days: number, from = empty) =>
    Array.from({ length: days }).reduce<LobbyUse>(
        (use, _, i) => markSeen(use, ['music.new'], `d${i}`),
        from,
    );

test('пропонує прибрати лише те, чого багато днів не відкривали', () => {
    expect(idleBlocks(seenFor(IDLE_DAYS - 1), ['music.new'])).toEqual([]);
    expect(idleBlocks(seenFor(IDLE_DAYS), ['music.new'])).toEqual([
        'music.new',
    ]);
    const opened = markOpen(seenFor(IDLE_DAYS), 'music.new', 'x');
    expect(idleBlocks(opened, ['music.new'])).toEqual([]);
});

test('той самий день рахується раз', () => {
    let use = empty;
    for (let i = 0; i < 30; i++) use = markSeen(use, ['a.b'], 'день');
    expect(use.blocks['a.b'].idle).toBe(1);
});

test('відкривані блоки й розділи стоять вище', () => {
    const use = markOpen({ ...empty, visits: { games: 3 } }, 'music.new', 'x');
    expect(scoreOf(use, 'games.same')).toBeGreaterThan(
        scoreOf(use, 'cinema.watch'),
    );
    expect(scoreOf(use, 'music.new')).toBeGreaterThan(
        scoreOf(use, 'cinema.watch'),
    );
    expect(scoreOf(seenFor(6), 'music.new')).toBeLessThan(0);
});
