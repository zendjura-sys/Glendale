import { EventEmitter } from 'node:events';
import type { WebContents } from 'electron';
import { afterEach, expect, it, vi } from 'vitest';
import { registerAppAudio } from '../src/main/app-audio';

const handlers = vi.hoisted(() => new Map<string, (...args: any[]) => any>());
vi.mock('electron', () => ({ ipcMain: {
    handle: (name: string, fn: (...args: any[]) => any) => handlers.set(name, fn),
    removeHandler: (name: string) => handlers.delete(name),
} }));

const apps = [10, 20, 30, 40].map((pid) => ({ pid, started: String(pid), name: 'Game.exe' }));
const owner = Object.assign(new EventEmitter(), {
    getURL: () => 'file:///index.html#/studio',
    getOSProcessId: () => 987654,
    mainFrame: {},
});
const event = { sender: owner, senderFrame: owner.mainFrame };
const call = (action: string, ...args: unknown[]) => handlers.get('studio:audio-' + action)!(event, ...args);

function setup() {
    vi.useFakeTimers();
    const stop = vi.fn();
    const alive = vi.fn(() => true);
    const push = new Map<number, (data: Buffer) => void>();
    const create = () => ({
        start: (pid: number, callback: (data: Buffer) => void) => { push.set(pid, callback); },
        stop, lastError: null, startSystemAudio: vi.fn(),
    });
    registerAppAudio(owner as unknown as WebContents, { audioApps: async () => apps, audioAppAlive: alive }, { supported: () => true, create });
    return { push, stop, alive };
}

afterEach(() => {
    owner.emit('destroyed');
    owner.removeAllListeners();
    vi.useRealTimers();
});

it('інше вікно й застарілий PID не можуть запустити захоплення', async () => {
    setup();
    expect(() => handlers.get('studio:audio-apps')!({ sender: {} })).toThrow();
    await expect(call('start', { ...apps[0], started: 'old' })).rejects.toThrow();
    expect(call('read')).toEqual([]);
});

it('обмежує буфер і кількість каналів, закриває їх разом зі студією', async () => {
    const { push, stop } = setup();
    for (const app of apps.slice(0, 3)) await call('start', app);
    await expect(call('start', apps[3])).rejects.toThrow();
    push.get(10)!(Buffer.alloc(40000, 3));
    const result = call('read');
    expect(result[0].pcm.byteLength).toBe(19200);
    expect(result[1].pcm.byteLength).toBe(0);
    expect(call('read')[0].pcm.byteLength).toBe(0);
    owner.emit('did-start-loading');
    expect(stop).toHaveBeenCalledTimes(3);
    expect(call('read')).toEqual([]);
});

it('зупиняє захоплення завершеної програми й відкидає запізнілі пакети', async () => {
    const { push, stop, alive } = setup();
    await call('start', apps[0]);
    await expect(call('start', apps[0])).rejects.toThrow();
    alive.mockReturnValue(false);
    vi.advanceTimersByTime(1500);
    push.get(10)!(Buffer.alloc(128));
    expect(stop).toHaveBeenCalledOnce();
    expect(call('read')).toEqual([]);
});
