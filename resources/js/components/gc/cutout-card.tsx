import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Контур картки з вирізом під капсулу в правому верхньому куті. Зсув 0.5px дає чітку обводку 1px
 * без обрізаних країв і подвійних кутів; усі злами — дуги.
 */
export function buildCutoutPath(
    w: number,
    h: number,
    nw: number,
    nh: number,
    R: number,
    nr: number,
): string {
    const s = 0.5;
    const l = s;
    const t = s;
    const r = w - s;
    const b = h - s;
    const outer = Math.max(0, Math.min(R, (r - l) / 2, (b - t) / 2));
    if (nw <= 0 || nh <= 0) {
        return `M ${l + outer} ${t} H ${r - outer} A ${outer} ${outer} 0 0 1 ${r} ${t + outer} V ${b - outer} A ${outer} ${outer} 0 0 1 ${r - outer} ${b} H ${l + outer} A ${outer} ${outer} 0 0 1 ${l} ${b - outer} V ${t + outer} A ${outer} ${outer} 0 0 1 ${l + outer} ${t} Z`;
    }
    const safeNw = Math.min(nw, Math.max(0, w - R * 2));
    const safeNh = Math.min(nh, Math.max(0, h - R * 2));
    const c = Math.max(0, Math.min(nr, safeNh / 2, safeNw / 2));
    const br = Math.max(0, Math.min(R, b - (t + safeNh + c)));

    return [
        `M ${l + outer} ${t}`,
        `L ${r - safeNw - c} ${t}`,
        `A ${c} ${c} 0 0 1 ${r - safeNw} ${t + c}`,
        `L ${r - safeNw} ${t + safeNh - c}`,
        `A ${c} ${c} 0 0 0 ${r - safeNw + c} ${t + safeNh}`,
        `L ${r - c} ${t + safeNh}`,
        `A ${c} ${c} 0 0 1 ${r} ${t + safeNh + c}`,
        `L ${r} ${b - br}`,
        `A ${br} ${br} 0 0 1 ${r - br} ${b}`,
        `L ${l + outer} ${b}`,
        `A ${outer} ${outer} 0 0 1 ${l} ${b - outer}`,
        `L ${l} ${t + outer}`,
        `A ${outer} ${outer} 0 0 1 ${l + outer} ${t}`,
        'Z',
    ].join(' ');
}

/**
 * «Лобі v2»: картка зі справжнім прозорим вирізом під капсулу. Обгортка прозора — жодних
 * «заплаток» кольору тла чи подвійних рамок; вміст отримує відступ справа під виріз лише в
 * першому рядку (`headerInset`), тож текст ніколи не заходить під капсулу.
 */
export function CutoutCard({
    badge,
    children,
    radius = 22,
    notchRadius = 15,
    gap = 8,
    glow = false,
    className,
}: {
    badge?: ReactNode;
    children: ReactNode;
    radius?: number;
    notchRadius?: number;
    gap?: number;
    glow?: boolean;
    className?: string;
}) {
    const rootRef = useRef<HTMLDivElement>(null);
    const badgeRef = useRef<HTMLDivElement>(null);
    const [dims, setDims] = useState({ w: 0, h: 0, bw: 0, bh: 0 });
    const id = useId().replace(/:/g, '');

    useLayoutEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        const measure = () => {
            const r = root.getBoundingClientRect();
            const b = badgeRef.current?.getBoundingClientRect();
            setDims({
                w: Math.round(r.width),
                h: Math.round(r.height),
                bw: Math.round(b?.width ?? 0),
                bh: Math.round(b?.height ?? 0),
            });
        };
        const ro = new ResizeObserver(measure);
        ro.observe(root);
        if (badgeRef.current) ro.observe(badgeRef.current);
        measure();

        return () => ro.disconnect();
    }, [badge]);

    const d = useMemo(
        () =>
            dims.w > 0 && dims.h > 0
                ? buildCutoutPath(
                      dims.w,
                      dims.h,
                      badge ? dims.bw + gap : 0,
                      badge ? dims.bh + gap : 0,
                      radius,
                      notchRadius,
                  )
                : '',
        [dims, gap, radius, notchRadius, badge],
    );

    return (
        <div
            ref={rootRef}
            className={cn('relative bg-transparent', className)}
            style={
                {
                    '--cutout-w': badge ? `${dims.bw + gap}px` : '0px',
                    '--cutout-h': badge ? `${dims.bh + gap}px` : '0px',
                    minHeight: badge ? dims.bh + gap + radius + 12 : undefined,
                } as React.CSSProperties
            }
        >
            {d && (
                <svg
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 size-full overflow-visible"
                    viewBox={`0 0 ${dims.w} ${dims.h}`}
                    preserveAspectRatio="none"
                >
                    {glow && (
                        <defs>
                            <clipPath id={`${id}-clip`}>
                                <path d={d} />
                            </clipPath>
                            <radialGradient
                                id={`${id}-glow`}
                                cx="82%"
                                cy="18%"
                                r="65%"
                            >
                                <stop
                                    offset="0%"
                                    stopColor="var(--gc-accent, #6366F1)"
                                    stopOpacity="0.14"
                                />
                                <stop
                                    offset="100%"
                                    stopColor="var(--gc-accent, #6366F1)"
                                    stopOpacity="0"
                                />
                            </radialGradient>
                        </defs>
                    )}
                    <path
                        d={d}
                        fill="var(--gc-card, #13161D)"
                        stroke="var(--gc-hairline, rgba(255,255,255,0.08))"
                        strokeWidth="1"
                    />
                    {glow && (
                        <rect
                            width={dims.w}
                            height={dims.h}
                            fill={`url(#${id}-glow)`}
                            clipPath={`url(#${id}-clip)`}
                        />
                    )}
                </svg>
            )}
            {badge && (
                <div ref={badgeRef} className="absolute top-0 right-0 z-10">
                    {badge}
                </div>
            )}
            <div className="relative z-[1]">{children}</div>
        </div>
    );
}

/** Перший рядок картки з вирізом: праворуч резервує місце під капсулу. */
export function CutoutHeader({
    children,
    className,
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'flex min-h-[var(--cutout-h)] items-center gap-2',
                className,
            )}
            style={{ paddingRight: 'calc(var(--cutout-w) + 4px)' }}
        >
            {children}
        </div>
    );
}

/** Капсула у вирізі: кольорова крапка стану + короткий текст. */
export function CutoutBadge({
    children,
    tone = 'indigo',
}: {
    children: ReactNode;
    tone?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'muted';
}) {
    const dot = {
        indigo: 'bg-indigo-500',
        emerald: 'bg-emerald-500',
        amber: 'bg-amber-500',
        rose: 'bg-rose-500',
        muted: 'bg-white/40',
    }[tone];

    return (
        <span className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-[var(--gc-hairline,rgba(255,255,255,0.08))] bg-[var(--gc-elevated,#1A1E27)] px-3 text-xs font-medium text-[var(--gc-ink-2,#D1D5DB)] tabular-nums">
            <span className={cn('size-1.5 rounded-full', dot)} />
            {children}
        </span>
    );
}
