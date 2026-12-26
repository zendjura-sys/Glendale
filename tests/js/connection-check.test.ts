import { expect, it, vi } from 'vitest';
import {
    checkConnection,
    verdictOf,
    weigh,
} from '../../resources/js/lib/connection-check';
import type { Steps } from '../../resources/js/lib/connection-check';

const fine: Steps = {
    internet: { state: 'ok' },
    site: { state: 'ok' },
    socket: { state: 'ok' },
    voice: { state: 'ok' },
    mic: { state: 'ok' },
};

it('дорога й сервер окремо, загублена відповідь — слабка мережа', () => {
    const near = { network: 40, server: 60 };
    expect(weigh([near, near, near])).toEqual({
        internet: { state: 'ok', ms: 40 },
        site: { state: 'ok', ms: 60 },
    });
    expect(weigh([near, null, near]).internet.state).toBe('slow');
    expect(weigh([{ network: 900, server: 50 }]).internet.state).toBe('slow');
    expect(weigh([{ network: 40, server: 3000 }])).toMatchObject({
        internet: { state: 'ok' },
        site: { state: 'slow' },
    });
});

it('висновок: спершу наше, потім мережа людини', () => {
    expect(verdictOf(fine, false)).toBe('ok');
    expect(verdictOf({ ...fine, mic: { state: 'ask' } }, false)).toBe('ok');
    const slow: Steps = { ...fine, internet: { state: 'slow' } };
    expect(verdictOf(slow, false)).toBe('network_slow');
    expect(verdictOf(slow, true)).toBe('known');
    expect(verdictOf({ ...slow, voice: { state: 'ours' } }, false)).toBe(
        'voice_ours',
    );
    expect(verdictOf({ ...fine, voice: { state: 'fail' } }, false)).toBe(
        'voice_blocked',
    );
    expect(verdictOf({ ...fine, internet: { state: 'fail' } }, true)).toBe(
        'offline',
    );
});

it('усе висить — відповідь до 15 секунд', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const never = () => new Promise<never>(() => undefined);
    const info = {
        took: 5,
        trouble: false,
        incident: null,
        socket: null,
        voice: { url: 'https://voice.test', ok: true },
        support: true,
    };
    const run = async (load: () => Promise<typeof info>) => {
        const started = Date.now();
        const done = checkConnection(load, () => undefined).then((r) => ({
            ...r,
            ms: Date.now() - started,
        }));
        await vi.advanceTimersByTimeAsync(30_000);

        return done;
    };
    const offline = await run(never);
    expect(offline.verdict).toBe('offline');
    expect(offline.ms).toBeLessThanOrEqual(15_000);

    let asked = 0;
    const slow = await run(() =>
        asked++ === 0 ? Promise.resolve(info) : never(),
    );
    expect(slow.verdict).toBe('network_slow');
    expect(slow.steps.voice.state).toBe('fail');
    expect(slow.ms).toBeLessThanOrEqual(15_000);
    vi.useRealTimers();
    vi.unstubAllGlobals();
});
