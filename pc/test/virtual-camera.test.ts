import { EventEmitter } from 'node:events';
import type { WebContents } from 'electron';
import { expect, it, vi } from 'vitest';
import { registerCamera } from '../src/main/virtual-camera';

const handlers = vi.hoisted(() => new Map<string, (...args: any[]) => any>());
vi.mock('electron', () => ({ ipcMain: {
    handle: (name: string, fn: (...args: any[]) => any) => handlers.set(name, fn),
    removeHandler: (name: string) => handlers.delete(name),
} }));

function setup() {
    const owner = Object.assign(new EventEmitter(), {
        getURL: () => 'file:///index.html#/studio',
        mainFrame: {},
    });
    const event = { sender: owner, senderFrame: owner.mainFrame };
    const call = (action: string, data?: unknown) => handlers.get('studio:camera-' + action)!(event, data);
    const core = { cameraStart: vi.fn(), cameraStop: vi.fn(), cameraFrame: vi.fn() };
    registerCamera(owner as unknown as WebContents, core, () => 'bundled.dll');
    return { owner, event, call, core };
}

it('only allows the studio main frame and never accepts a renderer DLL path', () => {
    const { owner, event, call, core } = setup();
    const start = handlers.get('studio:camera-start')!;
    expect(() => start({ ...event, sender: {} })).toThrow();
    expect(() => start({ ...event, senderFrame: {} })).toThrow();
    call('start', 'other.dll');
    call('start');
    expect(core.cameraStart).toHaveBeenCalledExactlyOnceWith('bundled.dll');
    owner.emit('destroyed');
    expect(handlers.size).toBe(0);
});

it('accepts only complete 720p RGBA frames during an active session', () => {
    const { owner, call, core } = setup();
    const frame = new ArrayBuffer(1280 * 720 * 4);
    expect(() => call('frame', frame)).toThrow();
    call('start');
    expect(() => call('frame', new ArrayBuffer(4))).toThrow();
    expect(() => call('frame', { byteLength: frame.byteLength })).toThrow();
    call('frame', frame);
    expect(core.cameraFrame.mock.calls[0][0].buffer).toBe(frame);
    call('stop');
    expect(() => call('frame', frame)).toThrow();
    owner.emit('destroyed');
    expect(core.cameraStop).toHaveBeenCalledTimes(1);
});

it.each(['render-process-gone', 'did-start-loading', 'destroyed'])('stops on %s', (reason) => {
    const { owner, call, core } = setup();
    call('start');
    owner.emit(reason);
    owner.emit('destroyed');
    expect(core.cameraStop).toHaveBeenCalledTimes(1);
});
