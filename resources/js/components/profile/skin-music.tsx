import { Music2, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { tr } from '@/lib/i18n';

export type SkinTrack = {
    url: string;
    title: string | null;
    skin: string;
    autoplay: boolean;
};

/**
 * Саундтрек скіна на сторінці профілю: грає по колу тихо.
 * Автоплей: пробуємо одразу; якщо браузер не дає звук без дії людини — граємо
 * з першого натискання чи клавіші на сторінці. Кнопка — пауза/відтворення.
 */
export function SkinMusic({ track }: { track: SkinTrack }) {
    const audio = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);
    const stopped = useRef(false);

    useEffect(() => {
        const el = new Audio(track.url);
        el.loop = true;
        el.volume = 0.35;
        audio.current = el;
        stopped.current = false;
        el.addEventListener('play', () => setPlaying(true));
        el.addEventListener('pause', () => setPlaying(false));
        const onFirstGesture = () => {
            if (!stopped.current) el.play().catch(() => undefined);
        };
        if (track.autoplay) {
            el.play().catch(() => {
                document.addEventListener('pointerdown', onFirstGesture, {
                    once: true,
                });
                document.addEventListener('keydown', onFirstGesture, {
                    once: true,
                });
            });
        }

        return () => {
            document.removeEventListener('pointerdown', onFirstGesture);
            document.removeEventListener('keydown', onFirstGesture);
            el.pause();
            el.src = '';
            audio.current = null;
        };
    }, [track.url, track.autoplay]);

    const toggle = () => {
        const el = audio.current;
        if (!el) return;
        if (el.paused) {
            stopped.current = false;
            el.play().catch(() => undefined);
        } else {
            stopped.current = true;
            el.pause();
        }
    };

    return (
        <button
            type="button"
            onClick={(e) => {
                e.stopPropagation();
                toggle();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-pressed={playing}
            aria-label={
                playing ? tr('Пауза: музика скіна') : tr('Грати музику скіна')
            }
            data-skin-music
            className="inline-flex max-w-[16rem] items-center gap-2 rounded-full bg-black/35 py-1.5 pr-3.5 pl-1.5 text-xs text-white ring-1 ring-white/15 backdrop-blur-md hover:bg-black/50"
        >
            <span className="grid size-6 place-items-center rounded-full bg-white/15">
                {playing ? (
                    <Pause className="size-3.5" />
                ) : (
                    <Play className="size-3.5" />
                )}
            </span>
            <Music2
                className={`size-3.5 shrink-0 ${playing ? 'animate-pulse motion-reduce:animate-none' : ''}`}
            />
            <span className="truncate">
                {track.title || tr('Музика скіна')}
            </span>
        </button>
    );
}
