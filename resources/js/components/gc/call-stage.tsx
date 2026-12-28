import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { MonitorUp, MoveUpRight, Pencil, Video } from 'lucide-react';
import { screenDraw, useVoice } from '@/lib/voice';
import { attachDrawLayer } from '@/lib/screen-draw';
import type { DrawTool } from '@/lib/screen-draw';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Сцена відео: дзвінки й LiveCast (камери / екран) і демонстрація екрана в голосових кімнатах. */
export function CallStage() {
    const voice = useVoice();
    const [picked, setPicked] = useState<DrawTool | null>(null);
    // Дозвіл читаємо саме звідси: виклик isAllowed у розмітці компілятор React запам’ятав би назавжди.
    const allowedOn = useSyncExternalStore(
        screenDraw.subscribe,
        screenDraw.allowedList,
        screenDraw.allowedList,
    );
    if (
        (voice.kind !== 'call' &&
            voice.kind !== 'broadcast' &&
            voice.kind !== 'room') ||
        voice.videos.length === 0
    )
        return null;

    const tiles = [...voice.videos].sort((a, b) => {
        if (a.screen !== b.screen) return a.screen ? -1 : 1;
        if (a.local !== b.local) return a.local ? 1 : -1;

        return a.name.localeCompare(b.name);
    });
    const [primary, ...rest] = tiles;
    const canDraw =
        primary.screen && (voice.kind === 'call' || voice.kind === 'room');
    const allowed = canDraw && allowedOn.includes(primary.identity);
    // Дозвіл забрали — олівець гасне сам.
    const tool = allowed && !primary.local ? picked : null;

    return (
        <div className="pointer-events-none fixed inset-x-3 top-[88px] bottom-24 z-30 sm:inset-x-auto sm:right-4 sm:left-auto sm:w-[min(420px,calc(100vw-2rem))] md:top-[var(--gc-stick)]">
            <div className="glass pointer-events-auto flex h-full max-h-[min(560px,calc(100vh-12rem))] flex-col overflow-hidden rounded-2xl shadow-xl">
                <div className="flex items-center gap-2 px-3 py-2">
                    <Video className="size-4 text-white/70" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                        {voice.roomName}
                    </span>
                    {canDraw && primary.local && (
                        <button
                            type="button"
                            aria-pressed={allowed}
                            onClick={() => screenDraw.allow(!allowed)}
                            className={drawButton(allowed)}
                        >
                            <Pencil className="size-4" />
                            {allowed
                                ? tr('Малюють на екрані')
                                : tr('Дозволити малювати')}
                        </button>
                    )}
                    {allowed &&
                        !primary.local &&
                        (
                            [
                                ['pencil', Pencil, tr('Олівець')],
                                ['arrow', MoveUpRight, tr('Стрілка')],
                            ] as const
                        ).map(([key, Icon, label]) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={tool === key}
                                aria-label={label}
                                title={label}
                                onClick={() =>
                                    setPicked(tool === key ? null : key)
                                }
                                className={drawButton(tool === key)}
                            >
                                <Icon className="size-4" />
                            </button>
                        ))}
                </div>
                <div className="relative min-h-0 flex-1 bg-black/50">
                    <VideoMount
                        tile={primary}
                        tool={tool}
                        drawable={canDraw}
                        className="absolute inset-0"
                    />
                    {rest.length > 0 && (
                        <div className="absolute right-2 bottom-2 flex w-28 flex-col gap-2 sm:w-32">
                            {rest.slice(0, 3).map((tile) => (
                                <VideoMount
                                    key={tile.id}
                                    tile={tile}
                                    className="aspect-video overflow-hidden rounded-xl border border-white/10"
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

const drawButton = (on: boolean) =>
    cn(
        'flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition',
        on
            ? 'bg-primary text-white'
            : 'bg-white/[0.08] text-white hover:bg-white/15',
    );

function VideoMount({
    tile,
    tool = null,
    drawable = false,
    className,
}: {
    tile: {
        id: string;
        identity: string;
        name: string;
        screen: boolean;
        local: boolean;
        el: HTMLVideoElement;
    };
    tool?: DrawTool | null;
    /** Поверх цього відео видно малюнки. */
    drawable?: boolean;
    className?: string;
}) {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const node = host.current;
        if (!node) return;
        node.replaceChildren(tile.el);
        void tile.el.play().catch(() => undefined);

        return () => {
            if (tile.el.parentElement === node) node.removeChild(tile.el);
        };
    }, [tile.el, tile.id]);

    const box = useRef<HTMLDivElement>(null);
    const layer = useRef<ReturnType<typeof attachDrawLayer> | null>(null);
    useEffect(() => {
        if (!drawable || !box.current) return;
        const next = attachDrawLayer(
            box.current,
            screenDraw,
            tile.identity,
            () => [tile.el.videoWidth, tile.el.videoHeight],
        );
        layer.current = next;

        return () => {
            layer.current = null;
            next.destroy();
        };
    }, [drawable, tile.identity, tile.el]);
    useEffect(() => layer.current?.setTool(tool), [tool, drawable, tile.el]);

    return (
        <div ref={box} className={cn('relative bg-[#12141A]', className)}>
            <div
                ref={host}
                className={cn(
                    'absolute inset-0 [&>video]:h-full [&>video]:w-full',
                    // Екран — цілком, з полями: обрізане не видно й на ньому не намалюєш.
                    tile.screen
                        ? '[&>video]:object-contain'
                        : '[&>video]:object-cover',
                )}
            />
            <span className="absolute bottom-2 left-2 max-w-[85%] truncate rounded-lg bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">
                {tile.screen ? (
                    <span className="inline-flex items-center gap-1">
                        <MonitorUp className="size-3" />
                        {tile.name} · {tr('Екран')}
                    </span>
                ) : tile.local ? (
                    tr('Ви')
                ) : (
                    tile.name
                )}
            </span>
        </div>
    );
}
