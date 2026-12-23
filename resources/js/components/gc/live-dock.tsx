import { dockKeys, PocketMenu } from '@/components/gc/section-placement';
import { Link, router, usePage } from '@inertiajs/react';
import { Gift, Headphones, Menu, Plus, ShieldAlert, Zap } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ModeSwitchPanel } from '@/components/gc/mode-switch';
import { PostComposer } from '@/components/gc/post-composer';
import { ModuleIcon } from '@/components/gc/module-icon';
import type { NavItem } from '@/components/shell/nav-items';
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
function useLiveSlots(): LiveSlot[] {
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
export function CreateButton({
    className = 'gc-dock-create',
}: { className?: string } = {}) {
    return (
        <button
            type="button"
            aria-label={tr('Новий допис')}
            title={tr('Новий допис')}
            onClick={openComposer}
            data-tour="create"
            className={className}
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
 * Живий док на телефоні: плаваючий острів знизу по центру з вибраними розділами й «Меню» (шторка з усіма
 * розділами). На ПК і планшеті розділи живуть у бічній рейці (components/shell/side-rail.tsx), а в цьому
 * ряду лишається тільки панель розмови.
 */
export function LiveDock({
    items,
    isActive,
}: {
    items: NavItem[];
    isActive: (href: string, key?: string) => boolean;
}) {
    const { auth, nav } = usePage().props;
    const [open, setOpen] = useState(false);
    const reduce = useReducedMotion();
    const close = useCallback(() => setOpen(false), []);
    const primary = dockKeys(auth.user.nav_tabs ?? [], nav)
        .map((key) => items.find((i) => i.key === key))
        .filter((i) => i !== undefined)
        .slice(0, 4);
    // Меню: те, чого немає в капсулі (для крапки «є непрочитане»).
    const rest = items.filter((i) => !primary.includes(i));
    const restBadge = rest.reduce((sum, i) => sum + i.badge, 0);
    const restActive = rest.some((i) => isActive(i.href, i.key));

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
                            initial={reduce ? false : { y: 24, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={
                                reduce ? { opacity: 0 } : { y: 24, opacity: 0 }
                            }
                            transition={motionOr(reduce, SNAP)}
                            className="gc-dock-sheet"
                            // Будь-яке посилання всередині закриває меню одразу, не чекаючи, поки сторінка завантажиться.
                            onClickCapture={(e: React.MouseEvent) => {
                                if ((e.target as Element).closest('a[href]'))
                                    close();
                            }}
                        >
                            <PocketMenu close={close} />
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
                            className="gc-dock-sheet"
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
                aria-label={tr('Швидкий доступ')}
                className="gc-live-dock"
                {...modeGesture}
            >
                <div className="gc-dock-row">
                    {/* Іде розмова — панель із «Завершити» стоїть ліворуч від меню на тій самій лінії. */}
                    <VoiceBar docked />
                    {/* Ім’я переходу стоїть на самій панелі: на обгортці воно відрізало б розмиття від сторінки. */}
                    <div
                        data-tour="dock"
                        className="gc-dock-bar [view-transition-name:gc-tabbar] md:hidden"
                    >
                        {primary.map((item) => {
                            const active =
                                !open && isActive(item.href, item.key);
                            const label = MOBILE_LABEL[item.key] ?? item.label;

                            return (
                                <Link
                                    key={item.key}
                                    href={item.href}
                                    {...({
                                        prefetch: navPrefetch(),
                                        cacheFor: NAV_CACHE,
                                    } as object)}
                                    onClick={() => {
                                        playNavTick();
                                        close();
                                    }}
                                    aria-current={active ? 'page' : undefined}
                                    title={label}
                                    className={cn(
                                        'gc-dock-item',
                                        active && 'is-active',
                                    )}
                                >
                                    <span className="relative">
                                        <ModuleIcon
                                            name={item.icon}
                                            active={active}
                                            animated
                                            size={22}
                                        />
                                        <Badge n={item.badge} />
                                    </span>
                                    <span className="gc-dock-label">
                                        {label}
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
                        })}
                        <button
                            type="button"
                            data-test="mobile-menu"
                            data-tour="menu"
                            aria-expanded={open}
                            onClick={() => setOpen((v) => !v)}
                            className={cn(
                                'gc-dock-item gc-dock-menu',
                                (open || restActive) && 'is-active',
                            )}
                        >
                            <span className="relative">
                                <Menu className="size-[22px]" />
                                {restBadge > 0 && !open && (
                                    <span className="gc-dock-dot" aria-hidden />
                                )}
                            </span>
                            <span className="gc-dock-label">{tr('Меню')}</span>
                        </button>
                    </div>
                </div>
            </nav>
        </>
    );
}
