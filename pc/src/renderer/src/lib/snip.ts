import { useEffect, useRef } from 'react';

const LIMIT = 10;

/** Поле чату приймає обведений шматочок екрана. `on` — людина може писати в цей чат. */
export function useSnip(on: boolean, count: number, add: (file: File) => void): void {
    const latest = useRef({ count, add });
    latest.current = { count, add };
    useEffect(() => {
        if (!on) return;
        const tell = (): void => window.gamecon.snip.composer(true);
        tell();
        window.addEventListener('focus', tell);
        const off = window.gamecon.snip.onShot((png) => {
            const bytes = new Uint8Array(png);
            if (latest.current.count >= LIMIT) void window.gamecon.snip.full(bytes.buffer);
            else latest.current.add(new File([bytes], `gamecon-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`, { type: 'image/png' }));
        });
        return () => {
            window.removeEventListener('focus', tell);
            off();
            window.gamecon.snip.composer(false);
        };
    }, [on]);
}
