import { MoveUpRight, Pencil } from 'lucide-react';
import { type Participant, type Room, RoomEvent, Track } from 'livekit-client';
import { type ReactNode, type RefObject, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { attachDrawLayer, DRAW_TOPIC, type DrawTool, frameRect, paintStrokes, ScreenDraw, type Stroke } from '@/lib/screen-draw';

/**
 * Малювання на показі екрана. Той, хто показує, бачить чужі стрілки просто на своєму моніторі —
 * їх малює прозоре вікно поверх усього (кліки проходять крізь нього).
 */
export function useScreenDraw(room: RefObject<Room | null>): { draw: ScreenDraw; allowed: string[]; tool: DrawTool | null; setTool: (tool: DrawTool | null) => void } {
    const [draw] = useState(() => new ScreenDraw((bytes) => void room.current?.localParticipant.publishData(bytes, { reliable: true, topic: DRAW_TOPIC }).catch(() => undefined)));
    const [tool, setTool] = useState<DrawTool | null>(null);
    const allowed = useSyncExternalStore(draw.subscribe, draw.allowedList);
    useEffect(() => {
        let shown = false;
        const sync = (): void => {
            const me = room.current?.localParticipant.identity ?? '';
            const on = me !== '' && draw.isAllowed(me);
            if (on || shown) window.gamecon.call.draw(on ? draw.on(me) : null);
            shown = on;
        };
        const off = draw.subscribe(sync);
        return () => {
            off();
            if (shown) window.gamecon.call.draw(null);
        };
    }, [draw, room]);
    return { draw, allowed, tool, setTool };
}

/** Події розмови, від яких залежить дозвіл. Викликати до підключення; після нього — `draw.start(...)`. */
export function wireDraw(draw: ScreenDraw, lk: Room): void {
    const isScreen = (pub: { source: Track.Source }): boolean => pub.source === Track.Source.ScreenShare;
    lk.on(RoomEvent.DataReceived, (bytes, who, _kind, topic) => {
        if (topic === DRAW_TOPIC && who) draw.receive(who.identity, bytes);
    });
    lk.on(RoomEvent.TrackSubscribed, (_track, pub) => {
        if (isScreen(pub)) draw.ask();
    });
    lk.on(RoomEvent.TrackUnsubscribed, (_track, pub, who: Participant) => {
        if (isScreen(pub)) draw.closed(who.identity);
    });
    lk.on(RoomEvent.LocalTrackUnpublished, (pub) => {
        if (isScreen(pub)) draw.allow(false);
    });
}

/** Полотно поверх одного показу екрана. */
export function DrawLayer({ host, video, draw, sharer, tool }: { host: RefObject<HTMLElement | null>; video: RefObject<HTMLVideoElement | null>; draw: ScreenDraw; sharer: string; tool: DrawTool | null }): null {
    const layer = useRef<ReturnType<typeof attachDrawLayer> | null>(null);
    useEffect(() => {
        if (!host.current) return;
        const next = attachDrawLayer(host.current, draw, sharer, () => [video.current?.videoWidth ?? 0, video.current?.videoHeight ?? 0]);
        layer.current = next;
        return () => {
            layer.current = null;
            next.destroy();
        };
    }, [host, video, draw, sharer]);
    useEffect(() => layer.current?.setTool(tool), [tool, sharer, draw]);
    return null;
}

/** Кнопки: своєму екрану — дозвіл, чужому з дозволом — олівець і стрілка. */
export function DrawButtons({
    draw,
    me,
    sharers,
    tool,
    onTool,
    render,
}: {
    draw: ScreenDraw;
    /** Я показую екран: мій ідентифікатор, інакше null. */
    me: string | null;
    /** Чиї екрани видно зараз. */
    sharers: string[];
    tool: DrawTool | null;
    onTool: (tool: DrawTool | null) => void;
    render: (button: { label: string; active: boolean; onClick: () => void; icon: ReactNode }) => ReactNode;
}) {
    const allowed = useSyncExternalStore(draw.subscribe, draw.allowedList);
    const mine = me !== null && allowed.includes(me);
    const open = sharers.some((who) => allowed.includes(who));
    // Дозвіл забрали — олівець гасне сам.
    useEffect(() => {
        if (!open && tool) onTool(null);
    }, [open, tool, onTool]);
    return (
        <>
            {me !== null && render({ label: mine ? 'Заборонити малювати на моєму екрані' : 'Дозволити малювати на моєму екрані', active: mine, onClick: () => draw.allow(!mine), icon: <Pencil size={18} /> })}
            {open && render({ label: 'Олівець', active: tool === 'pencil', onClick: () => onTool(tool === 'pencil' ? null : 'pencil'), icon: <Pencil size={18} /> })}
            {open && render({ label: 'Стрілка', active: tool === 'arrow', onClick: () => onTool(tool === 'arrow' ? null : 'arrow'), icon: <MoveUpRight size={18} /> })}
        </>
    );
}

/** Прозоре вікно поверх монітора, який показують: сюди приходять чужі штрихи. */
export function DrawOverlayView() {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const canvas = ref.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        let strokes: Stroke[] = [];
        let raf = 0;
        const render = (): void => {
            raf = 0;
            const ratio = window.devicePixelRatio || 1;
            const [w, h] = [window.innerWidth, window.innerHeight];
            canvas.width = Math.round(w * ratio);
            canvas.height = Math.round(h * ratio);
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            strokes = strokes.filter((s) => Date.now() - s.at < 3_000);
            if (!strokes.length) return;
            paintStrokes(ctx, strokes, frameRect(w, h, w, h));
            raf = requestAnimationFrame(render);
        };
        const off = window.gamecon.call.onDraw((next) => {
            strokes = next;
            if (!raf) raf = requestAnimationFrame(render);
        });
        return () => {
            off();
            cancelAnimationFrame(raf);
        };
    }, []);
    return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 h-full w-full" />;
}
