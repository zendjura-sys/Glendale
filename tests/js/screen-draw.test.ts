import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vite-plus/test';
import {
    DRAW_TTL,
    ScreenDraw,
    drawColor,
    frameRect,
} from '../../resources/js/lib/screen-draw';

/** Кімната: що послав один, отримують решта. */
function room(...names: string[]) {
    const sent: Record<string, number> = {};
    const people: Record<string, ScreenDraw> = {};
    for (const name of names) {
        people[name] = new ScreenDraw((bytes) => {
            sent[name] = (sent[name] ?? 0) + 1;
            for (const other of names)
                if (other !== name) people[other].receive(name, bytes);
        });
        people[name].start(name);
    }

    return { people, sent };
}

describe('малювання на екрані', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it('без дозволу ніхто не малює', () => {
        const { people, sent } = room('u1', 'u2');
        people.u2.begin('u1', 'pencil', [0.5, 0.5]);
        expect(sent.u2).toBeUndefined();
        const raw = new TextEncoder().encode(
            JSON.stringify({ t: 's', to: 'u1', id: 'x', k: 'p', p: [[0, 0]] }),
        );
        people.u1.receive('u2', raw);
        expect(people.u1.on('u1')).toEqual([]);
    });

    it('штрих доходить у частках кадру й зникає за три секунди', () => {
        const { people } = room('u1', 'u2', 'u3');
        people.u1.allow(true);
        expect(people.u2.isAllowed('u1')).toBe(true);
        people.u2.begin('u1', 'pencil', [0.1, 0.2]);
        people.u2.move([0.3, 0.4]);
        people.u2.move([1.7, -2]);
        vi.advanceTimersByTime(100);
        for (const who of ['u1', 'u3'])
            expect(people[who].on('u1')[0].points).toEqual([
                [0.1, 0.2],
                [0.3, 0.4],
                [1, 0],
            ]);
        vi.advanceTimersByTime(DRAW_TTL);
        expect(people.u1.on('u1')).toEqual([]);
    });

    it('не частіше двадцяти разів на секунду', () => {
        const { people, sent } = room('u1', 'u2');
        people.u1.allow(true);
        people.u2.begin('u1', 'pencil', [0, 0]);
        for (let i = 1; i <= 200; i++) {
            people.u2.move([i / 200, (i % 7) / 7]);
            vi.advanceTimersByTime(5);
        }
        expect(sent.u2).toBeLessThanOrEqual(20);
        vi.advanceTimersByTime(200);
        expect(people.u1.on('u1')[0].points).toHaveLength(201);
    });

    it('дозвіл забрали посеред штриха — слід зник, решта точок не йде', () => {
        const { people, sent } = room('u1', 'u2');
        people.u1.allow(true);
        people.u2.begin('u1', 'arrow', [0, 0]);
        people.u2.move([0.5, 0.5]);
        vi.advanceTimersByTime(100);
        for (const who of ['u1', 'u2'])
            expect(people[who].on('u1')[0].points).toEqual([
                [0, 0],
                [0.5, 0.5],
            ]);
        people.u1.allow(false);
        const before = sent.u2;
        people.u2.move([0.9, 0.9]);
        vi.advanceTimersByTime(500);
        expect(sent.u2).toBe(before);
        expect(people.u1.on('u1')).toEqual([]);
        expect(people.u2.on('u1')).toEqual([]);
    });

    it('хто зайшов пізніше, питає про дозвіл', () => {
        const { people } = room('u1', 'u2');
        people.u1.allow(true);
        people.u2.start('u2');
        expect(people.u2.isAllowed('u1')).toBe(false);
        people.u2.ask();
        expect(people.u2.isAllowed('u1')).toBe(true);
        people.u2.closed('u1');
        expect(people.u2.isAllowed('u1')).toBe(false);
    });

    it('сміття й завал від чужого клієнта не проходять', () => {
        const { people } = room('u1', 'u2');
        people.u1.allow(true);
        const put = (value: unknown) =>
            people.u1.receive(
                'u9',
                new TextEncoder().encode(JSON.stringify(value)),
            );
        for (const bad of [
            null,
            5,
            [],
            { t: 's' },
            {
                t: 's',
                to: 'u1',
                id: 'a',
                p: [
                    ['x', 1],
                    [null, 2],
                ],
            },
        ])
            put(bad);
        people.u1.receive('u9', new Uint8Array([1, 2, 3]));
        expect(people.u1.on('u1')).toEqual([]);
        for (let i = 0; i < 500; i++)
            put({ t: 's', to: 'u1', id: `s${i}`, k: 'p', p: [[0, 0]] });
        expect(people.u1.on('u1').length).toBeLessThanOrEqual(30);
    });

    it('кадр із полями: ліворуч-праворуч і згори-знизу', () => {
        expect(frameRect(400, 400, 1600, 900)).toEqual({
            x: 0,
            y: 87.5,
            w: 400,
            h: 225,
        });
        expect(frameRect(400, 400, 900, 1600)).toEqual({
            x: 87.5,
            y: 0,
            w: 225,
            h: 400,
        });
        expect(frameRect(400, 400, 0, 0).w).toBe(0);
    });

    it('колір один і той самий у всіх', () => {
        expect(drawColor('u1')).toBe(drawColor('u1'));
        expect(drawColor('u1')).not.toBe(drawColor('u2'));
    });
});
