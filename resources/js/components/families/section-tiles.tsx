import { EmbedTitleContext } from '@/components/families/embed-title';
import { formatText } from '@/components/gc/inline-format';
import { Link } from '@inertiajs/react';
import { useReducedMotion } from 'motion/react';
import { LayoutDashboard, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { clockTime, dayLabel, plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { lineOfSection } from '@/lib/lines';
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
 * знак кольору своєї лінії (lib/lines.ts) і готове «що зараз» [info].
 */
export type SectionTab<S extends string = FamilySection> = {
    section: S;
    /** Що зараз у розділі (для не-сімейних розділів). */
    info?: Live;
    /** Група розділу ([SectionTiles.groups]). */
    group?: string;
    /** Щоденний розділ — довантажується заздалегідь, поки людина на огляді. */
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
    const n = (count: number, forms: [string, string, string]): Live => ({
        value: String(count),
        note: plural(count, forms),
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
                ? n(b.my_pending, [
                      'мій звіт на перевірці',
                      'мої звіти на перевірці',
                      'моїх звітів на перевірці',
                  ])
                : { value: tr('Подати'), note: tr('Звіт за роботу чи внесок') };
        case 'queue':
            return b?.queue
                ? n(b.queue, [
                      'чекає рішення',
                      'чекають рішення',
                      'чекають рішення',
                  ])
                : { value: '0', note: tr('Черга порожня') };
        case 'bank':
            return {
                value: uah(props.family.treasury ?? 0),
                note: tr('у скарбниці'),
            };
        case 'warehouse':
            if (b?.alerts)
                return n(b.alerts, [
                    'підозрілий рух за добу',
                    'підозрілі рухи за добу',
                    'підозрілих рухів за добу',
                ]);
            return p?.low_stock
                ? n(p.low_stock, [
                      'позиція закінчується',
                      'позиції закінчуються',
                      'позицій закінчується',
                  ])
                : { value: tr('Норма'), note: tr('Запасів вистачає') };
        case 'assets':
            return p?.assets_mine
                ? { value: String(p.assets_mine), note: tr('видано мені') }
                : { value: '—', note: tr('Авто, будинки, бізнеси') };
        case 'shifts':
            if (p?.shift)
                return { value: when(p.shift.starts_at), note: p.shift.title };
            return p?.swaps
                ? n(p.swaps, [
                      'шукає заміну',
                      'шукають заміну',
                      'шукають заміну',
                  ])
                : { value: '—', note: tr('Змін для вас немає') };
        case 'members':
            return b?.applications
                ? n(b.applications, [
                      'нова заявка',
                      'нові заявки',
                      'нових заявок',
                  ])
                : {
                      value: String(props.family.members_count),
                      note: plural(props.family.members_count, [
                          'учасник',
                          'учасники',
                          'учасників',
                      ]),
                  };
        case 'tasks':
            return p?.tasks
                ? n(p.tasks, ['моя справа', 'мої справи', 'моїх справ'])
                : p?.tasks_free
                  ? {
                        value: String(p.tasks_free),
                        note: plural(p.tasks_free, [
                            'справа чекає охочого',
                            'справи чекають охочого',
                            'справ чекають охочого',
                        ]),
                    }
                  : { value: '0', note: tr('Відкритих справ немає') };
        case 'promotions':
            return p?.promotions
                ? n(p.promotions, [
                      'чекає підвищення',
                      'чекають підвищення',
                      'чекають підвищення',
                  ])
                : { value: '—', note: tr('Умови до наступного рангу') };
        case 'discipline':
            return p?.warns
                ? n(p.warns, [
                      'діюче покарання у вас',
                      'діючі покарання у вас',
                      'діючих покарань у вас',
                  ])
                : { value: tr('Чисто'), note: tr('Покарань немає') };
        case 'events':
            return p?.event
                ? { value: when(p.event.starts_at), note: p.event.title }
                : { value: '—', note: tr('Подій не заплановано') };
        case 'rating':
            return { value: tr('Топ'), note: tr('Хто найбільше вклався') };
        case 'charter':
            return p?.charter
                ? {
                      value: String(p.charter),
                      note: plural(p.charter, [
                          'редакція',
                          'редакції',
                          'редакцій',
                      ]),
                  }
                : { value: '—', note: tr('Статут ще не написано') };
        case 'wiki':
            return p?.wiki
                ? {
                      value: String(p.wiki),
                      note: plural(p.wiki, [
                          'сторінка',
                          'сторінки',
                          'сторінок',
                      ]),
                  }
                : { value: '—', note: tr('Інструкції сім’ї') };
        case 'polls':
            return p?.polls
                ? n(p.polls, [
                      'голосування триває',
                      'голосування тривають',
                      'голосувань триває',
                  ])
                : { value: '0', note: tr('Відкритих голосувань немає') };
        case 'map':
            return p?.map_marks
                ? {
                      value: String(p.map_marks),
                      note: plural(p.map_marks, [
                          'мітка на мапі',
                          'мітки на мапі',
                          'міток на мапі',
                      ]),
                  }
                : { value: '—', note: tr('Збір, майно, небезпека') };
        case 'relations':
            return {
                value: '—',
                note:
                    [
                        p?.alliances &&
                            `${p.alliances} ${plural(p.alliances, ['союз', 'союзи', 'союзів'])}`,
                        p?.wars &&
                            `${p.wars} ${plural(p.wars, ['війна', 'війни', 'воєн'])}`,
                    ]
                        .filter(Boolean)
                        .join(', ') || tr('Ні союзів, ні воєн'),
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

/** Розділи, де щодня щось відбувається: вантажимо заздалегідь. */
const DAILY: string[] = [
    'chat',
    'voice',
    'reports',
    'queue',
    'bank',
    'shifts',
    'events',
];

const isDaily = (t: SectionTab<string>) => t.wide ?? DAILY.includes(t.section);

/** Рядок під назвою: «4 сторінки», «2 650 000 ₴ у скарбниці», «#1 · Сезон 1»; число гарячого розділу — у лічильнику праворуч. */
function describe(info: Live): string {
    const { value, note, hot } = info;
    if (!/\d/.test(value) || value === '0' || (hot && /^\d+$/.test(value)))
        return note;
    if (!note) return value;
    return /^[\d\s.,]+(\s?\S{1,3})?$/.test(value)
        ? `${value} ${note}`
        : `${value} · ${note}`;
}

/** Знак розділу: піктограма на кружечку кольору своєї лінії. */
function Mark({ icon: Icon }: { icon: LucideIcon }) {
    return (
        <span className="gc-hub__mark" aria-hidden>
            <Icon />
        </span>
    );
}

/**
 * Розділи сім’ї, клану, гільдії чи спільноти.
 *
 * Огляд: рядки «знак — назва — що зараз», за групами [groups]; число праворуч — лише там, де щось чекає.
 * З [onToggle] розділ відкривається просто тут: рядки стають меню (на ПК — стовпчик ліворуч,
 * на телефоні й планшеті — стрічка вгорі, назви видно завжди), а поруч — сам розділ. Огляд під ним не повторюється:
 * сторінка ховає його, поки щось відкрито.
 */
export function SectionTiles<S extends string = FamilySection>({
    tabs,
    active,
    props,
    groups,
    onNavigate,
    open = null,
    onToggle,
    openHref,
}: {
    tabs: SectionTab<S>[];
    active: S | null;
    /** Дані сім’ї для «що зараз»; іншим спільнотам — [SectionTab.info]. */
    props?: Pick<FamilyShellProps, 'family' | 'badges' | 'pulse'>;
    /** Групи в порядку показу; без них — один список. */
    groups?: { key: string; label: string }[];
    onNavigate?: () => void;
    /** Розкритий розділ. */
    open?: S | null;
    onToggle?: (section: S | null) => void;
    /** Адреса сторінки розділу для розкритої картки (з фільтрами). */
    openHref?: (section: S) => string;
}) {
    const reduce = useReducedMotion();
    const opened = open ? tabs.find((t) => t.section === open) : undefined;
    const root = useRef<HTMLDivElement>(null);
    const nav = useRef<HTMLDivElement>(null);
    const preload = usePreloadSection();
    const hrefOf = (t: SectionTab<S>) => openHref?.(t.section) ?? t.href;
    // Розділ, що зараз довантажується перед відкриттям (на ньому — смужка прогресу).
    const [pending, setPending] = useState<S | null>(null);
    const pendingRef = useRef<S | null>(null);
    const openCard = (t: SectionTab<S>) => {
        if (!onToggle) return;
        const href = hrefOf(t);
        if (t.content || isSectionReady(href)) {
            pendingRef.current = null;
            setPending(null);
            onToggle(t.section);
            return;
        }
        pendingRef.current = t.section;
        setPending(t.section);
        void preload(href)
            .catch(() => undefined)
            .then(() => {
                if (pendingRef.current !== t.section) return;
                pendingRef.current = null;
                setPending(null);
                onToggle(t.section);
            });
    };
    // Поки людина дивиться на огляд — тихо довантажуємо «гарячі» й щоденні розділи.
    useEffect(() => {
        if (!onToggle) return;
        const queue = tabs
            .filter((t) => !t.content && (live(t, props).hot || isDaily(t)))
            .slice(0, 6)
            .map(hrefOf);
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

    // Відкрили — показуємо розділ від верху, а в стрічці меню — вибраний рядок посередині.
    useEffect(() => {
        if (!open) return;
        const behavior = reduce ? 'auto' : 'smooth';
        root.current?.scrollIntoView({ behavior, block: 'start' });
        const strip = nav.current;
        const item = strip?.querySelector<HTMLElement>('[aria-current]');
        if (strip && item)
            strip.scrollTo({
                left:
                    item.offsetLeft -
                    (strip.clientWidth - item.offsetWidth) / 2,
                behavior,
            });
    }, [open, reduce]);

    const row = (t: SectionTab<S>) => {
        const info = live(t, props);
        const count = info.hot && /^\d+$/.test(info.value) ? info.value : null;
        const current = opened
            ? opened.section === t.section
            : active === t.section;
        const warm = () => {
            if (onToggle && !t.content)
                void preload(hrefOf(t)).catch(() => undefined);
        };
        return (
            <Link
                key={t.section}
                href={t.href}
                onClick={(e) => {
                    if (onToggle && !e.metaKey && !e.ctrlKey) {
                        e.preventDefault();
                        openCard(t);
                    }
                    onNavigate?.();
                }}
                // Наведення чи дотик — розділ уже вантажиться, поки палець іде вниз.
                onPointerEnter={warm}
                onPointerDown={warm}
                onFocus={warm}
                prefetch={onToggle ? false : ['hover']}
                aria-busy={pending === t.section || undefined}
                aria-current={current ? 'page' : undefined}
                data-section={t.section}
                data-line={lineOfSection(t.section)}
                className="gc-hub__row"
            >
                <Mark icon={t.icon} />
                <span className="gc-hub__text">
                    <span className="gc-hub__label">{t.label}</span>
                    {!opened && (
                        <span className="gc-hub__note">
                            {formatText(describe(info))}
                        </span>
                    )}
                </span>
                {count && <span className="gc-hub__count">{count}</span>}
            </Link>
        );
    };

    const sets = groups
        ? groups
              .map((g) => ({
                  ...g,
                  tabs: tabs.filter((t) => t.group === g.key),
              }))
              .filter((g) => g.tabs.length > 0)
        : [{ key: 'all', label: '', tabs }];
    const list = sets.map((g) => (
        <div key={g.key} className="gc-hub__group">
            {g.label && <h2 className="gc-hub__title">{g.label}</h2>}
            <div className="gc-hub__rows">{g.tabs.map(row)}</div>
        </div>
    ));

    if (!opened)
        return (
            <div
                className={cn('gc-hub', groups && 'has-groups')}
                data-family-tiles
            >
                {list}
            </div>
        );

    return (
        <div ref={root} className="gc-hub-open" data-family-tiles>
            <div ref={nav} className="gc-hub-open__nav">
                <button
                    type="button"
                    onClick={() => onToggle?.(null)}
                    className="gc-hub__row"
                    data-line="home"
                >
                    <Mark icon={LayoutDashboard} />
                    <span className="gc-hub__label">{tr('Огляд')}</span>
                </button>
                {list}
            </div>
            <section
                key={opened.section}
                className="gc-hub-open__body"
                aria-label={opened.label}
                data-open-section={opened.section}
                data-line={lineOfSection(opened.section)}
            >
                <header className="gc-hub-open__head">
                    <Mark icon={opened.icon} />
                    <span className="gc-hub__text">
                        <h2 className="gc-hub-open__title">{opened.label}</h2>
                        <span className="gc-hub__note">
                            {(() => {
                                const info = live(opened, props);
                                const line = describe(info);
                                return formatText(
                                    info.hot && line === info.note
                                        ? `${info.value} ${line}`
                                        : line,
                                );
                            })()}
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={() => onToggle?.(null)}
                        className="gc-hub-open__close"
                        aria-label={tr('Закрити розділ')}
                    >
                        <X className="size-5" />
                    </button>
                </header>
                <EmbedTitleContext.Provider value={opened.label}>
                    {opened.content ?? (
                        <EmbeddedSection href={hrefOf(opened)} />
                    )}
                </EmbedTitleContext.Provider>
            </section>
        </div>
    );
}
