import { Video, VideoOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export function VirtualCamera({ canvas }: { canvas: HTMLCanvasElement }) {
    const [state, setState] = useState<'idle' | 'starting' | 'active' | 'error'>('idle');
    const session = useRef<AbortController | null>(null);

    function stop() {
        if (!session.current) return;
        session.current.abort();
        session.current = null;
        void window.gamecon.studio.cameraStop().catch(() => {});
    }
    useEffect(() => stop, []);

    async function start() {
        if (session.current) return;
        const controller = new AbortController();
        const { signal } = controller;
        session.current = controller;
        setState('starting');
        const output = document.createElement('canvas');
        output.width = 1280;
        output.height = 720;
        const ctx = output.getContext('2d', { alpha: false, willReadFrequently: true })!;
        try {
            await window.gamecon.studio.cameraStart();
            if (signal.aborted) return;
            setState('active');
            while (!signal.aborted) {
                const begin = performance.now();
                const scale = Math.min(1280 / canvas.width, 720 / canvas.height);
                const w = canvas.width * scale;
                const h = canvas.height * scale;
                ctx.fillRect(0, 0, 1280, 720);
                ctx.drawImage(canvas, (1280 - w) / 2, (720 - h) / 2, w, h);
                await window.gamecon.studio.cameraFrame(ctx.getImageData(0, 0, 1280, 720).data.buffer);
                await new Promise((resolve) => setTimeout(resolve, Math.max(0, 1000 / 30 - (performance.now() - begin))));
            }
        } catch {
            if (signal.aborted) return;
            stop();
            setState('error');
        }
    }

    const active = state === 'active';
    return (
        <button type="button" disabled={state === 'starting'} aria-pressed={active}
            title={active ? 'Виберіть GameCon LiveCast у дзвінку. Натисніть, щоб зупинити передачу відео.' : 'Передавати програму без звуку в GameCon, Discord або Zoom (Windows x64)'}
            className={'flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold ' +
                (active ? 'bg-neon-cyan/15 text-neon-cyan' : state === 'error' ? 'bg-rose-500/10 text-rose-300' : 'bg-white/5 hover:bg-white/10')}
            onClick={() => { if (active) { stop(); setState('idle'); } else void start(); }}>
            {active ? <VideoOff size={15} /> : <Video size={15} />}
            {active ? 'GameCon LiveCast · Зупинити' : state === 'starting' ? 'Запуск…' : state === 'error' ? 'Камера недоступна · Повторити' : 'Віртуальна камера'}
        </button>
    );
}
