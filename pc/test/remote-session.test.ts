import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { registerRemote } from '../src/main/remote';
import { REMOTE_PORT } from '../src/main/remote-pure';

const ipc = vi.hoisted(() => ({ handle: vi.fn(), on: vi.fn() }));
const http = vi.hoisted(() => ({ createServer: vi.fn() }));

vi.mock('electron', () => ({ ipcMain: ipc }));
vi.mock('node:http', () => http);
vi.mock('node:os', () => ({
    networkInterfaces: () => ({ wifi: [{ family: 'IPv4', internal: false, address: '192.168.1.42' }] }),
}));
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'qr' } }));

function fakeServer() {
    const server = Object.assign(new EventEmitter(), {
        address: () => ({ port: 51111 }),
        close: vi.fn(),
        listen: vi.fn(),
    });
    server.listen.mockImplementation((port: number) => {
        if (port === REMOTE_PORT) server.emit('error', Object.assign(new Error(), { code: 'EADDRINUSE' }));
        else server.emit('listening');
    });
    return server;
}

it('резервний порт використовує ту ж адресу, а перезапуск закриває попередній сеанс', async () => {
    const first = fakeServer();
    const second = fakeServer();
    http.createServer.mockReturnValueOnce(first).mockReturnValueOnce(second);
    registerRemote();
    const toggle = ipc.handle.mock.calls[0][1];
    const sender = new EventEmitter();
    const initial = await toggle({ sender }, true);
    expect(first.listen.mock.calls).toEqual([[REMOTE_PORT, '192.168.1.42'], [0, '192.168.1.42']]);
    expect(initial.url).toMatch(/^http:\/\/192\.168\.1\.42:51111\/\?t=[0-9a-f]{32}$/);
    const next = await toggle({ sender }, true);
    expect(next.url).not.toEqual(initial.url);
    expect(first.close).toHaveBeenCalledOnce();
    expect(sender.listenerCount('destroyed')).toBe(1);
    sender.emit('destroyed');
    expect(second.close).toHaveBeenCalledOnce();
});
