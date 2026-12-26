import { Head, Link } from '@inertiajs/react';
import {
    ArrowLeft,
    Eraser,
    Flag,
    ImageOff,
    ImagePlus,
    Save,
    Send,
    Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { toast } from 'sonner';
import { ReportDialog } from '@/components/gc/report-dialog';
import { btnGhost } from '@/components/families/ui';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Point = [number, number];
type Stroke = { tool: string; color: string; points: Point[]; by?: number };
type Board = {
    id: number;
    title: string;
    map: string;
    map_label: string;
    party_id: number | null;
    saved: boolean;
    version: number;
    can_edit: boolean;
    mine: boolean;
    /** Дошка дзвінка чи голосової кімнати. */
    room: string | null;
    can_clear: boolean;
    can_image: boolean;
    /** Своє тло — скріншот замість сітки. */
    image: string | null;
    chat_id: number | null;
    strokes: Stroke[] | null;
};

const TOOL_LABELS: Record<string, string> = {
    arrow: tr('Стрілка'),
    line: tr('Лінія'),
    dot: tr('Точка'),
    grenade: tr('Граната'),
    smoke: tr('Дим'),
    flash: tr('Флешка'),
};
const COLORS = [
    '#6b8afd',
    '#ff7a55',
    '#4ade80',
    '#facc15',
    '#f472b6',
    '#ffffff',
];

/** Малює тло (скріншот або сітку з назвою мапи) і всі штрихи на canvas. */
function draw(
    canvas: HTMLCanvasElement,
    strokes: Stroke[],
    label: string,
    pending: Stroke | null,
    image: HTMLImageElement | null,
) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#16181d';
    ctx.fillRect(0, 0, w, h);
    if (image) {
        // Увесь скріншот у квадраті дошки — щоб штрихи в усіх лягали в ті самі місця.
        const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
        const [iw, ih] = [
            image.naturalWidth * scale,
            image.naturalHeight * scale,
        ];
        ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih);
    }
    if (!image) {
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        for (let i = 1; i < 10; i++) {
            ctx.beginPath();
            ctx.moveTo((w / 10) * i, 0);
            ctx.lineTo((w / 10) * i, h);
            ctx.moveTo(0, (h / 10) * i);
            ctx.lineTo(w, (h / 10) * i);
            ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.font = `600 ${Math.round(w / 12)}px Onest, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, w / 2, h / 2);
    }

    for (const s of pending ? [...strokes, pending] : strokes) {
        const pts = s.points.map(([x, y]) => [x * w, y * h] as const);
        if (pts.length === 0) continue;
        ctx.strokeStyle = s.color;
        ctx.fillStyle = s.color;
        ctx.lineWidth = Math.max(2, w / 220);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const [x0, y0] = pts[0];
        const [x1, y1] = pts[pts.length - 1];
        if (s.tool === 'dot') {
            ctx.beginPath();
            ctx.arc(x0, y0, w / 90, 0, Math.PI * 2);
            ctx.fill();
            continue;
        }
        if (s.tool === 'grenade' || s.tool === 'smoke' || s.tool === 'flash') {
            const r = s.tool === 'smoke' ? w / 28 : w / 45;
            ctx.globalAlpha = s.tool === 'smoke' ? 0.35 : 0.55;
            ctx.beginPath();
            ctx.arc(x1, y1, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            if (pts.length > 1) {
                ctx.setLineDash([6, 6]);
                ctx.beginPath();
                ctx.moveTo(x0, y0);
                ctx.lineTo(x1, y1);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            continue;
        }
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
        ctx.stroke();
        if (s.tool === 'arrow' && pts.length > 1) {
            const [px, py] = pts[Math.max(0, pts.length - 4)];
            const angle = Math.atan2(y1 - py, x1 - px);
            const size = w / 45;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(
                x1 - size * Math.cos(angle - 0.45),
                y1 - size * Math.sin(angle - 0.45),
            );
            ctx.lineTo(
                x1 - size * Math.cos(angle + 0.45),
                y1 - size * Math.sin(angle + 0.45),
            );
            ctx.closePath();
            ctx.fill();
        }
    }
}

/** Тактична дошка паті, дзвінка чи голосової кімнати: усі малюють наживо, розстановку можна зберегти. */
export default function TacticBoardPage({
    board: initial,
    tools,
}: {
    board: Board;
    tools: string[];
}) {
    const [board, setBoard] = useState(initial);
    const [tool, setTool] = useState(tools[0] ?? 'arrow');
    const [color, setColor] = useState(COLORS[0]);
    const canvas = useRef<HTMLCanvasElement>(null);
    const pending = useRef<Stroke | null>(null);
    const version = useRef(initial.version);
    const [image, setImage] = useState<HTMLImageElement | null>(null);
    const [reporting, setReporting] = useState(false);
    const [sending, setSending] = useState(false);
    useEffect(() => {
        if (!board.image) return setImage(null);
        const next = new Image();
        next.onload = () => setImage(next);
        next.src = board.image;

        return () => {
            next.onload = null;
        };
    }, [board.image]);

    const repaint = useCallback(() => {
        if (canvas.current) {
            draw(
                canvas.current,
                board.strokes ?? [],
                board.map_label,
                pending.current,
                image,
            );
        }
    }, [board, image]);

    useEffect(() => {
        version.current = board.version;
        repaint();
    }, [board, repaint]);

    // Наживо: питаємо версію раз на 1,5 с; нові штрихи інших учасників — одразу.
    useEffect(() => {
        if (board.saved) return;
        const timer = window.setInterval(() => {
            if (pending.current) return;
            void api<Board & { same?: boolean }>(
                'GET',
                `/party/boards/${board.id}?v=${version.current}`,
            )
                .then((r) => {
                    if (!r.same) setBoard(r);
                })
                .catch(() => undefined);
        }, 1500);
        return () => window.clearInterval(timer);
    }, [board.id, board.saved]);

    const point = (e: ReactPointerEvent<HTMLCanvasElement>): Point => {
        const rect = e.currentTarget.getBoundingClientRect();
        return [
            Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
            Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
        ];
    };
    const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
        if (!board.can_edit) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pending.current = { tool, color, points: [point(e)] };
        repaint();
    };
    const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
        if (!pending.current || tool === 'dot') return;
        const p = point(e);
        const pts = pending.current.points;
        const last = pts[pts.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.008) {
            pending.current.points =
                tool === 'line' || tool === 'arrow'
                    ? [...pts, p].slice(-200)
                    : [pts[0], p];
            repaint();
        }
    };
    const up = () => {
        const stroke = pending.current;
        if (!stroke) return;
        void api<Board>('POST', `/party/boards/${board.id}/strokes`, stroke)
            .then(setBoard)
            .catch((e) =>
                toast.error(
                    e instanceof Error
                        ? e.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
            )
            .finally(() => {
                pending.current = null;
                repaint();
            });
    };
    const action = (path: string, method: 'POST' | 'DELETE' = 'POST') =>
        void api<Board>(method, `/party/boards/${board.id}/${path}`).then(
            setBoard,
            (e) =>
                toast.error(
                    e instanceof Error
                        ? e.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
        );
    const background = (file: File | null) => {
        const form = new FormData();
        if (file) form.append('image', file);
        void api<Board>('POST', `/party/boards/${board.id}/image`, form)
            .then(setBoard)
            .catch((e) =>
                toast.error(
                    e instanceof Error
                        ? e.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
            );
    };
    const send = () => {
        if (!canvas.current || !board.chat_id) return;
        setSending(true);
        canvas.current.toBlob((blob) => {
            if (!blob) return setSending(false);
            const form = new FormData();
            form.append(
                'images[]',
                new File([blob], 'board.png', { type: 'image/png' }),
            );
            void api('POST', `/messages/${board.chat_id}`, form)
                .then(() => toast.success(tr('Надіслано в чат')))
                .catch((e) =>
                    toast.error(
                        e instanceof Error
                            ? e.message
                            : tr('Не вдалося. Спробуйте ще раз.'),
                    ),
                )
                .finally(() => setSending(false));
        }, 'image/png');
    };
    const save = () => {
        const title = window.prompt(tr('Назва розстановки'), board.title);
        if (!title) return;
        void api<Board>('POST', `/party/boards/${board.id}/save`, { title })
            .then(() => toast.success(tr('Розстановку збережено')))
            .catch(() => toast.error(tr('Не вдалося зберегти')));
    };

    return (
        <>
            <Head title={`${board.title} · ${tr('Тактична дошка')}`} />
            <div className="mx-auto max-w-4xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                        href={
                            board.party_id
                                ? `/party/${board.party_id}`
                                : board.chat_id
                                  ? `/messages/${board.chat_id}`
                                  : '/party/hub#boards'
                        }
                        className="inline-flex items-center gap-1.5 text-sm text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                    >
                        <ArrowLeft className="size-4" />
                        {board.party_id ? tr('До паті') : tr('Назад')}
                    </Link>
                    <h1 className="font-display text-lg font-semibold text-[var(--gc-text)]">
                        {board.title}{' '}
                        <span className="text-[var(--gc-text-2)]">
                            {!board.room && `· ${board.map_label}`}
                        </span>
                    </h1>
                </div>
                {board.can_edit && (
                    <div className="gc-solid flex flex-wrap items-center gap-2 rounded-2xl p-2.5">
                        {tools.map((t) => (
                            <button
                                key={t}
                                type="button"
                                aria-pressed={tool === t}
                                onClick={() => setTool(t)}
                                className={cn(
                                    'h-9 rounded-full bg-[var(--gc-l2)] px-3 text-sm text-[var(--gc-text)]',
                                    tool === t && 'gc-on',
                                )}
                            >
                                {tr(TOOL_LABELS[t] ?? t)}
                            </button>
                        ))}
                        <span className="mx-1 h-6 w-px bg-white/10" />
                        {COLORS.map((c) => (
                            <button
                                key={c}
                                type="button"
                                aria-label={c}
                                aria-pressed={color === c}
                                onClick={() => setColor(c)}
                                className={`size-7 rounded-full ring-2 ${color === c ? 'ring-[var(--gc-text)]' : 'ring-[var(--gc-l3)]'}`}
                                style={{ background: c }}
                            />
                        ))}
                        <span className="ml-auto flex gap-1">
                            <button
                                type="button"
                                aria-label={tr('Скасувати свій штрих')}
                                onClick={() => action('undo')}
                                className="grid size-9 place-items-center rounded-full bg-[var(--gc-l2)] text-[var(--gc-text)] hover:bg-[var(--gc-l3)]"
                            >
                                <Undo2 className="size-4" />
                            </button>
                            {board.can_clear && (
                                <button
                                    type="button"
                                    aria-label={tr('Очистити дошку')}
                                    onClick={() => action('strokes', 'DELETE')}
                                    className="grid size-9 place-items-center rounded-full bg-[var(--gc-l2)] text-[var(--gc-text)] hover:bg-[var(--gc-l3)]"
                                >
                                    <Eraser className="size-4" />
                                </button>
                            )}
                            {!board.saved && (
                                <button
                                    type="button"
                                    aria-label={tr('Зберегти розстановку')}
                                    onClick={save}
                                    className="grid size-9 place-items-center rounded-full bg-[var(--gc-l2)] text-[var(--gc-text)] hover:bg-[var(--gc-l3)]"
                                >
                                    <Save className="size-4" />
                                </button>
                            )}
                        </span>
                    </div>
                )}
                <canvas
                    ref={canvas}
                    width={1200}
                    height={1200}
                    onPointerDown={down}
                    onPointerMove={move}
                    onPointerUp={up}
                    onPointerCancel={up}
                    className="mx-auto aspect-square w-full max-w-[max(20rem,calc(100dvh-17rem))] touch-none rounded-2xl"
                />
                <div className="flex flex-wrap justify-center gap-2">
                    {board.can_image && (
                        <label className={cn(btnGhost, 'cursor-pointer')}>
                            <ImagePlus className="size-4" />
                            {board.image
                                ? tr('Інший скриншот')
                                : tr('Скриншот на тло')}
                            <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="sr-only"
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (file) background(file);
                                }}
                            />
                        </label>
                    )}
                    {board.can_image && board.image && (
                        <button
                            type="button"
                            onClick={() => background(null)}
                            className={btnGhost}
                        >
                            <ImageOff className="size-4" />
                            {tr('Прибрати тло')}
                        </button>
                    )}
                    {board.chat_id && (
                        <button
                            type="button"
                            disabled={sending}
                            onClick={send}
                            className={btnGhost}
                        >
                            <Send className="size-4" />
                            {tr('Надіслати в чат')}
                        </button>
                    )}
                    {!board.mine && (
                        <button
                            type="button"
                            onClick={() => setReporting(true)}
                            className={btnGhost}
                        >
                            <Flag className="size-4" />
                            {tr('Поскаржитися')}
                        </button>
                    )}
                </div>
                <ReportDialog
                    target={{ type: 'tactic_board', id: board.id }}
                    open={reporting}
                    onOpenChange={setReporting}
                />
                <p className="text-center text-xs text-[var(--gc-text-2)]">
                    {board.room && !board.saved
                        ? tr(
                              'Бачать і малюють лише ті, хто зараз у розмові. За добу після неї дошка зникне — збережіть собі, якщо потрібна.',
                          )
                        : board.party_id
                          ? tr(
                                'Малюють усі учасники паті — зміни видно за секунду.',
                            )
                          : tr('Збережена розстановка.')}
                </p>
            </div>
        </>
    );
}
