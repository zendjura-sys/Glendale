import { Link, usePage } from '@inertiajs/react';
import { PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ModuleIcon } from '@/components/gc/module-icon';
import { WhatsNewButton } from '@/components/gc/site-extras';
import {
    groupStart,
    useIsActive,
    useNavItems,
} from '@/components/shell/nav-items';
import { tr } from '@/lib/i18n';
import { lineOf } from '@/lib/lines';
import { NAV_CACHE, navPrefetch } from '@/lib/prefetch';
import { playNavTick } from '@/lib/sound-fx';

const PIN_KEY = 'gc.rail.open';

/**
 * Бічна рейка (ПК і планшет). Стиснута показує значки, під мишкою чи фокусом розкривається поверх
 * сторінки й показує назви. Кнопка вгорі тримає її відкритою: на ПК сторінка посувається, на планшеті
 * (де наведення немає) рейка відкривається дотиком і закривається після вибору.
 */
export function SideRail({ account }: { account: ReactNode }) {
    const { url } = usePage();
    const items = useNavItems();
    const isActive = useIsActive();
    const [open, setOpen] = useState(false);

    useEffect(() => {
        try {
            setOpen(
                window.matchMedia('(min-width: 1180px)').matches &&
                    localStorage.getItem(PIN_KEY) === '1',
            );
        } catch {
            // Без сховища рейка щоразу починає стиснутою.
        }
    }, []);
    useEffect(() => {
        document.documentElement.toggleAttribute('data-rail-open', open);
        return () => document.documentElement.removeAttribute('data-rail-open');
    }, [open]);
    // Вузький екран: відкрита рейка лежить поверх сторінки, тож після переходу ховається.
    useEffect(() => {
        if (!window.matchMedia('(min-width: 1180px)').matches) setOpen(false);
    }, [url]);
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (
                e.key === 'Escape' &&
                !window.matchMedia('(min-width: 1180px)').matches
            )
                setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const toggle = () => {
        const next = !open;
        setOpen(next);
        try {
            if (window.matchMedia('(min-width: 1180px)').matches)
                localStorage.setItem(PIN_KEY, next ? '1' : '0');
        } catch {
            // Вибір діятиме до перезавантаження сторінки.
        }
    };

    // Планшет: вибір розділу одразу ховає рейку, а не після завантаження сторінки.
    const picked = () => {
        if (!window.matchMedia('(min-width: 1180px)').matches) setOpen(false);
    };

    return (
        <>
            {open && (
                <button
                    type="button"
                    tabIndex={-1}
                    aria-label={tr('Закрити меню')}
                    onClick={() => setOpen(false)}
                    className="gc-rail-veil"
                />
            )}
            <aside
                className="gc-rail"
                data-open={open || undefined}
                onClickCapture={(e) => {
                    if ((e.target as Element).closest('a[href]')) picked();
                }}
            >
                <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    aria-controls="gc-rail-nav"
                    data-test="rail-toggle"
                    data-tour="menu"
                    className="gc-rail__item gc-rail__item--quiet"
                >
                    <span className="gc-rail__icon">
                        {open ? (
                            <PanelLeftClose size={20} />
                        ) : (
                            <PanelLeftOpen size={20} />
                        )}
                    </span>
                    <span className="gc-rail__label">
                        {open ? tr('Згорнути меню') : tr('Закріпити меню')}
                    </span>
                </button>
                <nav
                    id="gc-rail-nav"
                    aria-label={tr('Розділи')}
                    className="gc-rail__list"
                >
                    {items.map((item, index) => {
                        const active = isActive(item.href, item.key);
                        const group = groupStart(items, index);

                        return (
                            <Fragment key={item.key}>
                                {group && (
                                    <p className="gc-rail__group">
                                        <span>{group}</span>
                                    </p>
                                )}
                                <Link
                                    href={item.href}
                                    {...({
                                        prefetch: navPrefetch(),
                                        cacheFor: NAV_CACHE,
                                    } as object)}
                                    onClick={() => playNavTick()}
                                    aria-current={active ? 'page' : undefined}
                                    data-line={lineOf(item.key)}
                                    className="gc-rail__item"
                                >
                                    <span className="gc-rail__icon">
                                        <ModuleIcon
                                            name={item.icon}
                                            active={active}
                                            animated
                                            size={21}
                                        />
                                        {item.badge > 0 && (
                                            <span
                                                className="gc-rail__badge"
                                                aria-hidden
                                            >
                                                {item.badge > 99
                                                    ? '99+'
                                                    : item.badge}
                                            </span>
                                        )}
                                    </span>
                                    <span className="gc-rail__label">
                                        {item.label}
                                    </span>
                                    {item.badge > 0 && (
                                        <span className="sr-only">
                                            {tr('непрочитано: {n}', {
                                                n: item.badge,
                                            })}
                                        </span>
                                    )}
                                </Link>
                            </Fragment>
                        );
                    })}
                </nav>
                <div className="gc-rail__foot">
                    <WhatsNewButton rail onOpen={picked} />
                    <Link
                        href="/settings"
                        aria-current={
                            url.startsWith('/settings') ? 'page' : undefined
                        }
                        className="gc-rail__item"
                    >
                        <span className="gc-rail__icon">
                            <Settings size={21} />
                        </span>
                        <span className="gc-rail__label">
                            {tr('Налаштування')}
                        </span>
                    </Link>
                    {account}
                </div>
            </aside>
        </>
    );
}
