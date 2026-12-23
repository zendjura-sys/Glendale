import { dockKeys, PocketMenu } from '@/components/gc/section-placement';
import { Link, router, usePage } from '@inertiajs/react';
import { Gift, Headphones, Menu, Plus, ShieldAlert, Zap } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MenuHub } from '@/components/gc/menu-hub';
import { ModeSwitchPanel } from '@/components/gc/mode-switch';
import { PostComposer } from '@/components/gc/post-composer';
import { ModuleIcon } from '@/components/gc/module-icon';
import { useRail } from '@/components/gc/rail-widgets';
import { VoiceBar } from '@/components/gc/voice-bar';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { motionOr, SNAP } from '@/lib/motion';
import { MOBILE_LABEL } from '@/lib/nav';
import { usePlugin } from '@/lib/plugins';
import { NAV_CACHE, navPrefetch } from '@/lib/prefetch';
import { playNavTick } from '@/lib/sound-fx';
import { cn } from '@/lib/utils';

/** Кнопка «Меню» в шапці, px. */
const HEADER_MENU = 48;
/** Ширина пункту шапки: поля, значок і назва (≈8,4 px на літеру), px. */
const headerWidth = (label: string) => 50 + label.length * 8.4;

/** Віджет лобі → розділи, які він заміняє в навігації шапки. */
export const WIDGET_SECTIONS: Record<string, string[]> = {
    requests: ['friends'],
    servers: ['servers'],
    season: ['quests'],
    media: ['music', 'cinema'],
};

export type DockItem = {
    key: string;
    href: string;
    icon: string;
    label: string;
    badge: number;
};

type LiveSlot = {
    key: string;
    href: string;
    icon: ReactNode;
    label: string;
    tone?: 'live' | 'alert';
};

/**
 * Живі кнопки дока: з’являються лише за обставин (друзі в голосі, друзі в грі, догана в сім’ї,
 * нагорода за серію). Немає обставини — немає кнопки. Дані — /me/rail і /ready.
 */
export function useLiveSlots(): LiveSlot[] {
    const { data } = useRail();
    const readyOn = usePlugin('ready_to_play');
    const [ready, setReady] = useState(0);

    useEffect(() => {
        if (!readyOn) return;
        const load = () =>
            void api<{ mine: unknown; friends: unknown[] }>('GET', '/ready')
                .then((r) => setReady(r.friends.length))
                .catch(() => undefined);
        load();
        const timer = window.setInterval(load, 60_000);
        return () => window.clearInterval(timer);
    }, [readyOn]);

    const slots: LiveSlot[] = [];
    const room = data?.voice?.find((r) => r.count > 0);
    if (room) {
        slots.push({
            key: 'voice',
            href: room.href,
            icon: <Headphones className="size-4" />,
            label: tr('Голос · {count}', { count: room.count }),
            tone: 'live',
        });
    }
    const inGame = data?.in_game?.length ?? 0;
    if (ready > 0 || inGame > 0) {
        slots.push({
            key: 'ready',
            href: '/feed#ready',
            icon: <Zap className="size-4" />,
            label:
                ready > 0
                    ? tr('Готові грати · {count}', { count: ready })
                    : tr('У грі · {count}', { count: inGame }),
            tone: 'live',
        });
    }
    const family = data?.me?.family;
    if (family && (family.warns ?? 0) > 0) {
        slots.push({
            key: 'family',
            href: `${family.href}/discipline`,
            icon: <ShieldAlert className="size-4" />,
            label: tr('Догана {count}/{limit}', {
                count: family.warns ?? 0,
                limit: family.warn_limit ?? 3,
            }),
            tone: 'alert',
        });
    }
    if (data?.me?.reward) {
        slots.push({
            key: 'reward',
            href: '/quests',
            icon: <Gift className="size-4" />,
            label: tr('Нагорода за серію'),
        });
    }

    return slots;
}

/** Живі кнопки (голос, готові грати, догана, нагорода) у потоці сторінки — у блоці привітання лобі. */
export function LiveChips() {
    const slots = useLiveSlots();
    if (slots.length === 0) return null;

    return (
        <div
            className="flex flex-wrap gap-1.5"
            aria-label={tr('Що відбувається')}
        >
            {slots.map((slot) => (
                <Link
                    key={slot.key}
                    href={slot.href}
                    className={cn(
                        'gc-dock-chip',
                        slot.tone && `gc-dock-chip--${slot.tone}`,
                    )}
                >
                    {slot.icon}
                    <span>{slot.label}</span>
                </Link>
            ))}
        </div>
    );
}

/** Відкрити вікно нового допису з будь-якого місця (док «+», картка «Поділитися моментом»). */
export function openComposer() {
    window.dispatchEvent(new Event('gc:compose-open'));
}

/** Вікно нового допису поверх будь-якої сторінки (стрічка — блоки лобі, окремого поля там немає). */
export function ComposeSheet() {
    const [open, setOpen] = useState(false);
    const reduce = useReducedMotion();
    useEffect(() => {
        const show = () => setOpen(true);
        const onKey = (e: KeyboardEvent) =>
            e.key === 'Escape' && setOpen(false);
        window.addEventListener('gc:compose-open', show);
        window.addEventListener('keydown', onKey);
        const off = router.on('navigate', () => setOpen(false));
        if (window.location.hash === '#compose') setOpen(true);
        return () => {
            window.removeEventListener('gc:compose-open', show);
            window.removeEventListener('keydown', onKey);
            off();
        };
    }, []);

    return (
        <AnimatePresence>
            {open && (
                <>
                    <m.button
                        type="button"
                        aria-label={tr('Закрити')}
                        onClick={() => setOpen(false)}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[70] bg-black/55"
                    />
                    <m.div
                        role="dialog"
                        aria-modal="true"
                        aria-label={tr('Новий допис')}
                        initial={reduce ? false : { y: 16, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={reduce ? { opacity: 0 } : { y: 16, opacity: 0 }}
                        transition={motionOr(reduce, SNAP)}
                        className="gc-compose-sheet"
                    >
                        <PostComposer />
                    </m.div>
                </>
            )}
        </AnimatePresence>
    );
}

/** «+» у центрі капсули: новий допис. */
function CreateButton() {
    return (
        <button
            type="button"
            aria-label={tr('Новий допис')}
            title={tr('Новий допис')}
            onClick={openComposer}
            data-tour="create"
            className="gc-dock-create"
        >
            <Plus className="size-6" strokeWidth={2.25} />
        </button>
    );
}

function Badge({ n }: { n: number }) {
    if (n <= 0) return null;
    return (
        <span className="gc-dock-badge" aria-hidden>
            {n > 99 ? '99+' : n}
        </span>
    );
}

/**
 * Живий док: плаваючий острів знизу по центру (і на ПК, і на телефоні) замість лівого меню й
 * таббару. Закріплені розділи, «Меню» (шторка з усіма розділами) і живі кнопки поруч.
 */
export function LiveDock({
    items,
    isActive,
    variant = 'dock',
    covered = [],
}: {
    /** Розділи, представлені віджетами в лобі (лише для шапки). */
    covered?: string[];
    items: DockItem[];
    isActive: (href: string, key?: string) => boolean;
    /** «dock» — нижній острів (телефон; на ПК лишаються тільки живі кнопки), «header» — розділи в шапці (ПК і планшет). */
    variant?: 'dock' | 'header';
}) {
    const header = variant === 'header';
    const { auth, nav } = usePage().props;
    const [open, setOpen] = useState(false);
    const reduce = useReducedMotion();
    const close = useCallback(() => setOpen(false), []);
    // Живі кнопки — у потоці сторінки (LiveChips у лобі), не плаваючі: нічого не перекривають.
    const slots: LiveSlot[] = [];

    // Розділ, чий віджет уже стоїть у лобі, з навігації зникає — місце бере наступний.
    const shown = items.filter((i) => !covered.includes(i.key));
    const wanted = dockKeys(auth.user.nav_tabs ?? [], nav);
    // Шапка: стільки розділів із назвами, скільки вміщується; решта — у меню.
    const [room, setRoom] = useState(0);
    const barRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        // Міряємо вільне місце в шапці (батьківський nav), а не саму капсулу — вона за вмістом.
        const el = barRef.current?.closest('nav');
        if (!header || !el) return;
        const measure = () =>
            setRoom(Math.max(0, el.clientWidth - HEADER_MENU));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [header]);
    // Капсула знизу — явний вибір людини (налаштування «Нижня панель»), завжди як вибрано.
    const capsule = wanted
        .map((key) => items.find((i) => i.key === key))
        .filter((i): i is DockItem => i !== undefined)
        .slice(0, 4);
    // Шапка: решта без повторів із капсулою; розділ, чий віджет уже в лобі, зникає лише звідси.
    const ordered = [...capsule, ...shown.filter((i) => !capsule.includes(i))];
    // Шапка: свій вибір із налаштувань (без розділів капсули) або автоматично — усе після капсули.
    const chosen = (auth.user.header_tabs ?? [])
        .map((key) => shown.find((i) => i.key === key))
        .filter((i): i is DockItem => i !== undefined && !capsule.includes(i));
    const headerPool =
        chosen.length > 0 ? chosen : ordered.slice(capsule.length);
    let taken = 0;
    const fitting = headerPool.findIndex((i) => {
        taken += headerWidth(i.label);
        return taken > room;
    });
    const fit = fitting === -1 ? headerPool.length : fitting;
    const primary = header ? headerPool.slice(0, fit) : capsule;
    // Активний розділ, якого немає в капсулі, у шапці видно завжди.
    if (header && fit > 0) {
        const current = headerPool.find((i) => isActive(i.href, i.key));
        if (current && !primary.includes(current)) {
            if (primary.length < fit) primary.push(current);
            else primary.splice(primary.length - 1, 1, current);
        }
    }
    // Меню: те, чого немає ні в шапці, ні в капсулі (для крапки «є непрочитане»).
    const rest = header
        ? ordered.filter((i) => !capsule.includes(i) && !primary.includes(i))
        : items.filter((i) => !primary.includes(i));
    const restBadge = rest.reduce((sum, i) => sum + i.badge, 0);
    const restActive = !header && rest.some((i) => isActive(i.href, i.key));

    useEffect(() => {
        if (!open) return;
        // «navigate» — лише справжній перехід (prefetch і фонові перезавантаження шторку не закривають).
        const offNavigate = router.on('navigate', close);
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
        window.addEventListener('keydown', onKey);
        return () => {
            offNavigate();
            window.removeEventListener('keydown', onKey);
        };
    }, [open, close]);

    // Перемикач режиму одним жестом: довге натискання на док (телефон) чи правий клік (ПК).
    const [modeOpen, setModeOpen] = useState(false);
    const canSwitch = (auth.user?.mode_switch?.modes.length ?? 0) > 1;
    const pressTimer = useRef<number | null>(null);
    const cancelPress = () => {
        if (pressTimer.current) window.clearTimeout(pressTimer.current);
        pressTimer.current = null;
    };
    const modeGesture = canSwitch
        ? {
              onContextMenu: (e: React.MouseEvent) => {
                  e.preventDefault();
                  setModeOpen(true);
              },
              onPointerDown: (e: React.PointerEvent) => {
                  if (e.pointerType === 'mouse') return;
                  cancelPress();
                  pressTimer.current = window.setTimeout(() => {
                      navigator.vibrate?.(12);
                      setModeOpen(true);
                  }, 550);
              },
              onPointerUp: cancelPress,
              onPointerLeave: cancelPress,
              onPointerCancel: cancelPress,
              title: tr('Утримайте — змінити режим'),
          }
        : {};

    return (
        <>
            <AnimatePresence>
                {open && (
                    <>
                        <m.button
                            type="button"
                            aria-label={tr('Закрити меню')}
                            onClick={close}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: reduce ? 0 : 0.18 }}
                            className="fixed inset-0 z-[54] bg-black/50"
                        />
                        <m.div
                            role="dialog"
                            aria-modal="true"
                            aria-label={tr('Меню')}
                            initial={
                                reduce
                                    ? false
                                    : { y: header ? -12 : 24, opacity: 0 }
                            }
                            animate={{ y: 0, opacity: 1 }}
                            exit={
                                reduce
                                    ? { opacity: 0 }
                                    : { y: header ? -12 : 24, opacity: 0 }
                            }
                            transition={motionOr(reduce, SNAP)}
                            className={cn(
                                'gc-dock-sheet',
                                header && 'gc-dock-sheet--top',
                            )}
                        >
                            {header ? (
                                <MenuHub onClose={close} />
                            ) : (
                                <PocketMenu
                                    close={close}
                                    create={openComposer}
                                />
                            )}
                        </m.div>
                    </>
                )}
            </AnimatePresence>
            <AnimatePresence>
                {modeOpen && (
                    <>
                        <m.button
                            type="button"
                            aria-label={tr('Закрити')}
                            onClick={() => setModeOpen(false)}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: reduce ? 0 : 0.18 }}
                            className="fixed inset-0 z-[54] bg-black/50"
                        />
                        <m.div
                            role="dialog"
                            aria-modal="true"
                            aria-label={tr('Режим')}
                            initial={reduce ? false : { y: 24, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={
                                reduce ? { opacity: 0 } : { y: 24, opacity: 0 }
                            }
                            transition={motionOr(reduce, SNAP)}
                            className={cn(
                                'gc-dock-sheet',
                                header && 'gc-dock-sheet--top',
                            )}
                        >
                            <div className="gc-solid rounded-2xl p-3">
                                <ModeSwitchPanel
                                    onDone={() => setModeOpen(false)}
                                />
                            </div>
                        </m.div>
                    </>
                )}
            </AnimatePresence>
            <nav
                aria-label={header ? tr('Розділи') : tr('Швидкий доступ')}
                className={header ? 'gc-header-nav' : 'gc-live-dock'}
                {...modeGesture}
            >
                <AnimatePresence initial={false}>
                    {slots.length > 0 && (
                        <m.div
                            key="live"
                            className="gc-dock-live"
                            initial={reduce ? false : { opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={
                                reduce ? { opacity: 0 } : { opacity: 0, y: 8 }
                            }
                            transition={motionOr(reduce, SNAP)}
                        >
                            <AnimatePresence initial={false}>
                                {slots.map((slot) => (
                                    <m.div
                                        key={slot.key}
                                        layout={!reduce}
                                        initial={
                                            reduce
                                                ? false
                                                : { opacity: 0, scale: 0.85 }
                                        }
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={
                                            reduce
                                                ? { opacity: 0 }
                                                : { opacity: 0, scale: 0.85 }
                                        }
                                        transition={motionOr(reduce, SNAP)}
                                    >
                                        <Link
                                            href={slot.href}
                                            className={cn(
                                                'gc-dock-chip',
                                                slot.tone &&
                                                    `gc-dock-chip--${slot.tone}`,
                                            )}
                                        >
                                            {slot.icon}
                                            <span>{slot.label}</span>
                                        </Link>
                                    </m.div>
                                ))}
                            </AnimatePresence>
                        </m.div>
                    )}
                </AnimatePresence>

                <div className={header ? 'contents' : 'gc-dock-row'}>
                    {/* Іде розмова — панель із «Завершити» стоїть ліворуч від меню на тій самій лінії. */}
                    {!header && <VoiceBar docked />}
                    <div
                        ref={barRef}
                        data-tour={header ? 'header-nav' : 'dock'}
                        className={
                            header
                                ? 'gc-header-bar'
                                : // Ім’я переходу — на самій панелі: на обгортці воно відрізало б розмиття від сторінки.
                                  'gc-dock-bar [view-transition-name:gc-tabbar]'
                        }
                    >
                        {primary.map((item, index) => {
                            const active =
                                !open && isActive(item.href, item.key);
                            const link = (
                                <Link
                                    key={item.key}
                                    href={item.href}
                                    {...({
                                        prefetch: navPrefetch(),
                                        cacheFor: NAV_CACHE,
                                    } as object)}
                                    onClick={() => playNavTick()}
                                    aria-current={active ? 'page' : undefined}
                                    title={
                                        header
                                            ? item.label
                                            : (MOBILE_LABEL[item.key] ??
                                              item.label)
                                    }
                                    className={cn(
                                        'gc-dock-item',
                                        active && 'is-active',
                                    )}
                                >
                                    {/* Шапка: підкладка-пігулка «переїжджає» між пунктами (як Tubelight, без лампи й світіння). */}
                                    {header && active && (
                                        <m.span
                                            layoutId="gc-tube"
                                            aria-hidden
                                            className="gc-tube"
                                            transition={
                                                reduce
                                                    ? { duration: 0 }
                                                    : {
                                                          type: 'spring',
                                                          stiffness: 420,
                                                          damping: 34,
                                                      }
                                            }
                                        />
                                    )}
                                    <span className="relative">
                                        <ModuleIcon
                                            name={item.icon}
                                            active={active}
                                            animated
                                            size={header ? 18 : 22}
                                        />
                                        <Badge n={item.badge} />
                                    </span>
                                    <span className="gc-dock-label">
                                        {header
                                            ? item.label
                                            : (MOBILE_LABEL[item.key] ??
                                              item.label)}
                                    </span>
                                    {item.badge > 0 && (
                                        <span className="sr-only">
                                            {tr('непрочитано: {n}', {
                                                n: item.badge,
                                            })}
                                        </span>
                                    )}
                                </Link>
                            );
                            return !header &&
                                index === Math.min(2, primary.length) - 1 ? (
                                <Fragment key={item.key}>
                                    {link}
                                    <span className="hidden md:flex">
                                        <CreateButton />
                                    </span>
                                </Fragment>
                            ) : (
                                link
                            );
                        })}
                        <button
                            type="button"
                            data-test={header ? 'header-menu' : 'mobile-menu'}
                            data-tour="menu"
                            aria-expanded={open}
                            aria-label={header ? tr('Меню') : undefined}
                            title={header ? tr('Меню') : undefined}
                            onClick={() => setOpen((v) => !v)}
                            className={cn(
                                'gc-dock-item',
                                // На ПК і планшеті меню — лише в шапці; у капсулі — розділи й «+».
                                !header && 'gc-dock-menu',
                                (open || restActive) && 'is-active',
                            )}
                        >
                            <span className="relative">
                                <Menu className="size-[22px]" />
                                {restBadge > 0 && !open && (
                                    <span className="gc-dock-dot" aria-hidden />
                                )}
                            </span>
                            {!header && (
                                <span className="gc-dock-label">
                                    {tr('Меню')}
                                </span>
                            )}
                        </button>
                    </div>
                </div>
            </nav>
        </>
    );
}
