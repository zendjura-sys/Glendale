import {
    ArrowUpRight,
    Check,
    Crop,
    Droplets,
    PaintBucket,
    Signature,
    Type,
    Undo2,
} from 'lucide-react';
import { usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    type Mark,
    type Rect,
    normalizeRect,
    renderMarks,
} from '@/lib/screenshot-marks';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Tool = 'crop' | 'arrow' | 'text' | 'blur' | 'fill';

const COLORS = [
    '#ff4d4f',
    '#ffd84d',
    '#4dff88',
    '#6b8afd',
    '#ffffff',
    '#111111',
];

/**
 * Редактор скріншота перед чатом чи дописом: обрізка рамкою, текст, стрілки й розмиття
 * (ніки, чат гри, особисте). Усе в браузері — далі йде готовий PNG/JPEG.
 */
export function ScreenshotEditor({
    file,
    onDone,
    onClose,
}: {
    file: File;
    onDone: (edited: File) => void;
    onClose: () => void;
}) {
    const [src] = useState(() => URL.createObjectURL(file));
    const [image, setImage] = useState<HTMLImageElement | null>(null);
    const [tool, setTool] = useState<Tool>('blur');
    const [color, setColor] = useState(COLORS[0]);
    const [marks, setMarks] = useState<Mark[]>([]);
    const [crop, setCrop] = useState<Rect | null>(null);
    const [draft, setDraft] = useState<Mark | Rect | null>(null);
    const [text, setText] = useState<{
        x: number;
        y: number;
        value: string;
    } | null>(null);
    const me = usePage().props.auth?.user?.username;
    const canvas = useRef<HTMLCanvasElement>(null);
    const start = useRef<{ x: number; y: number } | null>(null);

    useEffect(() => {
        const img = new Image();
        img.onload = () => setImage(img);
        img.src = src;
        return () => URL.revokeObjectURL(src);
    }, [src]);

    // Перемальовуємо: картинка, позначки, чернетка й рамка обрізки.
    useEffect(() => {
        const c = canvas.current;
        if (!c || !image) return;
        c.width = image.naturalWidth;
        c.height = image.naturalHeight;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        const live = draft && 'type' in draft ? [...marks, draft] : marks;
        renderMarks(ctx, image, live);
        const frame = draft && !('type' in draft) ? draft : crop;
        if (frame) {
            const r = normalizeRect(frame);
            ctx.save();
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.beginPath();
            ctx.rect(0, 0, c.width, c.height);
            ctx.rect(r.x, r.y, r.w, r.h);
            ctx.fill('evenodd');
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = Math.max(2, c.width / 600);
            ctx.setLineDash([12, 8]);
            ctx.strokeRect(r.x, r.y, r.w, r.h);
            ctx.restore();
        }
    }, [image, marks, draft, crop]);

    const point = (e: React.PointerEvent) => {
        const c = canvas.current!;
        const box = c.getBoundingClientRect();
        return {
            x: ((e.clientX - box.left) / box.width) * c.width,
            y: ((e.clientY - box.top) / box.height) * c.height,
        };
    };
    const size = image
        ? Math.max(image.naturalWidth, image.naturalHeight)
        : 1000;

    const down = (e: React.PointerEvent) => {
        if (!image) return;
        const p = point(e);
        if (tool === 'text') {
            setText({ x: p.x, y: p.y, value: '' });
            return;
        }
        (e.target as Element).setPointerCapture(e.pointerId);
        start.current = p;
    };
    const move = (e: React.PointerEvent) => {
        if (!start.current) return;
        const p = point(e);
        const s = start.current;
        if (tool === 'arrow')
            setDraft({
                type: 'arrow',
                x1: s.x,
                y1: s.y,
                x2: p.x,
                y2: p.y,
                color,
                width: size / 250,
            });
        else if (tool === 'blur')
            setDraft({
                type: 'blur',
                x: s.x,
                y: s.y,
                w: p.x - s.x,
                h: p.y - s.y,
            });
        else if (tool === 'fill')
            setDraft({
                type: 'fill',
                color,
                x: s.x,
                y: s.y,
                w: p.x - s.x,
                h: p.y - s.y,
            });
        else setDraft({ x: s.x, y: s.y, w: p.x - s.x, h: p.y - s.y });
    };
    const up = () => {
        start.current = null;
        if (!draft) return;
        if ('type' in draft) setMarks((m) => [...m, draft]);
        else {
            const r = normalizeRect(draft);
            setCrop(r.w > 20 && r.h > 20 ? r : null);
        }
        setDraft(null);
    };
    const placeText = () => {
        if (text && text.value.trim())
            setMarks((m) => [
                ...m,
                {
                    type: 'text',
                    x: text.x,
                    y: text.y,
                    text: text.value.trim(),
                    color,
                    size: size / 28,
                },
            ]);
        setText(null);
    };

    /** Нік у правому нижньому кутку кадру (з урахуванням обрізки). */
    const sign = () => {
        const ctx = canvas.current?.getContext('2d');
        if (!image || !ctx || !me) return;
        const r = crop
            ? normalizeRect(crop)
            : { x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight };
        const nick = `@${me}`;
        const pad = Math.min(r.w, r.h) * 0.03;
        let px = size / 34;
        ctx.font = `700 ${Math.round(px)}px Onest, system-ui, sans-serif`;
        const wide = ctx.measureText(nick).width;
        px *= Math.min(1, (r.w * 0.6) / wide);
        setMarks((m) => [
            ...m,
            {
                type: 'text',
                x: r.x + r.w - pad - Math.min(wide, r.w * 0.6),
                y: r.y + r.h - pad - px / 2,
                text: nick,
                color: '#ffffff',
                size: px,
            },
        ]);
    };

    const save = () => {
        if (!image) return;
        const full = document.createElement('canvas');
        full.width = image.naturalWidth;
        full.height = image.naturalHeight;
        const ctx = full.getContext('2d');
        if (!ctx) return;
        renderMarks(ctx, image, marks);
        const r = crop
            ? normalizeRect(crop)
            : { x: 0, y: 0, w: full.width, h: full.height };
        const out = document.createElement('canvas');
        out.width = Math.round(r.w);
        out.height = Math.round(r.h);
        out.getContext('2d')?.drawImage(
            full,
            r.x,
            r.y,
            r.w,
            r.h,
            0,
            0,
            r.w,
            r.h,
        );
        const png = file.type === 'image/png';
        out.toBlob(
            (blob) => {
                if (!blob) return;
                const name =
                    file.name.replace(/\.[a-z0-9]+$/i, '') +
                    (png ? '.png' : '.jpg');
                onDone(
                    new File([blob], name, {
                        type: png ? 'image/png' : 'image/jpeg',
                    }),
                );
            },
            png ? 'image/png' : 'image/jpeg',
            0.92,
        );
    };

    const tools: { key: Tool; label: string; icon: typeof Crop }[] = [
        { key: 'blur', label: tr('Розмити'), icon: Droplets },
        { key: 'fill', label: tr('Замалювати'), icon: PaintBucket },
        { key: 'arrow', label: tr('Стрілка'), icon: ArrowUpRight },
        { key: 'text', label: tr('Текст'), icon: Type },
        { key: 'crop', label: tr('Обрізати'), icon: Crop },
    ];

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-4xl gap-3 p-4">
                <DialogTitle>{tr('Редактор скриншота')}</DialogTitle>
                <DialogDescription>
                    {tr(
                        'Розмийте ніки й особисте, додайте стрілки чи підпис, обріжте зайве.',
                    )}
                </DialogDescription>
                <div className="flex flex-wrap items-center gap-1.5">
                    {tools.map((t) => (
                        <button
                            key={t.key}
                            type="button"
                            onClick={() => setTool(t.key)}
                            aria-pressed={tool === t.key}
                            className={cn(
                                'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm transition',
                                tool === t.key
                                    ? 'bg-[var(--gc-accent,#6b8afd)] text-white'
                                    : 'gc-solid-2 text-white/75 hover:bg-white/10',
                            )}
                        >
                            <t.icon className="size-4" />
                            {t.label}
                        </button>
                    ))}
                    <span className="mx-1 h-6 w-px bg-white/10" />
                    {COLORS.map((c) => (
                        <button
                            key={c}
                            type="button"
                            onClick={() => setColor(c)}
                            aria-label={tr('Колір {c}', { c })}
                            className={cn(
                                'size-6 rounded-full ring-2 transition',
                                color === c ? 'ring-white' : 'ring-transparent',
                            )}
                            style={{ background: c }}
                        />
                    ))}
                    <button
                        type="button"
                        onClick={sign}
                        disabled={!image}
                        className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/75 hover:bg-white/10 disabled:opacity-40"
                    >
                        <Signature className="size-4" />
                        {tr('Мій нік')}
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            crop
                                ? setCrop(null)
                                : setMarks((m) => m.slice(0, -1))
                        }
                        disabled={!crop && marks.length === 0}
                        className="gc-solid-2 ml-auto inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-white/75 disabled:opacity-40"
                    >
                        <Undo2 className="size-4" />
                        {tr('Скасувати')}
                    </button>
                </div>
                <div className="relative grid max-h-[62vh] place-items-center overflow-hidden rounded-2xl bg-black/40">
                    <canvas
                        ref={canvas}
                        onPointerDown={down}
                        onPointerMove={move}
                        onPointerUp={up}
                        className={cn(
                            'max-h-[62vh] max-w-full touch-none',
                            tool === 'text'
                                ? 'cursor-text'
                                : 'cursor-crosshair',
                        )}
                    />
                    {text && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                placeText();
                            }}
                            className="absolute inset-x-4 bottom-4 flex gap-2"
                        >
                            <input
                                autoFocus
                                value={text.value}
                                onChange={(e) =>
                                    setText({ ...text, value: e.target.value })
                                }
                                maxLength={80}
                                placeholder={tr('Підпис на скриншоті')}
                                className="h-10 flex-1 rounded-xl bg-black/70 px-3 text-sm text-white ring-1 ring-white/20 outline-none"
                            />
                            <button
                                type="submit"
                                className="h-10 rounded-xl bg-white px-4 text-sm font-medium text-black"
                            >
                                {tr('Додати')}
                            </button>
                        </form>
                    )}
                </div>
                <div className="flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="gc-solid-2 h-10 rounded-xl px-4 text-sm"
                    >
                        {tr('Закрити')}
                    </button>
                    <button
                        type="button"
                        onClick={save}
                        disabled={!image}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--gc-accent,#6b8afd)] px-4 text-sm font-medium text-white"
                    >
                        <Check className="size-4" />
                        {tr('Готово')}
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
