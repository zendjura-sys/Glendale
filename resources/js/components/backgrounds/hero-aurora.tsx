import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * «Organic Silk Aurora» — жива шовкова петля світла за героєм головної й сторінками GC ID.
 * Чистий Canvas 2D, без бібліотек і без CSS-blur на великих шарах:
 *  0) 2–3 м’які ореоли, що дрейфують фігурами Ліссажу;
 *  1) 2–3 переплетені петлі, кожна — пучок тонких напівпрозорих волокон (складки шовку),
 *     форма «дихає» сумою гармонік, а не обертається; колір переливається градієнтом уздовж контуру;
 *  2) «цифровий пил» — частинки, що дрейфують уздовж стрічки й мерехтять.
 * Тема — атрибут data-theme на <html> (той самий, що на сторінці входу): палітри темної й
 * світлої тем плавно змішуються (~500 мс). Пауза поза екраном і у фоновій вкладці,
 * один статичний кадр при prefers-reduced-motion, DPR ≤ 2, менше волокон на телефонах.
 */

type RGB = [number, number, number];
type Palette = { halos: RGB[]; strands: RGB[][]; dust: RGB[]; dark: number };

const hex = (h: string): RGB => [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
];

const DARK: Palette = {
    halos: ['#3b82f6', '#a855f7', '#22d3ee'].map(hex),
    strands: [
        ['#3b82f6', '#6366f1', '#38bdf8', '#a855f7'].map(hex),
        ['#22d3ee', '#3b82f6', '#c084fc', '#6366f1'].map(hex),
        ['#6366f1', '#a855f7', '#38bdf8', '#22d3ee'].map(hex),
    ],
    dust: ['#e0f2fe', '#38bdf8', '#c084fc'].map(hex),
    dark: 1,
};

const LIGHT: Palette = {
    halos: ['#38bdf8', '#c084fc', '#6366f1'].map(hex),
    strands: [
        ['#38bdf8', '#6366f1', '#c084fc', '#67e8f9'].map(hex),
        ['#67e8f9', '#e879f9', '#6366f1', '#38bdf8'].map(hex),
        ['#6366f1', '#38bdf8', '#e879f9', '#c084fc'].map(hex),
    ],
    dust: ['#ffffff', '#38bdf8', '#c084fc'].map(hex),
    dark: 0,
};

const mix = (a: RGB, b: RGB, k: number): RGB => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
];
const rgba = (c: RGB, a: number): string =>
    `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

function blend(a: Palette, b: Palette, k: number): Palette {
    return {
        halos: a.halos.map((c, i) => mix(c, b.halos[i], k)),
        strands: a.strands.map((s, i) =>
            s.map((c, j) => mix(c, b.strands[i][j], k)),
        ),
        dust: a.dust.map((c, i) => mix(c, b.dust[i], k)),
        dark: a.dark + (b.dark - a.dark) * k,
    };
}

const isLight = (): boolean =>
    document.documentElement.dataset.theme === 'light';

type Dust = {
    u: number;
    speed: number;
    lane: number;
    wobble: number;
    size: number;
    alpha: number;
    twinkle: number;
    seed: number;
    color: number;
};

export function HeroAurora({
    className,
    focus = { x: 0.65, y: 0.42, mobileX: 0.68 },
    scale = 1,
}: {
    className?: string;
    /** Центр композиції (частки ширини/висоти). */
    focus?: { x: number; y: number; mobileX?: number };
    /** Розмір петлі відносно контейнера. */
    scale?: number;
}) {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        const box = canvas?.parentElement;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !box || !ctx) return;

        const reduce = window.matchMedia(
            '(prefers-reduced-motion: reduce)',
        ).matches;
        let w = 0;
        let h = 0;
        let small = false;
        let dust: Dust[] = [];
        let from: Palette = isLight() ? LIGHT : DARK;
        let to: Palette = from;
        let switchedAt = -1;
        let palette = from;
        let t = 7.3; // не з нуля: перший (і статичний) кадр одразу має красиву асиметрію
        let last = 0;
        let raf = 0;
        let visible = true;
        let running = false;

        const seedDust = (): void => {
            const n = small ? 38 : 68;
            dust = Array.from({ length: n }, (_, i) => ({
                u: Math.random() * Math.PI * 2,
                speed:
                    (0.015 + Math.random() * 0.04) *
                    (Math.random() < 0.5 ? -1 : 1),
                lane: (Math.random() - 0.5) * 0.36,
                wobble: 0.4 + Math.random() * 1.2,
                size: 0.6 + Math.random() * 1.4,
                alpha: 0.35 + Math.random() * 0.6,
                twinkle: 0.8 + Math.random() * 2.4,
                seed: i * 12.9898,
                color: i % 3,
            }));
        };

        const resize = (): void => {
            const r = box.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = Math.max(1, r.width);
            h = Math.max(1, r.height);
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const wasSmall = small;
            small = w < 640;
            if (dust.length === 0 || wasSmall !== small) seedDust();
            if (!running) draw();
        };

        /** Точка петлі: радіус «дихає» сумою гармонік — форма перетікає, а не крутиться. */
        const loop = (
            loopIdx: number,
            strand: number,
            strands: number,
            theta: number,
        ): [number, number] => {
            const base =
                Math.min(w, h * 1.25) * 0.3 * scale * (small ? 1.15 : 1);
            const phase = loopIdx * 2.1;
            const spread = base * 0.16 * (strand / strands - 0.5);
            const r =
                base +
                spread +
                base * 0.11 * Math.sin(2 * theta + t * 0.45 + phase) +
                base * 0.07 * Math.cos(3 * theta - t * 0.32 + phase * 0.6) +
                base * 0.035 * Math.sin(5 * theta + t * 0.21 + strand * 0.045);
            const tilt =
                ((loopIdx - 1) * 14 + 8 * Math.sin(t * 0.13 + phase)) *
                (Math.PI / 180);
            const sx = 1.18 + 0.06 * Math.sin(t * 0.17 + phase);
            const sy = 0.82 + 0.05 * Math.cos(t * 0.19 + phase);
            const x = Math.cos(theta) * r * sx;
            const y = Math.sin(theta) * r * sy;
            const cx = w * (small ? (focus.mobileX ?? focus.x) : focus.x);
            const cy = h * focus.y;

            return [
                cx + x * Math.cos(tilt) - y * Math.sin(tilt),
                cy + x * Math.sin(tilt) + y * Math.cos(tilt),
            ];
        };

        const draw = (): void => {
            ctx.clearRect(0, 0, w, h);
            const dark = palette.dark;
            const cx = w * (small ? (focus.mobileX ?? focus.x) : focus.x);
            const cy = h * focus.y;
            const R = Math.min(w, h * 1.25) * 0.55 * scale;

            // 0) Ореоли.
            ctx.globalCompositeOperation =
                dark > 0.5 ? 'screen' : 'source-over';
            palette.halos.forEach((c, i) => {
                const hx = cx + R * 0.35 * Math.sin(t * 0.2 + i * 2.2);
                const hy = cy + R * 0.25 * Math.cos(t * 0.17 + i * 1.7);
                const g = ctx.createRadialGradient(
                    hx,
                    hy,
                    0,
                    hx,
                    hy,
                    R * (0.8 + i * 0.15),
                );
                g.addColorStop(0, rgba(c, 0.12 + 0.1 * dark));
                g.addColorStop(1, rgba(c, 0));
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, w, h);
            });

            // 1) Шовкові волокна.
            const loops = 3;
            const strands = small ? 16 : 24;
            const points = small ? 64 : 78;
            for (let l = 0; l < loops; l++) {
                const colors = palette.strands[l];
                const gx = Math.cos(t * 0.11 + l) * R;
                const gy = Math.sin(t * 0.09 + l * 1.3) * R;
                const grad = ctx.createLinearGradient(
                    cx - gx,
                    cy - gy,
                    cx + gx,
                    cy + gy,
                );
                colors.forEach((c, i) =>
                    grad.addColorStop(i / (colors.length - 1), rgba(c, 1)),
                );
                for (let s = 0; s < strands; s++) {
                    const edge = Math.abs(s / (strands - 1) - 0.5) * 2; // 0 у середині пучка, 1 на краях
                    const thin = s % 5 === 0;
                    ctx.globalCompositeOperation =
                        dark > 0.5
                            ? 'screen'
                            : thin
                              ? 'lighter'
                              : 'source-over';
                    ctx.globalAlpha =
                        (dark > 0.5 ? 0.2 - edge * 0.14 : 0.13 - edge * 0.09) *
                        (l === 0 ? 1 : 0.75);
                    ctx.lineWidth = thin ? 0.7 : 0.9 + (1 - edge) * 1.5;
                    ctx.strokeStyle =
                        thin && dark <= 0.5 ? 'rgba(255,255,255,0.9)' : grad;
                    const pts: [number, number][] = [];
                    for (let i = 0; i < points; i++)
                        pts.push(
                            loop(l, s, strands, (i / points) * Math.PI * 2),
                        );
                    ctx.beginPath();
                    const mid = (
                        a: [number, number],
                        b: [number, number],
                    ): [number, number] => [
                        (a[0] + b[0]) / 2,
                        (a[1] + b[1]) / 2,
                    ];
                    const start = mid(pts[points - 1], pts[0]);
                    ctx.moveTo(start[0], start[1]);
                    for (let i = 0; i < points; i++) {
                        const m2 = mid(pts[i], pts[(i + 1) % points]);
                        ctx.quadraticCurveTo(
                            pts[i][0],
                            pts[i][1],
                            m2[0],
                            m2[1],
                        );
                    }
                    ctx.closePath();
                    ctx.stroke();
                }
            }

            // 2) Цифровий пил.
            ctx.globalCompositeOperation =
                dark > 0.5 ? 'lighter' : 'source-over';
            for (const d of dust) {
                const strand = Math.round((0.5 + d.lane) * (strands - 1));
                const [px, py] = loop(d.color, strand, strands, d.u);
                const wob = Math.sin(t * d.wobble + d.seed) * 4;
                const a =
                    d.alpha *
                    (0.35 + 0.65 * Math.sin(t * d.twinkle + d.seed)) *
                    (dark > 0.5 ? 0.9 : 0.6);
                if (a <= 0.02) continue;
                ctx.globalAlpha = a;
                ctx.fillStyle = rgba(palette.dust[d.color], 1);
                ctx.beginPath();
                ctx.arc(px + wob, py - wob * 0.6, d.size, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
        };

        const frame = (now: number): void => {
            const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
            last = now;
            t += dt;
            for (const d of dust) d.u += d.speed * dt;
            if (switchedAt >= 0) {
                const k = Math.min(1, (now - switchedAt) / 500);
                palette = blend(from, to, k * k * (3 - 2 * k));
                if (k >= 1) switchedAt = -1;
            }
            draw();
            raf = requestAnimationFrame(frame);
        };

        const start = (): void => {
            if (running || reduce || !visible || document.hidden) return;
            running = true;
            last = 0; // без стрибка після паузи
            raf = requestAnimationFrame(frame);
        };
        const stop = (): void => {
            running = false;
            cancelAnimationFrame(raf);
        };

        const ro = new ResizeObserver(resize);
        ro.observe(box);
        const io = new IntersectionObserver(([e]) => {
            visible = e.isIntersecting;
            if (visible) start();
            else stop();
        });
        io.observe(box);
        const onVisibility = (): void => (document.hidden ? stop() : start());
        document.addEventListener('visibilitychange', onVisibility);
        const mo = new MutationObserver(() => {
            const next = isLight() ? LIGHT : DARK;
            if (next.dark === to.dark) return;
            from = palette;
            to = next;
            if (running) switchedAt = performance.now();
            else {
                palette = next;
                draw();
            }
        });
        mo.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme'],
        });

        resize();
        start();

        return () => {
            stop();
            ro.disconnect();
            io.disconnect();
            mo.disconnect();
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [focus.x, focus.y, focus.mobileX, scale]);

    return (
        <div
            aria-hidden
            className={cn(
                'pointer-events-none absolute inset-0 z-0 overflow-hidden',
                className,
            )}
        >
            <canvas
                ref={ref}
                aria-hidden
                className="pointer-events-none block size-full"
            />
        </div>
    );
}
