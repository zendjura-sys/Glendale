import { ChevronLeft, ChevronRight, Pause, Play, Repeat, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loading, useToast } from '@/components/kit';
import { api } from '@/lib/api';
import { useEscape } from '@/lib/escape';
import { SHOW_SECONDS, useSlideshow, type Slide } from '@/lib/slideshow';

const round = 'grid size-11 place-items-center rounded-full transition';
const plain = `${round} bg-[#fff]/10 text-white hover:bg-[#fff]/20`;
const active = `${round} bg-white text-black hover:bg-[#fff]/90`;

/** Показ альбому на весь екран — як на сайті. Фото «для дорослих» сервер у показ не дає. */
export function Slideshow({ albumId, onClose }: { albumId: number; onClose: () => void }) {
    const [slides, setSlides] = useState<Slide[] | null>(null);
    const toast = useToast();
    const close = useRef(onClose);
    useEffect(() => {
        close.current = onClose;
    });
    useEscape(onClose);
    useEffect(() => {
        let gone = false;
        api<{ slides: Slide[] }>('GET', `/api/v1/site/albums/${albumId}/slides`)
            .then((r) => {
                if (gone) return;
                if (r.slides.length > 0) return setSlides(r.slides);
                toast('Немає фото для показу.');
                close.current();
            })
            .catch((e: Error) => {
                if (gone) return;
                toast(e.message, 'error');
                close.current();
            });
        // На весь екран; відмова (наприклад, у вікні без права) показу не заважає.
        document.documentElement.requestFullscreen?.().catch(() => undefined);
        return () => {
            gone = true;
            if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        };
    }, [albumId, toast]);
    return createPortal(
        <div role="dialog" aria-label="Показ альбому" data-slideshow className="fixed inset-0 z-[80] bg-black text-white">
            {slides ? <Show slides={slides} onClose={onClose} /> : <Loading id="photos.Slideshow" like="thread" />}
        </div>,
        document.body,
    );
}

function Show({ slides, onClose }: { slides: Slide[]; onClose: () => void }) {
    const show = useSlideshow(slides);
    const { slide, next, playing } = show;
    const [quiet, setQuiet] = useState(false);
    const timer = useRef(0);
    const wake = (): void => {
        setQuiet(false);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setQuiet(true), 2500);
    };
    useEffect(() => {
        wake();
        return () => window.clearTimeout(timer.current);
    }, [playing]);
    if (!slide) return null;
    const hidden = quiet && playing;
    return (
        <div className={`absolute inset-0 ${hidden ? 'cursor-none' : ''}`} onPointerMove={wake} onKeyDown={wake}>
            <button type="button" onClick={show.toggle} aria-label={playing ? 'Пауза' : 'Далі'} className="absolute inset-0 cursor-[inherit] outline-none">
                <img key={slide.id} src={slide.url} alt={slide.alt ?? ''} onLoad={show.loaded} onError={show.broken} draggable={false} className="h-full w-full object-contain" />
            </button>
            {next && next.id !== slide.id && <img src={next.url} alt="" hidden />}
            <div className={`absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-4 pt-16 transition-opacity focus-within:opacity-100 ${hidden ? 'pointer-events-none opacity-0' : ''}`}>
                <span className="w-16 text-center text-sm tabular-nums">
                    {show.index + 1} / {show.count}
                </span>
                {show.count > 1 && (
                    <>
                        <button type="button" onClick={() => show.go(-1)} aria-label="Попереднє фото" className={plain}>
                            <ChevronLeft size={20} />
                        </button>
                        <button type="button" onClick={show.toggle} aria-label={playing ? 'Пауза' : 'Далі'} className={active}>
                            {playing ? <Pause size={20} /> : <Play size={20} />}
                        </button>
                        <button type="button" onClick={() => show.go(1)} aria-label="Наступне фото" className={plain}>
                            <ChevronRight size={20} />
                        </button>
                        <div role="group" aria-label="Скільки секунд на фото" className="flex rounded-full bg-[#fff]/10 p-1">
                            {SHOW_SECONDS.map((s) => (
                                <button key={s} type="button" aria-pressed={show.seconds === s} onClick={() => show.save({ seconds: s })} className={`h-9 rounded-full px-3 text-sm ${show.seconds === s ? 'bg-white font-semibold text-black' : ''}`}>
                                    {s} с
                                </button>
                            ))}
                        </div>
                        <button type="button" aria-pressed={show.loop} onClick={() => show.save({ loop: !show.loop })} aria-label="По колу" title="По колу" className={show.loop ? active : plain}>
                            <Repeat size={20} />
                        </button>
                    </>
                )}
                <button type="button" onClick={onClose} aria-label="Закрити" className={plain}>
                    <X size={20} />
                </button>
            </div>
        </div>
    );
}
