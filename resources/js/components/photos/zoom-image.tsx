import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

type Point = { x: number; y: number };
type View = { scale: number; x: number; y: number };

const START: View = { scale: 1, x: 0, y: 0 };
const MAX = 5;

/** Не дає відтягнути збільшене фото за край екрана. */
function hold(view: View, box: DOMRect): View {
    if (view.scale <= 1.01) return START;
    const x = (box.width * (view.scale - 1)) / 2;
    const y = (box.height * (view.scale - 1)) / 2;

    return {
        scale: view.scale,
        x: Math.min(x, Math.max(-x, view.x)),
        y: Math.min(y, Math.max(-y, view.y)),
    };
}

/**
 * Фото, яке збільшується двома пальцями, подвійним дотиком чи коліщатком. Незбільшене гортається вбік
 * (onSwipe) і закривається рухом униз (onDismiss).
 */
export function ZoomImage({
    src,
    alt,
    className,
    onSwipe,
    onDismiss,
}: {
    src: string;
    alt: string;
    className?: string;
    onSwipe?: (delta: 1 | -1) => void;
    onDismiss?: () => void;
}) {
    const [view, setView] = useState<View>(START);
    const [drag, setDrag] = useState<Point>({ x: 0, y: 0 });
    const [active, setActive] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const live = useRef(view);
    const fingers = useRef(new Map<number, Point>());
    const gesture = useRef({ x: 0, y: 0, moved: false, distance: 0 });
    const lastTap = useRef({ at: 0, x: 0, y: 0 });

    const put = (next: View) => {
        const area = box.current?.getBoundingClientRect();
        live.current = area ? hold(next, area) : next;
        setView(live.current);
    };

    /** Масштаб навколо точки: місце під пальцем лишається під пальцем. */
    const zoomAt = (scale: number, at: Point) => {
        const area = box.current?.getBoundingClientRect();
        if (!area) return;
        const now = live.current;
        const next = Math.min(MAX, Math.max(1, scale));
        const cx = at.x - area.left - area.width / 2;
        const cy = at.y - area.top - area.height / 2;
        const ratio = next / now.scale;
        put({
            scale: next,
            x: cx - (cx - now.x) * ratio,
            y: cy - (cy - now.y) * ratio,
        });
    };
    const zoomRef = useRef(zoomAt);
    zoomRef.current = zoomAt;

    // Коліщатко слухаємо напряму: React ставить пасивний обробник, а сторінка під фото не має гортатися.
    useEffect(() => {
        const el = box.current;
        const onWheel = (event: WheelEvent) => {
            event.preventDefault();
            zoomRef.current(
                live.current.scale * Math.exp(-event.deltaY * 0.0022),
                { x: event.clientX, y: event.clientY },
            );
        };
        el?.addEventListener('wheel', onWheel, { passive: false });

        return () => el?.removeEventListener('wheel', onWheel);
    }, []);

    const pair = () => {
        const [a, b] = [...fingers.current.values()];

        return {
            distance: Math.hypot(a.x - b.x, a.y - b.y),
            middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        };
    };

    const onDown = (event: React.PointerEvent) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        fingers.current.set(event.pointerId, {
            x: event.clientX,
            y: event.clientY,
        });
        setActive(true);
        if (fingers.current.size === 1) {
            gesture.current = {
                x: event.clientX,
                y: event.clientY,
                moved: false,
                distance: 0,
            };
        } else if (fingers.current.size === 2) {
            gesture.current.distance = pair().distance;
            gesture.current.moved = true;
            setDrag({ x: 0, y: 0 });
        }
    };

    const onMove = (event: React.PointerEvent) => {
        const before = fingers.current.get(event.pointerId);
        if (!before) return;
        const point = { x: event.clientX, y: event.clientY };
        fingers.current.set(event.pointerId, point);
        if (fingers.current.size >= 2) {
            const { distance, middle } = pair();
            if (gesture.current.distance > 0) {
                zoomAt(
                    live.current.scale * (distance / gesture.current.distance),
                    middle,
                );
            }
            gesture.current.distance = distance;

            return;
        }
        const dx = point.x - gesture.current.x;
        const dy = point.y - gesture.current.y;
        if (Math.hypot(dx, dy) > 6) gesture.current.moved = true;
        if (live.current.scale > 1) {
            put({
                ...live.current,
                x: live.current.x + point.x - before.x,
                y: live.current.y + point.y - before.y,
            });
        } else if (gesture.current.moved && gesture.current.distance === 0) {
            // Або вбік, або вниз — без діагоналі.
            setDrag(
                Math.abs(dx) > Math.abs(dy)
                    ? { x: onSwipe ? dx : 0, y: 0 }
                    : { x: 0, y: onDismiss ? Math.max(0, dy) : 0 },
            );
        }
    };

    const onUp = (event: React.PointerEvent) => {
        if (!fingers.current.delete(event.pointerId)) return;
        if (fingers.current.size > 0) return;
        setActive(false);
        const moved = drag;
        setDrag({ x: 0, y: 0 });
        if (event.type === 'pointercancel') return;
        if (Math.abs(moved.x) > 60) onSwipe?.(moved.x < 0 ? 1 : -1);
        else if (moved.y > 90) onDismiss?.();
        if (gesture.current.moved) return;
        const near =
            Math.hypot(
                event.clientX - lastTap.current.x,
                event.clientY - lastTap.current.y,
            ) < 30;
        if (event.timeStamp - lastTap.current.at < 320 && near) {
            lastTap.current.at = 0;
            zoomAt(live.current.scale > 1 ? 1 : 2.5, {
                x: event.clientX,
                y: event.clientY,
            });
        } else {
            lastTap.current = {
                at: event.timeStamp,
                x: event.clientX,
                y: event.clientY,
            };
        }
    };

    return (
        <div
            ref={box}
            data-zoomed={view.scale > 1 || undefined}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onClick={(event) => event.stopPropagation()}
            style={{
                transform: `translate3d(${view.x + drag.x}px, ${view.y + drag.y}px, 0) scale(${view.scale})`,
                opacity: drag.y > 0 ? Math.max(0.35, 1 - drag.y / 400) : 1,
            }}
            className={cn(
                'relative flex max-w-full touch-none items-center justify-center select-none',
                !active && 'transition-[transform,opacity] duration-200',
                view.scale > 1
                    ? 'z-10 cursor-grab active:cursor-grabbing'
                    : 'cursor-zoom-in',
            )}
        >
            <img
                decoding="async"
                draggable={false}
                src={src}
                alt={alt}
                className={cn('max-w-full object-contain', className)}
            />
        </div>
    );
}

/** Тихо завантажує сусідні фото, щоб гортання було миттєвим. */
export function usePreload(urls: (string | null | undefined)[]) {
    const key = urls.filter(Boolean).join('\n');
    useEffect(() => {
        if (!key) return;
        for (const url of key.split('\n')) {
            const image = new Image();
            image.decoding = 'async';
            image.src = url;
        }
    }, [key]);
}
