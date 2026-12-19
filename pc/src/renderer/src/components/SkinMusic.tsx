import { Music2, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type SkinTrack = { url: string; title: string | null; skin: string; autoplay: boolean };

/** Саундтрек скіна на сторінці людини (ПК): тихо по колу, автоплей за налаштуванням гостя. */
export function SkinMusic({ track }: { track: SkinTrack }) {
    const audio = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);
    useEffect(() => {
        const el = new Audio(track.url);
        el.loop = true;
        el.volume = 0.35;
        audio.current = el;
        el.addEventListener('play', () => setPlaying(true));
        el.addEventListener('pause', () => setPlaying(false));
        if (track.autoplay) el.play().catch(() => undefined);
        return () => {
            el.pause();
            el.src = '';
        };
    }, [track.url, track.autoplay]);
    const toggle = (): void => {
        const el = audio.current;
        if (!el) return;
        if (el.paused) el.play().catch(() => undefined);
        else el.pause();
    };
    return (
        <button
            type="button"
            onClick={toggle}
            aria-pressed={playing}
            aria-label={playing ? 'Пауза: музика скіна' : 'Грати музику скіна'}
            className="mt-1.5 inline-flex max-w-[18rem] items-center gap-2 rounded-full bg-black/35 py-1 pr-3 pl-1 text-xs ring-1 ring-white/15 hover:bg-black/50"
        >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-white/15">{playing ? <Pause size={13} /> : <Play size={13} />}</span>
            <Music2 size={13} />
            <span className="truncate">{track.title || 'Музика скіна'}</span>
        </button>
    );
}
