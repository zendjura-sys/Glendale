import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { type Source, StudioEngine } from './engine';
import { type Rect, type Guide, snapMove, cropByDrag } from './pure';

/** Превʼю: полотно виходу в масштабі + рамка обраного джерела з перетягуванням і ручкою розміру. */
export function Preview({ engine, selected, onSelect, onChange }: { engine: StudioEngine; selected: string | null; onSelect: (id: string | null) => void; onChange: () => void }) {
    const box = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);
    const program = useRef<HTMLDivElement>(null);
    const studio = !!engine.config.studioMode;
    const [orient, setOrient] = useState<'h' | 'v'>('h');
    const [guides, setGuides] = useState<Guide[]>([]);
    // 9:16 редагуємо поза режимом студії: вертикаль завжди показує сцену в ефірі.
    const vert = orient === 'v' && !!engine.config.vertical?.on && !studio;
    const { width, height } = vert ? engine.verticalSize : engine.config.output;
    /** Положення джерела в тому виході, який зараз редагуємо. */
    const geom = (s: Source): Rect => (vert ? engine.vrect(s) : s);
    const setGeom = (s: Source, r: Partial<Rect>): void => {
        if (vert) s.v = { ...engine.vrect(s), ...(s.v?.hidden ? { hidden: true } : {}), ...r };
        else Object.assign(s, r);
    };
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        // Режим студії: праворуч «Ефір» (вихід), ліворуч редагований «Попередній перегляд».
        const editable = vert ? engine.verticalCanvas : studio ? engine.previewCanvas : engine.canvas;
        editable.className = 'absolute inset-0 h-full w-full';
        el.prepend(editable);
        if (studio && program.current) {
            engine.canvas.className = 'absolute inset-0 h-full w-full';
            program.current.prepend(engine.canvas);
        }
        const observer = new ResizeObserver(() => setScale(el.clientWidth / width));
        observer.observe(el);
        return () => {
            observer.disconnect();
            editable.remove();
            if (studio) engine.canvas.remove();
        };
    }, [engine, width, studio, vert]);
    const scene = vert ? engine.scene : engine.editScene;
    const source = scene.sources.find((s) => s.id === selected);

    const drag = (e: ReactPointerEvent, mode: 'move' | 'resize'): void => {
        if (!source || source.locked) return;
        e.stopPropagation();
        const g0 = geom(source);
        const start = { x: e.clientX, y: e.clientY, sx: g0.x, sy: g0.y, sw: g0.w, sh: g0.h, crop: source.filters?.crop };
        const hasPixels = ['screen', 'window', 'camera', 'image', 'media', 'browser'].includes(source.kind);
        const ratio = g0.w / g0.h;
        const onMove = (ev: PointerEvent): void => {
            const dx = (ev.clientX - start.x) / scale;
            const dy = (ev.clientY - start.y) / scale;
            if (mode === 'move') {
                // Прилипання до країв і центру полотна та до інших джерел; Ctrl — без прилипання.
                const next = { x: Math.round(start.sx + dx), y: Math.round(start.sy + dy), w: start.sw, h: start.sh };
                const others = scene.sources.filter((o) => o.id !== source.id && o.visible && !(vert && o.v?.hidden)).map(geom);
                const snapped = ev.ctrlKey ? { x: next.x, y: next.y, guides: [] } : snapMove(next, others, { width, height }, 10 / Math.max(0.1, scale) / 2);
                setGeom(source, { x: snapped.x, y: snapped.y });
                setGuides(snapped.guides);
            } else if (ev.altKey && hasPixels) {
                // Alt + ручка: обрізати праворуч і знизу замість зміни розміру.
                source.filters = { ...source.filters, crop: cropByDrag(start.crop, dx, dy, start.sw, start.sh) };
            } else {
                const w = Math.max(40, Math.round(start.sw + dx));
                setGeom(source, { w, h: ev.shiftKey ? Math.max(20, Math.round(start.sh + dy)) : Math.round(w / ratio) });
            }
            onChange();
        };
        const onUp = (): void => {
            setGuides([]);
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const pick = (e: ReactPointerEvent<HTMLDivElement>): void => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - rect.left) / scale;
        const y = (e.clientY - rect.top) / scale;
        const hit = [...scene.sources].reverse().find((s) => {
            const g = geom(s);
            return s.visible && !(vert && s.v?.hidden) && x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h;
        });
        onSelect(hit?.id ?? null);
        if (hit && !hit.locked) {
            const synthetic = e;
            requestAnimationFrame(() => undefined);
            if (hit.id === selected) drag(synthetic, 'move');
        }
    };

    const sg = source ? geom(source) : null;
    const editor = (
            <div ref={box} onPointerDown={pick} className={`relative overflow-hidden rounded-xl bg-black ring-1 ring-ink/10 ${vert ? 'h-full max-h-full' : 'w-full'}`} style={{ aspectRatio: `${width} / ${height}`, width: !vert && !studio && engine.config.vertical?.on ? `min(100cqw, calc(100cqh * ${width} / ${height}))` : undefined }}>
                {source && sg && !(vert && source.v?.hidden) && (
                    <div
                        onPointerDown={(e) => drag(e, 'move')}
                        className={`absolute ring-2 ${source.locked ? 'ring-ink/40' : 'cursor-move ring-gc-accent'}`}
                        style={{ left: sg.x * scale, top: sg.y * scale, width: sg.w * scale, height: sg.h * scale, transform: source.rotation ? `rotate(${source.rotation}deg)` : undefined }}
                        title="Перетягніть · Ctrl — без прилипання · Alt + ручка — обрізати"
                    >
                        {!source.locked && <span onPointerDown={(e) => drag(e, 'resize')} className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-sm bg-gc-action" />}
                    </div>
                )}
                {guides.map((g) => (
                    <span
                        key={`${g.axis}${g.at}`}
                        aria-hidden
                        className="pointer-events-none absolute bg-fuchsia-400/80"
                        style={g.axis === 'x' ? { left: g.at * scale, top: 0, bottom: 0, width: 1 } : { top: g.at * scale, left: 0, right: 0, height: 1 }}
                    />
                ))}
            </div>
    );
    if (!studio) {
        if (!engine.config.vertical?.on) return <div className="flex min-h-0 items-center justify-center">{editor}</div>;
        const tab = (o: 'h' | 'v', text: string): ReactNode => (
            <button type="button" onClick={() => setOrient(o)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${orient === o ? 'bg-ink/10 text-ink' : 'text-ink/65 hover:text-ink/80'}`}>
                {text}
            </button>
        );
        return (
            <div className="flex min-h-0 flex-col items-center gap-2">
                <div className="flex shrink-0 gap-1 rounded-lg bg-ink/[0.04] p-0.5 ring-1 ring-ink/10">
                    {tab('h', '16:9 · основний')}
                    {tab('v', '9:16 · вертикаль')}
                </div>
                {/* Контейнер розміру: прев'ю 16:9 вписується й не налазить на перемикач. */}
                <div className="flex min-h-0 w-full flex-1 items-center justify-center [container-type:size]">{editor}</div>
                {vert && <p className="shrink-0 text-[11px] text-ink/65">Вертикаль показує сцену в ефірі. Розташування тут не змінює основний вихід.</p>}
            </div>
        );
    }
    const label = 'mb-1 text-center text-[11px] font-semibold tracking-wide uppercase';
    return (
        <div className="grid min-h-0 grid-cols-2 items-center gap-3">
            <div>
                <div className={`${label} text-gc-accent`}>Попередній перегляд · {scene.name}</div>
                {editor}
            </div>
            <div>
                <div className={`${label} text-rose-300`}>Ефір · {engine.scene.name}</div>
                <div ref={program} className="relative w-full overflow-hidden rounded-xl bg-black ring-1 ring-rose-400/40" style={{ aspectRatio: `${width} / ${height}` }} />
            </div>
        </div>
    );
}
