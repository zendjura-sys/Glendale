import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ModuleIcon } from '@/components/gc/module-icon';
import { CATEGORY_ICON, lineOf } from '@/lib/lines';
import type { PostItem } from '@/types';
import { cn } from '@/lib/utils';
import { tr } from '@/lib/i18n';
import { MediaCarouselContext } from '@/components/gc/media-grid';

/**
 * Форма клітинки бенто за вмістом запису: горизонтальне фото чи мозаїка — широка (2 колонки),
 * вертикальне фото, опитування, короткий текст — звичайна. Висоту дає сам вміст (без розтягування).
 */
function bentoShape(post: PostItem): 'wide' | 'normal' {
    const media = post.attachments ?? [];
    const first = media[0];
    if (first?.width && first.height) {
        return first.width / first.height >= 1.2 ? 'wide' : 'normal';
    }
    if (!media.length && !post.poll && (post.body?.length ?? 0) > 420) {
        return 'wide';
    }
    return 'normal';
}

/**
 * Клітинка бенто: рядки сітки по 1px, тож клітинка займає рівно стільки рядків, скільки
 * пікселів у її вмісті (+ проміжок). Так картки різної висоти щільно складаються без дір.
 */
/** Висота вмісту → кількість рядків сітки по 1px (+ проміжок): щільне бенто без дір. */
export function useRowSpan(enabled = true) {
    const ref = useRef<HTMLDivElement>(null);
    const [rows, setRows] = useState<number | null>(null);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el || !enabled) {
            setRows(null);
            return;
        }
        const measure = () => {
            // Порожній блок: крім бірки у вирізі всередині нічого не намальовано.
            const content = Array.from(el.children).filter(
                (c) => !c.classList.contains('gc-live-badge'),
            );
            const filled = content.some(
                (c) => c.getBoundingClientRect().height > 8,
            );
            setRows(filled ? Math.ceil(el.getBoundingClientRect().height) : 0);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        const mutations = new MutationObserver(measure);
        mutations.observe(el, { childList: true, subtree: true });
        return () => {
            observer.disconnect();
            mutations.disconnect();
        };
    }, [enabled]);

    const style =
        rows === null || !enabled
            ? undefined
            : { gridRowEnd: `span ${rows + BENTO_GAP}` };

    return { ref, style, rows };
}

/** Клітинка бенто стрічки «Для вас». */
export function BentoCell({
    post,
    badge,
    feed = false,
    children,
}: {
    post: PostItem;
    /** Стрічка лобі: на ПК дописи стоять своєю колонкою ліворуч. */
    feed?: boolean;
    /** Мітка в куті (що це): «Допис». */
    badge?: string;
    children: ReactNode;
}) {
    const { ref, style } = useRowSpan();

    return (
        <div
            className={cn(
                'gc-bento-cell',
                bentoShape(post) === 'wide' && 'is-wide',
                feed && 'is-feed',
            )}
            style={style}
        >
            <div ref={ref} className="gc-live-block">
                {badge && (
                    <span className="gc-live-badge">
                        <span className="gc-live-badge__pill">{badge}</span>
                    </span>
                )}
                <MediaCarouselContext.Provider value>
                    {children}
                </MediaCarouselContext.Provider>
            </div>
        </div>
    );
}

/** Проміжок між картками бенто, px (DESIGN.md, «Лобі»). */
const BENTO_GAP = 16;

/**
 * Живий блок лобі: клітинка бенто з міткою в куті — що відбувається зараз
 * (LIVE, GameCast, «Виконується зміна»…). Висота — за вмістом, ширина — 1 або 2 колонки.
 */
export function LiveBlock({
    badge,
    tone,
    wide = false,
    full = false,
    phoneOnly = false,
    category,
    isNew = false,
    onOpen,
    onSeen,
    children,
}: {
    badge?: string;
    /** Людина натиснула щось у блоці. */
    onOpen?: () => void;
    /** Блок справді з’явився на екрані. */
    onSeen?: () => void;
    /** Додано за останні 7 днів — червона бірка «New!». */
    isNew?: boolean;
    tone?: 'live' | 'alert' | 'accent';
    wide?: boolean;
    /** Смуга на всю ширину сітки (привітання). */
    full?: boolean;
    /** На ПК і планшеті це вже показує смуга «Свої поруч». */
    phoneOnly?: boolean;
    /** Категорія лобі: дає колір лінії й піктограму знака. */
    category?: string;
    children: ReactNode;
}) {
    const { ref, style, rows } = useRowSpan();
    const filled = rows !== null && rows > 40;
    const seen = useRef(onSeen);
    useEffect(() => {
        const el = ref.current;
        if (!el || !filled || !seen.current) return;
        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries.some((e) => e.isIntersecting)) return;
                seen.current?.();
                observer.disconnect();
            },
            { threshold: 0.5 },
        );
        observer.observe(el);

        return () => observer.disconnect();
    }, [ref, filled]);

    return (
        <div
            onClickCapture={onOpen}
            data-line={category && lineOf(category)}
            className={cn(
                'gc-bento-cell',
                wide && 'is-wide',
                full && 'is-full',
                phoneOnly && 'md:hidden',
            )}
            // Порожній блок (у категорії зараз нічого не відбувається) не займає місця.
            // Лишається в розмітці поза потоком, щоб помітити, коли вміст з'явиться.
            style={
                rows !== null && rows <= 40
                    ? {
                          position: 'absolute',
                          visibility: 'hidden',
                          pointerEvents: 'none',
                          width: 340,
                      }
                    : style
            }
        >
            <div ref={ref} className="gc-live-block">
                {(badge || isNew) && (
                    <span className="gc-live-badge">
                        {category && CATEGORY_ICON[category] && (
                            <span className="gc-bullet" aria-hidden>
                                <ModuleIcon
                                    name={CATEGORY_ICON[category]}
                                    size={13}
                                    strokeWidth={2.5}
                                />
                            </span>
                        )}
                        {/* «New!» на широких блоках; на вузьких — компактна червона крапка в мітці. */}
                        {isNew && (wide || !badge) && (
                            <span className="gc-new-tag">New!</span>
                        )}
                        {badge && (
                            <span
                                className={cn(
                                    'gc-live-badge__pill',
                                    tone && `gc-live-badge--${tone}`,
                                )}
                            >
                                {isNew && !wide && (
                                    <span
                                        className="gc-new-dot"
                                        role="img"
                                        aria-label={tr('Нове')}
                                    />
                                )}
                                {(tone === 'live' || tone === 'alert') &&
                                !(isNew && !wide) ? (
                                    <span
                                        className="gc-live-badge__dot"
                                        aria-hidden
                                    />
                                ) : null}
                                {badge}
                            </span>
                        )}
                    </span>
                )}
                {children}
            </div>
        </div>
    );
}

type Hole = { col: number; rows: number };

/**
 * Заповнювач бенто: міряє, де під колонками лишилось порожнє місце, і ставить туди випадкові
 * корисні блоки з пулу (кожен рівно на висоту дірки). Свої блоки не рахує — без циклів.
 * Ставиться останнім дочірнім елементом `.gc-bento`.
 */
export function BentoFill({
    pool,
    min = 90,
}: {
    pool: { key: string; badge: string; node: ReactNode }[];
    /** Дірки нижчі за це (px) не заповнюємо. */
    min?: number;
}) {
    const sentinel = useRef<HTMLSpanElement>(null);
    const [holes, setHoles] = useState<Hole[]>([]);
    // Випадковий порядок — раз на відкриття сторінки, щоб блоки не «стрибали» під час роботи.
    const [order] = useState(() =>
        pool
            .map((item) => ({ item, r: Math.random() }))
            .sort((a, b) => a.r - b.r)
            .map((x) => x.item),
    );

    useEffect(() => {
        const grid = sentinel.current?.parentElement;
        if (!grid) return;
        const measure = () => {
            const cs = getComputedStyle(grid);
            const tracks = cs.gridTemplateColumns.split(' ').filter(Boolean);
            const cols = tracks.length;
            const colW = parseFloat(tracks[0] ?? '0');
            const gap = parseFloat(cs.columnGap) || 0;
            if (!cols || !colW) return;
            const box = grid.getBoundingClientRect();
            const bottoms = Array.from({ length: cols }, () => 0);
            for (const cell of Array.from(grid.children)) {
                if (
                    !(cell instanceof HTMLElement) ||
                    !cell.classList.contains('gc-bento-cell') ||
                    cell.dataset.filler !== undefined ||
                    cell.offsetParent === null
                ) {
                    continue;
                }
                const r = cell.getBoundingClientRect();
                const start = Math.round((r.left - box.left) / (colW + gap));
                const span = Math.max(
                    1,
                    Math.round((r.width + gap) / (colW + gap)),
                );
                for (let c = start; c < Math.min(cols, start + span); c++) {
                    bottoms[c] = Math.max(
                        bottoms[c],
                        r.bottom - box.top + BENTO_GAP,
                    );
                }
            }
            const top = Math.max(...bottoms);
            const next = bottoms
                .map((b, col) => ({ col, rows: Math.floor(top - b) }))
                .filter((h) => top > 0 && h.rows >= min);
            setHoles((prev) =>
                JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
            );
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(grid);
        for (const cell of Array.from(grid.children)) {
            if (
                cell instanceof HTMLElement &&
                cell.dataset.filler === undefined
            ) {
                observer.observe(cell);
            }
        }
        return () => observer.disconnect();
    }, [min]);

    return (
        <>
            <span ref={sentinel} hidden />
            {holes.slice(0, order.length).map((hole, i) => {
                const item = order[i];
                return (
                    <div
                        key={item.key}
                        data-filler
                        className="gc-bento-cell"
                        style={{
                            gridColumn: `${hole.col + 1} / span 1`,
                            gridRowEnd: `span ${hole.rows}`,
                        }}
                    >
                        <div
                            className="gc-live-block gc-bento-filler"
                            style={{ height: hole.rows - BENTO_GAP }}
                        >
                            <span className="gc-live-badge">
                                <span className="gc-live-badge__pill">
                                    {item.badge}
                                </span>
                            </span>
                            {item.node}
                        </div>
                    </div>
                );
            })}
        </>
    );
}
