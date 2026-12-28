import { expect, it } from 'vite-plus/test';
import { followed } from '@/lib/connect';
import type { ConnectDevice } from '@/lib/connect';

const pc = (playing: boolean) => ({
    activeId: 'pc-device',
    devices: [
        {
            id: 'pc-device',
            name: 'Chrome · Windows',
            kind: 'web',
            state: { track: { key: 'local:1' }, playing },
        } as unknown as ConnectDevice,
    ],
});

it('чужа стара пауза плеєра не відкриває, а пауза після гри — лишає', () => {
    expect(followed(pc(false), null)).toBeNull();
    expect(followed(pc(true), null)).toBe('pc-device');
    expect(followed(pc(false), 'pc-device')).toBe('pc-device');
    expect(followed({ activeId: null, devices: [] }, 'pc-device')).toBeNull();
});
