import { formatText } from '@/components/gc/inline-format';
import { Link } from '@inertiajs/react';
import { m, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { clockTime, dayLabel } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { FamilySection, FamilyShellProps } from '@/types';
import {
    EmbeddedSection,
    isSectionReady,
    usePreloadSection,
} from './section-embed';

/**
 * Картка розділу. Ті самі картки й для клану, гільдії та інших спільнот: свій [section],
 * картинка [art] з public/images/family-sections і готове «що зараз» [info].
 */
export type SectionTab<S extends string = FamilySection> = {
    section: S;
    /** Назва картинки розділу (без -light/.webp), за замовчуванням — [section]. */
    art?: string;
    /** Що зараз у розділі (для не-сімейних розділів). */
    info?: Live;
    /** Широка плитка — розділ, де щодня щось відбувається. */
    wide?: boolean;
    label: string;
    href: string;
    icon: LucideIcon;
    badge?: number;
    /** Готовий вміст картки (чат, голос…) — розкривається одразу, без завантаження сторінки. */
    content?: ReactNode;
};

export type Live = { value: string; note: string; hot?: boolean };

const when = (iso: string) => `${dayLabel(iso)}, ${clockTime(iso)}`;

/** Що зараз у розділі — одне головне число чи подія й коротке пояснення. */
function live(
    tab: SectionTab<string>,
    props?: Pick<FamilyShellProps, 'family' | 'badges' | 'pulse'>,
): Live {
    if (tab.info) return tab.info;
    if (!props) return { value: '—', note: '' };
    const p = props.pulse;
    const b = props.badges;
    const n = (count: number, text: string): Live => ({
        value: String(count),
        note: text,
        hot: count > 0,
    });
    switch (tab.section) {
        case 'chat':
            return { value: '—', note: tr('Розмова всієї сім’ї') };
        case 'voice':
            return { value: '—', note: tr('Голосові кімнати сім’ї') };
        case 'listen':
            return { value: '—', note: tr('Музика разом у кімнаті') };
        case 'overview':
            return { value: tr('Головне'), note: tr('Тиждень, чат, голос') };
        case 'reports':
            return b?.my_pending
                ? n(b.my_pending, tr('моїх звітів на перевірці'))
                : { value: tr('Подати'), note: tr('Звіт за роботу чи внесок') };
        case 'queue':
            return b?.queue
                ? n(b.queue, tr('чекають рішення'))
                : { value: '0', note: tr('Черга порожня') };
        case 'bank':
            return {
                value: uah(props.family.treasury ?? 0),
                note: tr('у скарбниці'),
            };
        case 'warehouse':
            if (b?.alerts) return n(b.alerts, tr('підозрілих рухів за добу'));
            return p?.low_stock
                ? n(p.low_stock, tr('позицій закінчуються'))
                : { value: tr('Норма'), note: tr('Запасів вистачає') };
        case 'assets':
            return p?.assets_mine
                ? { value: String(p.assets_mine), note: tr('видано мені') }
                : { value: '—', note: tr('Авто, будинки, бізнеси') };
        case 'shifts':
            if (p?.shift)
                return { value: when(p.shift.starts_at), note: p.shift.title };
            return p?.swaps
                ? n(p.swaps, tr('шукають заміну'))
                : { value: '—', note: tr('Змін для вас немає') };
        case 'members':
            return b?.applications
                ? n(b.applications, tr('нових заявок'))
                : {
                      value: String(props.family.members_count),
                      note: tr('учасників'),
                  };
        case 'discipline':
            return p?.warns
                ? n(p.warns, tr('діючих покарань у вас'))
                : { value: tr('Чисто'), note: tr('Покарань немає') };
        case 'events':
            return p?.event
                ? { value: when(p.event.starts_at), note: p.event.title }
                : { value: '—', note: tr('Подій не заплановано') };
        case 'rating':
            return { value: tr('Топ'), note: tr('Хто найбільше вклався') };
        case 'charter':
            return p?.charter
                ? { value: String(p.charter), note: tr('редакцій статуту') }
                : { value: '—', note: tr('Статут ще не написано') };
        case 'wiki':
            return { value: String(p?.wiki ?? 0), note: tr('сторінок') };
        case 'polls':
            return p?.polls
                ? n(p.polls, tr('голосувань триває'))
                : { value: '0', note: tr('Відкритих голосувань немає') };
        case 'relations':
            return {
                value: `${p?.alliances ?? 0} / ${p?.wars ?? 0}`,
                note: tr('союзів / воєн'),
            };
        case 'history':
            return { value: tr('Літопис'), note: tr('Важливі моменти сім’ї') };
        case 'audit':
            return { value: tr('Журнал'), note: tr('Усі дії в сім’ї') };
        case 'settings':
            return { value: tr('Доступи'), note: tr('Ранги й розділи') };
        default:
            return { value: '', note: '' };
    }
}

/** Великі плитки — розділи, де щодня щось відбувається. */
const WIDE: string[] = [
    'chat',
    'voice',
    'reports',
    'queue',
    'bank',
    'shifts',
    'events',
];

/** Скільки колонок у сітці плиток (як у CSS): 2 на телефоні, 4 на планшеті, 6 на комп’ютері. */
function useColumns(compact: boolean) {
    const pick = () => {
        if (typeof window === 'undefined') return compact ? 3 : 6;
        const w = window.innerWidth;
        if (compact) return w >= 640 ? 4 : 3;
        return w >= 1024 ? 6 : w >= 640 ? 4 : 3;
    };
    const [cols, setCols] = useState(pick);
    useEffect(() => {
        const onResize = () => setCols(pick());
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    });
    return cols;
}

/** Картинка розділу: темна й світла (CSS показує потрібну). */
function Art({ section }: { section: string }) {
    return (
        <>
            <img
                src={`/images/family-sections/${section}.webp`}
                alt=""
                loading="lazy"
                decoding="async"
                className="gc-family-card__art is-dark"
            />
            <img
                src={`/images/family-sections/${section}-light.webp`}
                alt=""
                loading="lazy"
                decoding="async"
                className="gc-family-card__art is-light"
            />
        </>
    );
}

/**
 * Розділи сім’ї як бенто з живих карток: картка залита картинкою розділу, внизу — назва
 * на розмитті, що плавно переходить у картинку; у куті — що зараз у розділі.
 * Ряди завжди повні: бракує плиток до кінця ряду — найважливіші стають ширшими.
 *
 * З [onToggle] картка розкривається в розділ просто тут, без переходу між сторінками:
 * решта карток стискаються до квадратиків 1:1 (текст, що не влазить, плавно зникає),
 * бенто перетасовується, розкриту картку закриває хрестик у правому куті.
 */
export function SectionTiles<S extends string = FamilySection>({
    tabs,
    active,
    props,
    onNavigate,
    compact = false,
    open = null,
    onToggle,
    openHref,
}: {
    tabs: SectionTab<S>[];
    active: S | null;
    /** Дані сім’ї для «що зараз»; іншим спільнотам — [SectionTab.info]. */
    props?: Pick<FamilyShellProps, 'family' | 'badges' | 'pulse'>;
    onNavigate?: () => void;
    /** Дрібніші плитки. */
    compact?: boolean;
    /** Розкритий розділ. */
    open?: S | null;
    onToggle?: (section: S | null) => void;
    /** Адреса сторінки розділу для розкритої картки (з фільтрами). */
    openHref?: (section: S) => string;
}) {
    const cols = useColumns(compact);
    const reduce = useReducedMotion();
    const opened = open ? tabs.find((t) => t.section === open) : undefined;
    const cards = tabs.map((t) => ({ tab: t, info: live(t, props) }));
    // Ширина плиток: спершу «щоденні» й гарячі, потім добиваємо останній ряд до повного.
    const wide = new Set<S>();
    if (cols > 2) {
        for (const c of cards) {
            if (
                !compact &&
                ((c.tab.wide ?? WIDE.includes(c.tab.section)) || c.info.hot)
            ) {
                wide.add(c.tab.section);
            }
        }
    }
    const units = () => cards.length + wide.size;
    const order = [
        ...cards.filter((c) => c.info.hot),
        ...cards.filter((c) => !c.info.hot),
    ];
    for (const c of order) {
        if (units() % cols === 0) break;
        if (cols > 2 && !wide.has(c.tab.section)) wide.add(c.tab.section);
    }
    while (cols > 2 && units() % cols !== 0 && wide.size > 0) {
        wide.delete([...wide][wide.size - 1]);
    }
    const preload = usePreloadSection();
    const hrefOf = (t: SectionTab<S>) => openHref?.(t.section) ?? t.href;
    // Картка, що зараз довантажується перед розкриттям (на ній — смужка прогресу).
    const [pending, setPending] = useState<S | null>(null);
    const [done, setDone] = useState(false);
    const pendingRef = useRef<S | null>(null);
    const openCard = (t: SectionTab<S>) => {
        if (!onToggle) return;
        const href = hrefOf(t);
        if (t.content || isSectionReady(href)) {
            onToggle(t.section);
            return;
        }
        pendingRef.current = t.section;
        setPending(t.section);
        setDone(false);
        void preload(href)
            .catch(() => undefined)
            .then(() => {
                setDone(true);
                // Смужка добігає до кінця — і картка розкривається вже з даними.
                window.setTimeout(
                    () => {
                        if (pendingRef.current !== t.section) return;
                        pendingRef.current = null;
                        setPending(null);
                        onToggle(t.section);
                    },
                    reduce ? 0 : 160,
                );
            });
    };
    // Поки людина дивиться на огляд — тихо довантажуємо «гарячі» й щоденні розділи.
    useEffect(() => {
        if (!onToggle) return;
        const queue = cards
            .filter(
                (c) =>
                    !c.tab.content &&
                    (c.info.hot ||
                        (c.tab.wide ?? WIDE.includes(c.tab.section))),
            )
            .slice(0, 6)
            .map((c) => hrefOf(c.tab));
        let stop = false;
        const idle = (cb: () => void) =>
            typeof window.requestIdleCallback === 'function'
                ? window.requestIdleCallback(cb, { timeout: 2500 })
                : setTimeout(cb, 1200);
        const next = () => {
            const href = queue.shift();
            if (!href || stop) return;
            void preload(href)
                .catch(() => undefined)
                .then(() => idle(next));
        };
        idle(next);
        return () => {
            stop = true;
        };
        // Раз на відкриття огляду.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const spring = reduce
        ? { duration: 0 }
        : { type: 'spring' as const, bounce: 0.14, duration: 0.5 };

    // Розкрили — показуємо картку від її верху.
    useEffect(() => {
        if (!open) return;
        const el = document.querySelector(`[data-open-section="${open}"]`);
        el?.scrollIntoView({
            behavior: reduce ? 'auto' : 'smooth',
            block: 'start',
        });
    }, [open, reduce]);

    return (
        <div
            className={cn(
                'gc-family-tiles',
                compact && 'is-compact',
                opened && 'is-open',
            )}
            style={{ '--gc-tile-cols': cols } as CSSProperties}
            data-family-tiles
        >
            {cards.map(({ tab: t, info }) => {
                const isOpen = opened?.section === t.section;
                return (
                    <m.div
                        key={t.section}
                        layout
                        transition={spring}
                        className={cn(
                            'gc-family-cell',
                            !opened && wide.has(t.section) && 'is-wide',
                            isOpen && 'is-open',
                        )}
                        data-open-section={isOpen ? t.section : undefined}
                    >
                        {isOpen ? (
                            <section
                                className="gc-family-card gc-family-card--open"
                                aria-label={t.label}
                            >
                                <div className="gc-family-card__banner">
                                    <Art section={t.art ?? t.section} />
                                    <span className="gc-family-card__foot">
                                        <span className="gc-family-card__title">
                                            <t.icon
                                                className="size-5 shrink-0"
                                                aria-hidden
                                            />
                                            <span className="truncate">
                                                {t.label}
                                            </span>
                                        </span>
                                        <span className="gc-family-card__note">
                                            {info.value !== '—' &&
                                                `${info.value} · `}
                                            {formatText(info.note)}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => onToggle?.(null)}
                                        className="gc-family-card__close"
                                        aria-label={tr('Закрити розділ')}
                                    >
                                        <X className="size-5" />
                                    </button>
                                </div>
                                <m.div
                                    className="gc-family-card__body"
                                    initial={reduce ? false : { opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    transition={{ duration: 0.25, delay: 0.15 }}
                                >
                                    {t.content ?? (
                                        <EmbeddedSection href={hrefOf(t)} />
                                    )}
                                </m.div>
                            </section>
                        ) : (
                            <Link
                                href={t.href}
                                onClick={(e) => {
                                    if (onToggle && !e.metaKey && !e.ctrlKey) {
                                        e.preventDefault();
                                        openCard(t);
                                    }
                                    onNavigate?.();
                                }}
                                // Наведення чи дотик — розділ уже вантажиться, поки палець іде вниз.
                                onPointerEnter={() =>
                                    onToggle &&
                                    !t.content &&
                                    void preload(hrefOf(t)).catch(
                                        () => undefined,
                                    )
                                }
                                onPointerDown={() =>
                                    onToggle &&
                                    !t.content &&
                                    void preload(hrefOf(t)).catch(
                                        () => undefined,
                                    )
                                }
                                onFocus={() =>
                                    onToggle &&
                                    !t.content &&
                                    void preload(hrefOf(t)).catch(
                                        () => undefined,
                                    )
                                }
                                aria-busy={pending === t.section || undefined}
                                prefetch={onToggle ? false : ['hover']}
                                aria-current={
                                    active === t.section ? 'page' : undefined
                                }
                                aria-expanded={onToggle ? false : undefined}
                                data-section={t.section}
                                title={opened ? t.label : undefined}
                                className={cn(
                                    'gc-family-card',
                                    info.hot && 'is-hot',
                                    active === t.section && 'is-active',
                                )}
                            >
                                <Art section={t.art ?? t.section} />
                                {pending === t.section && (
                                    <span
                                        className={cn(
                                            'gc-family-card__progress',
                                            done && 'is-done',
                                        )}
                                        role="progressbar"
                                        aria-label={tr('Завантаження розділу')}
                                    />
                                )}
                                {info.value !== '—' && (
                                    <span className="gc-family-card__value">
                                        {info.value}
                                    </span>
                                )}
                                <span className="gc-family-card__foot">
                                    <span className="gc-family-card__title">
                                        <t.icon
                                            className="size-4 shrink-0"
                                            aria-hidden
                                        />
                                        <span className="truncate">
                                            {t.label}
                                        </span>
                                    </span>
                                    <span className="gc-family-card__note">
                                        {formatText(info.note)}
                                    </span>
                                </span>
                            </Link>
                        )}
                    </m.div>
                );
            })}
        </div>
    );
}
