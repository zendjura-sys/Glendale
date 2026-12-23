import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { capture, keyOf, recall, remember, type Shape } from '@/lib/skeleton-memory';

/* Скелетони повторюють будову екрана: спершу запасний вигляд за видом, далі запам'ятовані форми справжнього. */

/** Рядок тексту, кнопка чи картинка. Заливка суцільна, рух (лише прозорість) задає обгортка. */
const Bit = ({ className }: { className: string }) => <span className={`block shrink-0 rounded-md bg-white/[0.09] ${className}`} />;
const times = (n: number, render: (i: number) => ReactNode): ReactNode[] => Array.from({ length: n }, (_, i) => render(i));
const WIDTHS = ['w-3/5', 'w-2/5', 'w-1/2', 'w-1/3'];

const Panel = ({ children, title = true, className = '' }: { children: ReactNode; title?: boolean; className?: string }) => (
    <div className={`break-inside-avoid rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/[0.07] ${className}`}>
        {title && <Bit className="mb-4 h-3.5 w-36" />}
        {children}
    </div>
);
const Row = ({ i = 0, size = 'size-9', round = true, action = false }: { i?: number; size?: string; round?: boolean; action?: boolean }) => (
    <div className="flex items-center gap-3 py-1.5">
        <Bit className={`${size} ${round ? 'rounded-full!' : 'rounded-lg!'}`} />
        <div className="min-w-0 flex-1 space-y-2">
            <Bit className={`h-3 ${WIDTHS[i % 4]}`} />
            <Bit className={`h-2.5 ${WIDTHS[(i + 1) % 4]}`} />
        </div>
        {action && <Bit className="h-8 w-20 rounded-lg!" />}
    </div>
);
const Rows = ({ n = 6, ...row }: { n?: number; size?: string; round?: boolean; action?: boolean }) => <>{times(n, (i) => <Row key={i} i={i} {...row} />)}</>;
const Lines = ({ n = 3 }: { n?: number }) => <div className="space-y-2.5">{times(n, (i) => <Bit key={i} className={`h-3 ${i === n - 1 ? 'w-2/5' : 'w-11/12'}`} />)}</div>;
const Stat = () => (
    <div className="rounded-xl bg-white/[0.04] px-3.5 py-3 ring-1 ring-white/[0.06]">
        <Bit className="h-4 w-16" />
        <Bit className="mt-2.5 h-2.5 w-24 max-w-full" />
    </div>
);
const Stats = ({ n = 5, min = 150 }: { n?: number; min?: number }) => (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fit,minmax(${min}px,1fr))` }}>
        {times(n, (i) => (
            <Stat key={i} />
        ))}
    </div>
);
const Grid = ({ min, n = 8, gap = 'gap-4', children }: { min: number; n?: number; gap?: string; children: (i: number) => ReactNode }) => (
    <div className={`grid ${gap}`} style={{ gridTemplateColumns: `repeat(auto-fill,minmax(${min}px,1fr))` }}>
        {times(n, children)}
    </div>
);
const Columns = ({ n = 4 }: { n?: number }) => (
    <div className="[&>*]:mb-4" style={{ columnWidth: 320, columnGap: 16 }}>
        {times(n, (i) => (
            <Panel key={i}>{i % 2 ? <Lines n={4} /> : <Rows n={3} />}</Panel>
        ))}
    </div>
);
/** Картка каталогу: обкладинка, назва, підпис. */
const Tile = ({ ratio, i, avatar = false }: { ratio: string; i: number; avatar?: boolean }) => (
    <div className="overflow-hidden rounded-2xl bg-white/[0.035] ring-1 ring-white/[0.07]">
        <Bit className={`w-full rounded-none! ${ratio}`} />
        <div className="p-3">{avatar ? <Row i={i} size="size-8" /> : <Lines n={2} />}</div>
    </div>
);
const Post = () => (
    <Panel title={false}>
        <Row />
        <div className="my-3">
            <Lines n={3} />
        </div>
        <div className="flex gap-2">
            {times(3, (i) => (
                <Bit key={i} className="h-8 w-16 rounded-lg!" />
            ))}
        </div>
    </Panel>
);
const Field = ({ h = 'h-10' }: { h?: string }) => (
    <div>
        <Bit className="mb-2 h-2.5 w-24" />
        <Bit className={`${h} w-full rounded-xl!`} />
    </div>
);
const Tracks = ({ n = 7 }: { n?: number }) => <Rows n={n} size="size-10" round={false} />;
const Header = ({ image = false }: { image?: boolean }) => (
    <div className="flex items-center gap-3 px-5 pt-4 pb-3">
        <Bit className="size-11 rounded-xl!" />
        {image && <Bit className="size-10 rounded-full!" />}
        <div className="flex-1 space-y-2">
            <Bit className="h-4 w-52 max-w-full" />
            <Bit className="h-2.5 w-36 max-w-full" />
        </div>
        <Bit className="size-11 rounded-xl!" />
    </div>
);
const TabRow = () => (
    <div className="flex gap-1.5 overflow-hidden border-b border-white/5 px-5 pb-3">
        {times(5, (i) => (
            <Bit key={i} className="h-10 w-24 rounded-xl!" />
        ))}
    </div>
);
const Side = ({ side = 340, children, aside }: { side?: number; children: ReactNode; aside: ReactNode }) => (
    <div className="grid gap-5" style={{ gridTemplateColumns: `minmax(0,1fr) ${side}px` }}>
        <div className="min-w-0 space-y-4">{children}</div>
        <div className="space-y-4">{aside}</div>
    </div>
);
const Cover = ({ avatar }: { avatar: string }) => (
    <>
        <Bit className="h-52 w-full rounded-none!" />
        <div className="mx-auto -mt-16 max-w-[1180px] px-5">
            <div className="flex items-end gap-5">
                <Bit className={avatar} />
                <div className="flex-1 space-y-2.5 pb-3">
                    <Bit className="h-5 w-56 max-w-full" />
                    <Bit className="h-3 w-40 max-w-full" />
                </div>
                <Bit className="mb-2 h-10 w-32 rounded-lg!" />
            </div>
        </div>
    </>
);

const LOOKS = {
    rows: () => <Rows />,
    actions: () => <Rows action />,
    chats: () => (
        <div className="space-y-2 px-2.5 py-1">
            <Rows n={9} size="size-[42px]" />
        </div>
    ),
    tracks: () => <Tracks />,
    panel: () => (
        <Panel>
            <Rows action />
        </Panel>
    ),
    panels: () => <Columns />,
    posts: () => (
        <div className="space-y-4">
            <Post />
            <Post />
            <Post />
        </div>
    ),
    /** Записи віджета: маленькі картки з автором. */
    notes: () => (
        <div className="space-y-2">
            {times(4, (i) => (
                <div key={i} className="rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/5">
                    <Row i={i} size="size-8" />
                    <div className="mt-2">
                        <Lines n={2} />
                    </div>
                </div>
            ))}
        </div>
    ),
    quests: () => <>{times(5, (i) => <div key={i} className="space-y-2.5 px-2 py-2.5"><div className="flex justify-between"><Bit className={`h-3 ${WIDTHS[i % 4]}`} /><Bit className="h-3 w-8" /></div><Bit className="h-1 w-full rounded-full!" /></div>)}</>,
    familyWidget: () => (
        <div className="space-y-3">
            <Row size="size-10" />
            <div className="grid grid-cols-3 gap-2">
                {times(6, (i) => (
                    <Stat key={i} />
                ))}
            </div>
        </div>
    ),
    rooms: () => <>{times(3, (i) => <div key={i} className="mb-3 space-y-1.5"><Bit className="mb-2 h-2.5 w-28" />{times(2, (k) => <Bit key={k} className="h-10 w-full rounded-xl!" />)}</div>)}</>,
    people: () => (
        <Grid min={260} n={12} gap="gap-3">
            {(i) => (
                <Panel key={i} title={false}>
                    <Row i={i} size="size-11" />
                </Panel>
            )}
        </Grid>
    ),
    groups: () => (
        <Grid min={320} gap="gap-3">
            {(i) => (
                <Panel key={i} title={false}>
                    <Row i={i} size="size-12" />
                    <div className="mt-3">
                        <Lines n={2} />
                    </div>
                </Panel>
            )}
        </Grid>
    ),
    covers: () => <Grid min={280}>{(i) => <Tile key={i} i={i} ratio="aspect-video" avatar />}</Grid>,
    games: () => <Grid min={220}>{(i) => <Tile key={i} i={i} ratio="aspect-[16/9]" />}</Grid>,
    posters: () => (
        <>
            <Bit className="mb-4 h-4 w-28" />
            <Grid min={140} n={14}>
                {(i) => (
                    <div key={i}>
                        <Bit className="aspect-[2/3] w-full rounded-2xl!" />
                        <div className="mt-2.5">
                            <Lines n={2} />
                        </div>
                    </div>
                )}
            </Grid>
        </>
    ),
    shelves: () => (
        <div className="space-y-6">
            {times(2, (k) => (
                <div key={k}>
                    <Bit className="mb-3 h-4 w-44" />
                    <Grid min={160} n={6}>
                        {(i) => (
                            <div key={i}>
                                <Bit className="aspect-square w-full rounded-2xl!" />
                                <div className="mt-2.5">
                                    <Lines n={2} />
                                </div>
                            </div>
                        )}
                    </Grid>
                </div>
            ))}
        </div>
    ),
    trackPanels: () => (
        <div className="grid grid-cols-2 gap-5">
            <Panel>
                <Tracks />
            </Panel>
            <Panel>
                <Tracks />
            </Panel>
        </div>
    ),
    servers: () => (
        <div className="space-y-2">
            {times(8, (i) => (
                <Panel key={i} title={false} className="py-2!">
                    <Row i={i} size="size-[52px]" round={false} action />
                </Panel>
            ))}
        </div>
    ),
    listPanels: () => (
        <div className="space-y-4">
            {times(3, (i) => (
                <Panel key={i}>
                    <Rows n={3} action />
                </Panel>
            ))}
        </div>
    ),
    overview: () => (
        <div className="space-y-4">
            <Stats />
            <Columns n={6} />
        </div>
    ),
    /** Список сторінок ліворуч, текст праворуч. */
    wiki: () => (
        <div className="grid grid-cols-[240px_1fr] gap-4">
            <Panel>
                <Lines n={6} />
            </Panel>
            <Panel>
                <Lines n={9} />
            </Panel>
        </div>
    ),
    withSide: () => (
        <Side
            aside={
                <Panel>
                    <div className="grid grid-cols-2 gap-2">
                        <Stat />
                        <Stat />
                    </div>
                    <div className="mt-4">
                        <Lines />
                    </div>
                </Panel>
            }
        >
            {times(4, (i) => (
                <Panel key={i} title={false}>
                    <Row i={i} />
                    <div className="mt-3">
                        <Lines n={2} />
                    </div>
                </Panel>
            ))}
        </Side>
    ),
    form: () => (
        <div className="space-y-4">
            <Panel>
                <div className="grid grid-cols-2 gap-3">
                    <Field />
                    <Field />
                </div>
                <div className="mt-3">
                    <Field h="h-24" />
                </div>
            </Panel>
            <Columns n={2} />
        </div>
    ),
    bubbles: () => (
        <div className="space-y-3 p-4">
            {['w-1/2', 'w-2/5', 'w-3/5', 'w-1/3', 'w-1/2', 'w-2/5'].map((w, i) => (
                <div key={i} className={`flex items-end gap-2 ${i % 3 === 1 ? 'justify-end' : ''}`}>
                    {i % 3 !== 1 && <Bit className="size-8 rounded-full!" />}
                    <Bit className={`h-11 ${w} rounded-2xl!`} />
                </div>
            ))}
        </div>
    ),
    thread: () => (
        <div className="space-y-4">
            <Panel>
                <Row />
                <Lines n={4} />
            </Panel>
            <Rows n={4} />
        </div>
    ),
    headerForm: () => (
        <>
            <Header />
            <div className="p-5">{LOOKS.form()}</div>
        </>
    ),
    headerPanels: () => (
        <>
            <Header image />
            <TabRow />
            <div className="p-5">
                <Columns n={6} />
            </div>
        </>
    ),
    headerStats: () => (
        <>
            <Header image />
            <TabRow />
            <div className="p-5">{LOOKS.overview()}</div>
        </>
    ),
    headerSide: () => (
        <>
            <Header image />
            <div className="p-5">{LOOKS.withSide()}</div>
        </>
    ),
    headerCovers: () => (
        <>
            <Header />
            <div className="p-5">{LOOKS.covers()}</div>
        </>
    ),
    events: () => (
        <>
            <Header />
            <TabRow />
            <div className="p-5">
                <Side side={330} aside={<Panel><div className="grid grid-cols-7 gap-1.5">{times(35, (i) => <Bit key={i} className="aspect-square w-full" />)}</div></Panel>}>
                    <Columns />
                </Side>
            </div>
        </>
    ),
    video: () => (
        <>
            <Header image />
            <div className="p-5">
                <Side aside={<Panel><Rows /></Panel>}>
                    <Bit className="aspect-video w-full rounded-2xl!" />
                    <Lines n={2} />
                </Side>
            </div>
        </>
    ),
    article: () => (
        <>
            <Bit className="h-72 w-full rounded-none!" />
            <Header />
            <div className="mx-auto max-w-[1180px] px-5">
                <Side side={280} aside={<><Panel><Lines n={5} /></Panel><Panel><Rows n={3} round={false} /></Panel></>}>
                    <Bit className="h-7 w-3/5" />
                    <Row />
                    <Lines n={6} />
                    <Lines n={5} />
                </Side>
            </div>
        </>
    ),
    movie: () => (
        <>
            <Header />
            <div className="flex gap-6 p-5">
                <div className="w-60 shrink-0 space-y-3">
                    <Bit className="aspect-[2/3] w-full rounded-2xl!" />
                    <div className="grid grid-cols-2 gap-2">
                        {times(4, (i) => (
                            <Stat key={i} />
                        ))}
                    </div>
                </div>
                <div className="min-w-0 flex-1 space-y-4">
                    <Bit className="aspect-video w-full rounded-2xl!" />
                    <Panel>
                        <Lines n={4} />
                    </Panel>
                </div>
            </div>
        </>
    ),
    album: () => (
        <>
            <Header />
            <div className="flex items-end gap-5 px-5 py-4">
                <Bit className="size-44 rounded-2xl!" />
                <div className="flex-1 space-y-3 pb-2">
                    <Bit className="h-6 w-1/3" />
                    <Bit className="h-3 w-1/4" />
                    <Bit className="h-10 w-32 rounded-lg!" />
                </div>
            </div>
            <div className="px-5">
                <Panel title={false}>
                    <Tracks n={8} />
                </Panel>
            </div>
        </>
    ),
    profile: () => (
        <>
            <Cover avatar="size-[120px] rounded-full!" />
            <div className="mx-auto max-w-[1180px] space-y-5 p-5">
                <Stats min={140} n={6} />
                {LOOKS.withSide()}
            </div>
        </>
    ),
    game: () => (
        <>
            <Cover avatar="h-28 w-60 rounded-2xl!" />
            <div className="mt-5">
                <TabRow />
            </div>
            <div className="p-5">{LOOKS.overview()}</div>
        </>
    ),
    hub: () => (
        <>
            <Header />
            <div className="flex gap-4 px-5">
                <div className="space-y-3">
                    {times(7, (i) => (
                        <Bit key={i} className="size-12 rounded-2xl!" />
                    ))}
                </div>
                <Panel className="w-80">
                    <Rows n={8} />
                </Panel>
            </div>
        </>
    ),
    phone: () => (
        <>
            <Header />
            <div className="grid grid-cols-[340px_minmax(0,1fr)_320px] gap-5 p-5">
                <Panel title={false}>
                    <Bit className="mb-4 h-12 w-full rounded-xl!" />
                    <div className="grid grid-cols-3 gap-2">
                        {times(12, (i) => (
                            <Bit key={i} className="h-12 w-full rounded-xl!" />
                        ))}
                    </div>
                </Panel>
                <Panel>
                    <Rows n={8} action />
                </Panel>
                <Panel>
                    <Rows n={5} />
                </Panel>
            </div>
        </>
    ),
} satisfies Record<string, () => ReactNode>;

export type SkeletonLike = keyof typeof LOOKS;
export const SKELETON_LIKES = Object.keys(LOOKS) as SkeletonLike[];

const KIND = ['bg-white/[0.035] ring-1 ring-white/[0.07] ring-inset', 'bg-white/[0.04]', 'bg-white/[0.09] motion-safe:animate-pulse'];

/** Після показу вмісту дочекатися картинок і появи, щоб не зняти проміжний стан. */
const SETTLE = 900;

/**
 * id — назва екрана (під нею запам'ятовується будова), like — запасний вигляд для першого відкриття.
 */
export function Skeleton({ id, like }: { id: string; like: SkeletonLike }) {
    const ref = useRef<HTMLDivElement>(null);
    const [shapes, setShapes] = useState<Shape[] | null>(null);
    useLayoutEffect(() => {
        const own = ref.current;
        const parent = own?.parentElement;
        if (!own || !parent) return;
        const place = own.getBoundingClientRect();
        const base = parent.getBoundingClientRect();
        const left = place.left - base.left;
        const width = place.width;
        const key = keyOf(id, width);
        setShapes(recall(key));
        return () => {
            // Сусіди скелетона (шапка, вкладки) до зліпка не входять: беремо лише те, що стало на його місце.
            // Порожній список поруч уже стоїть і ось-ось наповниться, тому його сусідом не вважаємо.
            const before = new Set<Node>(Array.from(parent.childNodes).filter((n) => !(n instanceof HTMLElement && /^(DIV|UL|OL)$/.test(n.tagName) && !n.hasChildNodes())));
            const attempt = (again: boolean): void => {
                if (!parent.isConnected || width < 40 || parent.scrollTop > 0) return;
                const fresh = Array.from(parent.childNodes).filter((n) => n !== own && !before.has(n));
                const elements = fresh.filter((n): n is Element => n instanceof Element);
                if (elements.length === 0 || elements.some((n) => n.matches('[data-no-skeleton]') || n.querySelector('[data-no-skeleton]'))) return;
                if (elements.some((n) => n.matches('[aria-busy="true"]') || n.querySelector('[aria-busy="true"]'))) {
                    if (again) window.setTimeout(() => attempt(false), SETTLE * 2);
                    return;
                }
                const top = Math.min(...elements.map((n) => n.getBoundingClientRect().top));
                remember(key, capture(fresh, parent.getBoundingClientRect().left + left, top, width));
            };
            window.setTimeout(() => attempt(true), SETTLE);
        };
    }, [id]);
    return (
        <div ref={ref} role="status" aria-busy="true" className="w-full min-w-0 overflow-hidden">
            <span className="sr-only">Завантаження</span>
            {shapes ? (
                <div aria-hidden className="relative" style={{ height: Math.max(...shapes.map((s) => s[2] + s[4])) }}>
                    {shapes.map(([kind, x, y, w, h, r], i) => (
                        <span key={i} className={`absolute ${KIND[kind] ?? KIND[2]}`} style={{ left: `${x / 10}%`, top: y, width: `${w / 10}%`, height: h, borderRadius: r }} />
                    ))}
                </div>
            ) : (
                <div aria-hidden className="[&_span]:motion-safe:animate-pulse">
                    {LOOKS[like]()}
                </div>
            )}
        </div>
    );
}
