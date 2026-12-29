import { Pause, Play } from 'lucide-react';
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
        setPlaying(false);
        const onPlay = () => setPlaying(true);
        const onPause = () => setPlaying(false);
        el.addEventListener('playing', onPlay);
        el.addEventListener('pause', onPause);
        el.addEventListener('error', onPause);
        const onFirstGesture = () => {
            if (!stopped.current) el.play().catch(() => undefined);
        };
        if (track.autoplay) {
            el.play().catch(() => {
                if (audio.current !== el) return;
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
            el.removeEventListener('playing', onPlay);
            el.removeEventListener('pause', onPause);
            el.removeEventListener('error', onPause);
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
            onKeyDown={(e) => e.stopPropagation()}
            title={track.title || tr('Музика скіна')}
            aria-pressed={playing}
            aria-label={
                playing ? tr('Пауза: музика скіна') : tr('Грати музику скіна')
            }
            data-skin-music
            className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.05] text-white transition hover:bg-white/[0.12] focus-visible:ring-2 focus-visible:ring-white"
        >
            {playing ? (
                <Pause className="size-4" />
            ) : (
                <Play className="size-4" />
            )}
        </button>
    );
}
