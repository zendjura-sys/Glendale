import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
    ChevronLeft,
    ChevronRight,
    Pause,
    Play,
    Repeat,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { useDataSaver } from '@/lib/data-saver';
import { tr } from '@/lib/i18n';
import { SHOW_SECONDS, useSlideshow } from '@/lib/slideshow';
import type { Slide } from '@/lib/slideshow';
import { thumb } from '@/lib/thumb';
import { cn } from '@/lib/utils';

/** Показ альбому на весь екран. Фото «для дорослих» і спойлери сервер у показ не дає. */
export function Slideshow({
    albumId,
    onClose,
}: {
    albumId: number;
    onClose: () => void;
}) {
    const [slides, setSlides] = useState<Slide[] | null>(null);

    useEffect(() => {
        let gone = false;
        api<{ slides: Slide[] }>('GET', `/albums/${albumId}/slides`)
            .then((r) => {
                if (gone) return;
                if (r.slides.length === 0) {
                    toast.info(tr('Немає фото для показу.'));
                    onClose();
                } else setSlides(r.slides);
            })
            .catch((error) => {
                if (gone) return;
                toast.error(
                    error instanceof ApiError
                        ? error.message
                        : tr('Не вдалося почати показ.'),
                );
                onClose();
            });

        return () => {
            gone = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [albumId]);

    return (
        <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Content
                    aria-describedby={undefined}
                    className="fixed inset-0 z-[80] bg-black text-white outline-none"
                    data-slideshow
                >
                    <DialogPrimitive.Title className="sr-only">
                        {tr('Показ альбому')}
                    </DialogPrimitive.Title>
                    {slides && <Show slides={slides} onClose={onClose} />}
                </DialogPrimitive.Content>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}

const round =
    'grid size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20';

function Show({ slides, onClose }: { slides: Slide[]; onClose: () => void }) {
    const show = useSlideshow(slides);
    const saver = useDataSaver();
    const src = (s: Slide) => (saver ? thumb(s.url, 1280) : s.url);
    const { slide, next, playing } = show;
    const [quiet, setQuiet] = useState(false);
    const timer = useRef(0);
    // Кнопки ховаються, поки показ іде й ніхто не рухає мишкою.
    const wake = () => {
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
        <div
            className={cn('absolute inset-0', hidden && 'cursor-none')}
            onPointerMove={wake}
            onKeyDown={wake}
        >
            <button
                type="button"
                onClick={show.toggle}
                aria-label={playing ? tr('Пауза') : tr('Далі')}
                className="absolute inset-0 grid cursor-[inherit] place-items-center outline-none"
            >
                <img
                    key={slide.id}
                    src={src(slide)}
                    alt={slide.alt ?? ''}
                    onLoad={show.loaded}
                    onError={show.broken}
                    className="size-full object-contain motion-safe:animate-in motion-safe:duration-500 motion-safe:fade-in-0"
                />
            </button>
            {next && next.id !== slide.id && (
                <img src={src(next)} alt="" hidden />
            )}
            <div
                className={cn(
                    'pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-4 pt-16 transition-opacity *:pointer-events-auto focus-within:opacity-100',
                    hidden && 'opacity-0 *:pointer-events-none!',
                )}
            >
                <span className="w-16 text-center text-sm tabular-nums">
                    {show.index + 1} / {show.count}
                </span>
                {show.count > 1 && (
                    <>
                        <button
                            type="button"
                            onClick={() => show.go(-1)}
                            aria-label={tr('Попереднє фото')}
                            className={round}
                        >
                            <ChevronLeft className="size-5" />
                        </button>
                        <button
                            type="button"
                            onClick={show.toggle}
                            aria-label={playing ? tr('Пауза') : tr('Далі')}
                            className={cn(
                                round,
                                'bg-white! text-black! hover:bg-white/90!',
                            )}
                        >
                            {playing ? (
                                <Pause className="size-5" />
                            ) : (
                                <Play className="size-5" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => show.go(1)}
                            aria-label={tr('Наступне фото')}
                            className={round}
                        >
                            <ChevronRight className="size-5" />
                        </button>
                        <div
                            role="group"
                            aria-label={tr('Скільки секунд на фото')}
                            className="flex rounded-full bg-white/10 p-1"
                        >
                            {SHOW_SECONDS.map((s) => (
                                <button
                                    key={s}
                                    type="button"
                                    aria-pressed={show.seconds === s}
                                    onClick={() => show.save({ seconds: s })}
                                    className={cn(
                                        'h-9 rounded-full px-3 text-sm',
                                        show.seconds === s &&
                                            'bg-white font-semibold text-black',
                                    )}
                                >
                                    {tr('{n} с', { n: s })}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            aria-pressed={show.loop}
                            onClick={() => show.save({ loop: !show.loop })}
                            aria-label={tr('По колу')}
                            title={tr('По колу')}
                            className={cn(
                                round,
                                show.loop && 'bg-white! text-black!',
                            )}
                        >
                            <Repeat className="size-5" />
                        </button>
                    </>
                )}
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={tr('Закрити')}
                    className={round}
                >
                    <X className="size-5" />
                </button>
            </div>
        </div>
    );
}
