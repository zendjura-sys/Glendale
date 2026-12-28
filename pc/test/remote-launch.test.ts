import { describe, expect, it, vi } from 'vitest';
import { COMMAND_MS, RemoteLaunch } from '../src/main/remote-launch';

const setup = (command: { id: string; game: string } | null, over: { allowed?: () => boolean; wait?: number; launched?: { ok: boolean; reason?: string } } = {}) => {
    let time = 1000;
    const calls: [string, string, unknown][] = [];
    const launch = vi.fn(async () => over.launched ?? { ok: true });
    const remote = new RemoteLaunch({
        device: 'd1',
        name: 'ПК',
        allowed: over.allowed ?? (() => true),
        games: async () => ['steam:730'],
        launch,
        now: () => time,
        request: async (method, path, body) => {
            calls.push([method, path, body]);
            if (path.endsWith('/beat')) time += over.wait ?? 0;
            return { ok: true, status: 200, data: path.endsWith('/beat') ? { command, need_games: false } : null };
        },
    });
    return { remote, calls, launch };
};

describe('запуск гри з телефона', () => {
    it('запускає гру зі списку й каже, що вийшло; список шле один раз', async () => {
        const { remote, calls, launch } = setup({ id: 'c1', game: 'steam:730' });
        await remote.tick();
        await remote.tick();
        expect(launch).toHaveBeenCalledWith('steam:730');
        expect(calls[0][2]).toMatchObject({ games: ['steam:730'] });
        expect(calls[1]).toEqual(['POST', '/api/v1/site/pc/remote/commands/c1', { device: 'd1', status: 'started' }]);
        expect(calls[2][2]).not.toHaveProperty('games');
    });
    it('не запускає чужу гру, застарілу команду й нічого без дозволу', async () => {
        const strange = setup({ id: 'c1', game: 'C:\\evil.exe' });
        await strange.remote.tick();
        expect(strange.launch).not.toHaveBeenCalled();
        expect(strange.calls[1][2]).toMatchObject({ status: 'missing' });
        const late = setup({ id: 'c1', game: 'steam:730' }, { wait: COMMAND_MS + 1 });
        await late.remote.tick();
        expect(late.launch).not.toHaveBeenCalled();
        const off = setup({ id: 'c1', game: 'steam:730' }, { allowed: () => false });
        await off.remote.tick();
        expect(off.calls).toEqual([]);
        let asked = 0;
        const revoked = setup({ id: 'c1', game: 'steam:730' }, { allowed: () => asked++ === 0 });
        await revoked.remote.tick();
        expect(revoked.launch).not.toHaveBeenCalled();
    });
    it('забути комп’ютер — лише після запиту, що вже в дорозі', async () => {
        const { remote, calls } = setup(null);
        const tick = remote.tick();
        await remote.forget();
        await tick;
        expect(calls.map((c) => c[0])).toEqual(['POST', 'DELETE']);
    });
    it('причину збою передає словом, яке знає сервер', async () => {
        const { remote, calls } = setup({ id: 'c1', game: 'steam:730' }, { launched: { ok: false, reason: 'EPERM' } });
        await remote.tick();
        expect(calls[1][2]).toMatchObject({ status: 'failed' });
    });
});
