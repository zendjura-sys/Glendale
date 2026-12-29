import {
    BriefcaseBusiness,
    KeyRound,
    Minus,
    Plus,
    Shield,
    TriangleAlert,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { tr } from '@/lib/i18n';
import { clampView, fit, toShare, zoomAt } from '@/lib/map-view';
import type { View } from '@/lib/map-view';
import { cn } from '@/lib/utils';

export type MarkKind = 'meet' | 'asset' | 'territory' | 'work' | 'danger';

export const KIND_LOOK: Record<MarkKind, { icon: LucideIcon; bg: string }> = {
    meet: { icon: Users, bg: 'bg-[#2563eb]' },
    asset: { icon: KeyRound, bg: 'bg-[#b45309]' },
    territory: { icon: Shield, bg: 'bg-[#7e22ce]' },
    work: { icon: BriefcaseBusiness, bg: 'bg-[#047857]' },
    danger: { icon: TriangleAlert, bg: 'bg-[#dc2626]' },
};

export type StageMark = {
    id: number;
    kind: MarkKind;
    title: string;
    x: number;
    y: number;
};
type Point = { x: number; y: number };

/** Кружечок мітки: колір і знак виду. */
export function MarkDot({
    kind,
    className,
}: {
    kind: MarkKind;
    className?: string;
}) {
    const { icon: Icon, bg } = KIND_LOOK[kind];
    return (
        <span
            className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full !text-[#fff]',
                bg,
                className,
            )}
        >
            <Icon className="size-4" aria-hidden />
        </span>
    );
}

/**
 * Полотно мапи: двома пальцями — збільшити, одним — посунути, Ctrl + колесо чи кнопки — те саме на ПК.
 * [placing] — місце нової чи пересунутої мітки: дотик ставить її, стрілки посувають.
 */
export function MapStage({
    src,
    name,
    width,
    height,
    marks,
    selected,
    onSelect,
    placing,
    onPlace,
}: {
    src: string;
    name: string;
    width: number;
    height: number;
    marks: StageMark[];
    selected: number | null;
    onSelect: (id: number | null) => void;
    placing: (Point & { kind: MarkKind }) | null;
    onPlace: (point: Point) => void;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const [stage, setStage] = useState({ w: 0, h: 0 });
    const [raw, setView] = useState<View>({ x: 0, y: 0, z: 1 });
    const pointers = useRef(new Map<number, Point>());
    const moved = useRef(false);
    const content = stage.w
        ? fit({ w: width, h: height }, stage)
        : { w: 0, h: 0 };
    const view = clampView(raw, content, stage);
    const live = useRef({ view, content, stage });
    useEffect(() => {
        live.current = { view, content, stage };
    });

    const change = (next: (v: View) => View) =>
        setView((v) => {
            const { content: c, stage: s } = live.current;
            return clampView(next(clampView(v, c, s)), c, s);
        });
    const zoomCentre = (factor: number) =>
        change((v) => zoomAt(v, factor, { x: stage.w / 2, y: stage.h / 2 }));

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const watch = new ResizeObserver(() =>
            setStage({ w: el.clientWidth, h: el.clientHeight }),
        );
        watch.observe(el);
        // Просте колесо гортає сторінку, з Ctrl (і щипком на тачпаді) — збільшує мапу.
        const wheel = (e: WheelEvent) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            const box = el.getBoundingClientRect();
            const at = { x: e.clientX - box.left, y: e.clientY - box.top };
            change((v) => zoomAt(v, Math.exp(-e.deltaY / 300), at));
        };
        el.addEventListener('wheel', wheel, { passive: false });
        return () => {
            watch.disconnect();
            el.removeEventListener('wheel', wheel);
        };
    }, []);

    // Відкрили мітку зі списку, події чи чату — показуємо її місце.
    const target = marks.find((m) => m.id === selected);
    const [tx, ty] = [target?.x, target?.y];
    useEffect(() => {
        if (tx === undefined || ty === undefined || !stage.w) return;
        change((v) => {
            const at = {
                x: v.x + tx * content.w * v.z,
                y: v.y + ty * content.h * v.z,
            };
            const inside =
                at.x > 24 &&
                at.y > 24 &&
                at.x < stage.w - 24 &&
                at.y < stage.h - 24;
            return inside
                ? v
                : {
                      ...v,
                      x: stage.w / 2 - tx * content.w * v.z,
                      y: stage.h / 2 - ty * content.h * v.z,
                  };
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected, tx, ty, stage.w]);

    const local = (e: PointerEvent): Point => {
        const box = ref.current!.getBoundingClientRect();
        return { x: e.clientX - box.left, y: e.clientY - box.top };
    };
    const down = (e: PointerEvent) => {
        if (pointers.current.size === 0) moved.current = false;
        pointers.current.set(e.pointerId, local(e));
    };
    const move = (e: PointerEvent) => {
        const before = pointers.current.get(e.pointerId);
        if (!before) return;
        const now = local(e);
        const other = [...pointers.current].find(
            ([id]) => id !== e.pointerId,
        )?.[1];
        if (!other && !moved.current) {
            if (Math.hypot(now.x - before.x, now.y - before.y) < 6) return;
        }
        if (!moved.current) {
            moved.current = true;
            // Лише коли це справді рух: інакше дотик до мітки не дійшов би до неї.
            ref.current?.setPointerCapture(e.pointerId);
        }
        pointers.current.set(e.pointerId, now);
        if (!other) {
            change((v) => ({
                ...v,
                x: v.x + now.x - before.x,
                y: v.y + now.y - before.y,
            }));
            return;
        }
        const span = (p: Point) =>
            Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
        const mid = (p: Point) => ({
            x: (p.x + other.x) / 2,
            y: (p.y + other.y) / 2,
        });
        const [a, b] = [mid(before), mid(now)];
        change((v) => {
            const z = zoomAt(v, span(now) / span(before), a);
            return { ...z, x: z.x + b.x - a.x, y: z.y + b.y - a.y };
        });
    };
    const up = (e: PointerEvent) => {
        const tap = pointers.current.delete(e.pointerId) && !moved.current;
        if (e.type === 'pointerup' && tap && placing) {
            onPlace(toShare(local(e), view, content));
        }
    };

    const nudge = (e: KeyboardEvent) => {
        const step = 1 / (100 * view.z);
        const by = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
        }[e.key];
        if (!by || !placing) return;
        e.preventDefault();
        const share = (v: number) => Math.min(1, Math.max(0, v));
        onPlace({ x: share(placing.x + by[0]), y: share(placing.y + by[1]) });
    };

    const pin = (p: Point) => ({
        left: view.x + p.x * content.w * view.z,
        top: view.y + p.y * content.h * view.z,
    });

    return (
        <div
            ref={ref}
            data-map-stage
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            className={cn(
                'relative w-full overflow-hidden rounded-2xl bg-[var(--gc-l2)] select-none',
                placing ? 'cursor-crosshair' : 'cursor-grab',
            )}
            style={{
                aspectRatio: `${width} / ${height}`,
                maxHeight: '70dvh',
                minHeight: 220,
                // Поки мапа вміщується цілком — палець гортає сторінку, збільшену — рухає мапу.
                touchAction: view.z > 1 || placing ? 'none' : 'pan-y',
            }}
        >
            <img
                src={src}
                alt={name}
                draggable={false}
                decoding="async"
                className="absolute top-0 left-0 max-w-none origin-top-left"
                style={{
                    width: content.w,
                    height: content.h,
                    transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
                }}
            />
            {marks.map((mark) => (
                <button
                    key={mark.id}
                    type="button"
                    data-mark={mark.id}
                    aria-label={mark.title}
                    aria-pressed={mark.id === selected}
                    onClick={() => !placing && onSelect(mark.id)}
                    className={cn(
                        'absolute -translate-x-1/2 -translate-y-1/2 rounded-full p-1.5',
                        placing && 'pointer-events-none opacity-50',
                        mark.id === selected && 'z-10',
                    )}
                    style={pin(mark)}
                >
                    <MarkDot
                        kind={mark.kind}
                        className={cn(
                            'transition-transform',
                            mark.id === selected &&
                                'scale-125 ring-3 ring-[#fff]',
                        )}
                    />
                    {(mark.id === selected || view.z >= 2) && (
                        <span className="pointer-events-none absolute top-full left-1/2 max-w-40 -translate-x-1/2 truncate rounded-lg bg-[#111827] px-2 py-0.5 text-xs font-semibold text-[#fff]">
                            {mark.title}
                        </span>
                    )}
                </button>
            ))}
            {placing && (
                <button
                    type="button"
                    autoFocus
                    onKeyDown={nudge}
                    aria-label={tr('Місце мітки: посуньте стрілками')}
                    className="absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-full p-1.5"
                    style={pin(placing)}
                >
                    <MarkDot
                        kind={placing.kind}
                        className="scale-125 ring-3 ring-[#fff]"
                    />
                </button>
            )}
            <div className="absolute right-2 bottom-2 z-20 flex flex-col gap-1">
                {(
                    [
                        [Plus, tr('Збільшити'), 1.6, view.z >= 6],
                        [Minus, tr('Зменшити'), 1 / 1.6, view.z <= 1],
                    ] as const
                ).map(([Icon, label, factor, off]) => (
                    <button
                        key={label}
                        type="button"
                        aria-label={label}
                        title={label}
                        disabled={off}
                        onClick={() => zoomCentre(factor)}
                        className="gc-solid grid size-11 place-items-center rounded-xl text-[var(--gc-text)] disabled:opacity-45"
                    >
                        <Icon className="size-5" />
                    </button>
                ))}
            </div>
        </div>
    );
}
