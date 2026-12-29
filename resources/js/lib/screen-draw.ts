/**
 * Малювання поверх показу екрана: олівець і стрілка, слід зникає за 3 секунди. Ніде не зберігається —
 * лише канал даних розмови. Дозвіл дає той, хто показує екран; без нього чужі штрихи не малюємо.
 * Спільне для сайту й ПК; Android — `mobile/lib/screen_draw.dart` (той самий формат повідомлень).
 */
export const DRAW_TOPIC = 'gc-draw';
/** Стільки живе слід після останньої точки. */
export const DRAW_TTL = 3_000;
const FADE = 600;
/** Не частіше 20 повідомлень на секунду: 60 мс — це 16. */
export const DRAW_EVERY = 60;
const MAX_STROKES = 60;
const MAX_POINTS = 600;
const MAX_CHUNK = 60;
/** Чужий клієнт може слати частіше, ніж домовлено: зайве відкидаємо. */
const MAX_PER_SECOND = 30;

export type DrawTool = 'pencil' | 'arrow';
/** Частка кадру: 0…1 від лівого верхнього кута. */
export type DrawPoint = [number, number];
export type Stroke = {
    key: string;
    who: string;
    /** Чий екран. */
    to: string;
    tool: DrawTool;
    points: DrawPoint[];
    at: number;
};

type Message =
    | { t: 'on'; on: boolean }
    | { t: '?' }
    | { t: 's'; to: string; id: string; k: 'p' | 'a'; p: DrawPoint[] };

const COLORS = [
    '#FF4D5E',
    '#FFC53D',
    '#3DDC84',
    '#38BDF8',
    '#C084FC',
    '#FF8A3D',
    '#F472B6',
    '#A3E635',
];

/** Колір — за учасником: у всіх однаковий. */
export function drawColor(who: string): string {
    let hash = 0;
    for (const char of who) hash = (hash * 31 + char.charCodeAt(0)) % 9973;

    return COLORS[hash % COLORS.length];
}

/** Де всередині коробки лежить кадр, показаний цілком (з полями збоку чи згори). */
export function frameRect(
    boxW: number,
    boxH: number,
    frameW: number,
    frameH: number,
): { x: number; y: number; w: number; h: number } {
    if (!(boxW > 0 && boxH > 0 && frameW > 0 && frameH > 0))
        return { x: 0, y: 0, w: 0, h: 0 };
    const scale = Math.min(boxW / frameW, boxH / frameH);
    const w = frameW * scale;
    const h = frameH * scale;

    return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

const clamp = (n: number) =>
    Math.round(Math.min(1, Math.max(0, n)) * 10_000) / 10_000;

const isPoint = (p: unknown): p is DrawPoint =>
    Array.isArray(p) &&
    p.length === 2 &&
    p.every((n) => typeof n === 'number' && Number.isFinite(n));

export class ScreenDraw {
    /** Хто дозволив малювати на своєму екрані. */
    private allowed = new Set<string>();
    private strokes = new Map<string, Stroke>();
    private listeners = new Set<() => void>();
    private rate = new Map<string, { from: number; count: number }>();
    private me = '';
    private list: string[] = [];
    private current: Stroke | null = null;
    private queue: { stroke: Stroke; id: string; points: DrawPoint[] }[] = [];
    private timer: ReturnType<typeof setTimeout> | null = null;
    private sentAt = 0;
    private serial = 0;

    constructor(
        private readonly send: (bytes: Uint8Array<ArrayBuffer>) => void,
    ) {}

    subscribe = (fn: () => void) => {
        this.listeners.add(fn);

        return () => void this.listeners.delete(fn);
    };

    /** Для useSyncExternalStore: новий масив лише тоді, коли дозвіл справді змінився. */
    allowedList = () => this.list;

    private changed() {
        this.listeners.forEach((fn) => fn());
    }

    /** Почалася розмова: з’ясувати, хто вже дозволив малювати. */
    start(me: string) {
        this.reset();
        this.me = me;
    }

    reset() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.queue = [];
        this.current = null;
        this.allowed.clear();
        this.strokes.clear();
        this.rate.clear();
        this.list = [];
        this.me = '';
        this.changed();
    }

    isAllowed(sharer: string) {
        return this.allowed.has(sharer);
    }

    /** Той, хто показує екран: дозволити чи забрати дозвіл. */
    allow(on: boolean) {
        if (!this.me || this.allowed.has(this.me) === on) return;
        this.setAllowed(this.me, on);
        this.post({ t: 'on', on });
    }

    /** З’явився чужий екран: спитати, чи дозволено малювати (ми могли зайти пізніше). */
    ask() {
        if (this.me) this.post({ t: '?' });
    }

    /** Показ скінчився або людина вийшла. */
    closed(sharer: string) {
        if (sharer === this.me) this.allow(false);
        else this.setAllowed(sharer, false);
    }

    private setAllowed(sharer: string, on: boolean) {
        if (on) this.allowed.add(sharer);
        else {
            this.allowed.delete(sharer);
            for (const [key, s] of this.strokes)
                if (s.to === sharer) this.strokes.delete(key);
            this.queue = this.queue.filter((q) => q.stroke.to !== sharer);
            if (this.current?.to === sharer) this.current = null;
        }
        this.list = [...this.allowed];
        this.changed();
    }

    begin(to: string, tool: DrawTool, point: DrawPoint) {
        if (!this.me || !this.allowed.has(to)) return;
        const id = `${Date.now().toString(36)}${(this.serial += 1)}`;
        const at: DrawPoint = [clamp(point[0]), clamp(point[1])];
        this.current = {
            key: `${this.me}:${id}`,
            who: this.me,
            to,
            tool,
            points: [at],
            at: Date.now(),
        };
        this.queue.push({ stroke: this.current, id, points: [at] });
        this.put(this.current);
        this.pump();
    }

    move(point: DrawPoint) {
        const stroke = this.current;
        if (!stroke) return;
        const at: DrawPoint = [clamp(point[0]), clamp(point[1])];
        const last = stroke.points[stroke.points.length - 1];
        if (Math.hypot(at[0] - last[0], at[1] - last[1]) < 0.002) return;
        const id = stroke.key.slice(this.me.length + 1);
        let waiting = this.queue.find((q) => q.stroke === stroke);
        if (!waiting) {
            waiting = { stroke, id, points: [] };
            this.queue.push(waiting);
        }
        if (stroke.tool === 'arrow') {
            stroke.points = [stroke.points[0], at];
            waiting.points = [...stroke.points];
        } else {
            if (stroke.points.length >= MAX_POINTS) return;
            stroke.points.push(at);
            waiting.points.push(at);
        }
        stroke.at = Date.now();
        this.put(stroke);
        this.pump();
    }

    end() {
        this.current = null;
    }

    /** Одне повідомлення за DRAW_EVERY мс, скільки б точок не назбиралося. */
    private pump() {
        if (this.timer || this.queue.length === 0) return;
        const wait = Math.max(0, this.sentAt + DRAW_EVERY - Date.now());
        if (wait > 0) {
            this.timer = setTimeout(() => {
                this.timer = null;
                this.pump();
            }, wait);

            return;
        }
        const next = this.queue[0];
        const points = next.points.splice(0, MAX_CHUNK);
        if (next.stroke.tool === 'arrow') next.points = [];
        if (next.points.length === 0) this.queue.shift();
        this.sentAt = Date.now();
        this.post({
            t: 's',
            to: next.stroke.to,
            id: next.id,
            k: next.stroke.tool === 'arrow' ? 'a' : 'p',
            p: points,
        });
        this.pump();
    }

    private post(message: Message) {
        this.send(new TextEncoder().encode(JSON.stringify(message)));
    }

    /** Повідомлення з каналу: `who` дає сервер голосу, підробити його не можна. */
    receive(who: string, bytes: Uint8Array) {
        if (!who || who === this.me || bytes.length > 4_096) return;
        const now = Date.now();
        const rate = this.rate.get(who);
        if (!rate || now - rate.from >= 1_000)
            this.rate.set(who, { from: now, count: 1 });
        else if ((rate.count += 1) > MAX_PER_SECOND) return;

        let message: Partial<Message> & Record<string, unknown>;
        try {
            message = JSON.parse(new TextDecoder().decode(bytes));
        } catch {
            return;
        }
        if (typeof message !== 'object' || message === null) return;
        if (message.t === '?') {
            if (this.allowed.has(this.me)) this.post({ t: 'on', on: true });
        } else if (message.t === 'on') {
            const on = message.on === true;
            if (this.allowed.has(who) !== on) this.setAllowed(who, on);
        } else if (message.t === 's') this.stroke(who, message, now);
    }

    private stroke(who: string, m: Record<string, unknown>, now: number) {
        const { to, id, p } = m;
        if (typeof to !== 'string' || !this.allowed.has(to)) return;
        if (typeof id !== 'string' || id === '' || id.length > 24) return;
        if (!Array.isArray(p) || p.length > MAX_CHUNK) return;
        const points = p
            .filter(isPoint)
            .map(([x, y]): DrawPoint => [clamp(x), clamp(y)]);
        if (points.length === 0) return;
        const key = `${who}:${id}`;
        const old = this.strokes.get(key);
        const tool = m.k === 'a' ? 'arrow' : 'pencil';
        this.put({
            key,
            who,
            to,
            tool,
            points:
                tool === 'arrow'
                    ? [points[0], points[points.length - 1]]
                    : [...(old?.points ?? []), ...points].slice(-MAX_POINTS),
            at: now,
        });
    }

    private put(stroke: Stroke) {
        this.strokes.set(stroke.key, stroke);
        for (const key of this.strokes.keys()) {
            if (this.strokes.size <= MAX_STROKES) break;
            this.strokes.delete(key);
        }
        this.changed();
    }

    /** Живі штрихи на цьому екрані; старі прибираємо тут же. */
    on(sharer: string, now = Date.now()): Stroke[] {
        const live: Stroke[] = [];
        for (const [key, s] of this.strokes) {
            if (now - s.at >= DRAW_TTL) this.strokes.delete(key);
            else if (s.to === sharer) live.push(s);
        }

        return live;
    }
}

/** Намалювати штрихи в прямокутнику кадру. */
export function paintStrokes(
    ctx: CanvasRenderingContext2D,
    strokes: Stroke[],
    rect: { x: number; y: number; w: number; h: number },
    now = Date.now(),
) {
    const size = Math.max(3, Math.min(rect.w, rect.h) / 110);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of strokes) {
        const pts = stroke.points.map(([x, y]): DrawPoint => [
            rect.x + x * rect.w,
            rect.y + y * rect.h,
        ]);
        ctx.globalAlpha = Math.min(
            1,
            Math.max(0, (DRAW_TTL - (now - stroke.at)) / FADE),
        );
        ctx.beginPath();
        ctx.moveTo(...pts[0]);
        if (pts.length === 1) ctx.lineTo(...pts[0]);
        for (const p of pts.slice(1)) ctx.lineTo(...p);
        if (stroke.tool === 'arrow' && pts.length > 1) {
            const [from, to] = [pts[0], pts[pts.length - 1]];
            const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
            const head = Math.min(
                size * 6,
                Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.5,
            );
            for (const side of [-0.5, 0.5]) {
                ctx.moveTo(...to);
                ctx.lineTo(
                    to[0] - head * Math.cos(angle + side),
                    to[1] - head * Math.sin(angle + side),
                );
            }
        }
        // Темна облямівка: видно й на світлому, і на темному екрані.
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = size + 3;
        ctx.stroke();
        ctx.strokeStyle = drawColor(stroke.who);
        ctx.lineWidth = size;
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}

/**
 * Полотно поверх відео. Поки інструмент не вибрано, дотиків не перехоплює. Розмір кадру читаємо щокадру:
 * телефон могли повернути посеред малювання.
 */
export function attachDrawLayer(
    host: HTMLElement,
    draw: ScreenDraw,
    sharer: string,
    frame: () => [number, number],
) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText =
        'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';
    host.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    let tool: DrawTool | null = null;
    let raf = 0;
    const rect = () =>
        frameRect(canvas.clientWidth, canvas.clientHeight, ...frame());

    const render = () => {
        raf = 0;
        const strokes = draw.on(sharer);
        const ratio = window.devicePixelRatio || 1;
        const w = Math.round(canvas.clientWidth * ratio);
        const h = Math.round(canvas.clientHeight * ratio);
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        if (!ctx) return;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, w, h);
        if (strokes.length === 0) return;
        paintStrokes(ctx, strokes, rect());
        raf = requestAnimationFrame(render);
    };
    const wake = () => {
        if (!raf) raf = requestAnimationFrame(render);
    };
    const off = draw.subscribe(wake);

    const at = (e: PointerEvent): DrawPoint | null => {
        const box = canvas.getBoundingClientRect();
        const r = rect();
        if (r.w === 0 || box.width === 0) return null;
        const scale = canvas.clientWidth / box.width;

        return [
            ((e.clientX - box.left) * scale - r.x) / r.w,
            ((e.clientY - box.top) * scale - r.y) / r.h,
        ];
    };
    let pointer: number | null = null;
    canvas.addEventListener('pointerdown', (e) => {
        const p = at(e);
        // Поля навколо кадру — не екран.
        if (!tool || pointer !== null || e.button !== 0 || !p) return;
        if (p.some((n) => n < 0 || n > 1)) return;
        e.preventDefault();
        pointer = e.pointerId;
        canvas.setPointerCapture(e.pointerId);
        draw.begin(sharer, tool, p);
    });
    canvas.addEventListener('pointermove', (e) => {
        const p = e.pointerId === pointer ? at(e) : null;
        if (p) draw.move(p);
    });
    const stop = (e: PointerEvent) => {
        if (e.pointerId !== pointer) return;
        pointer = null;
        draw.end();
    };
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
    // Клік олівцем не має згортати плитку під ним.
    canvas.addEventListener('click', (e) => e.stopPropagation());

    return {
        setTool(next: DrawTool | null) {
            tool = next;
            canvas.style.pointerEvents = next ? 'auto' : 'none';
            canvas.style.touchAction = next ? 'none' : '';
            canvas.style.cursor = next ? 'crosshair' : '';
            if (!next && pointer !== null) {
                pointer = null;
                draw.end();
            }
        },
        destroy() {
            off();
            if (raf) cancelAnimationFrame(raf);
            canvas.remove();
        },
    };
}
