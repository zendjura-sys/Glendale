import { Link, router } from '@inertiajs/react';
import { SlidersHorizontal } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { ModuleIcon } from '@/components/gc/module-icon';
import {
    MAX_QUICK,
    useIsActive,
    useQuickLinks,
} from '@/components/shell/nav-items';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { tr } from '@/lib/i18n';
import { NAV_CACHE, navPrefetch } from '@/lib/prefetch';
import { playNavTick } from '@/lib/sound-fx';
import { cn } from '@/lib/utils';
import { header as saveHeader } from '@/routes/navigation';

/**
 * Кнопки швидкого переходу в шапці (ПК і планшет): типово програма, чати й музика.
 * Свій набір людина збирає тут само, у меню праворуч, або в «Налаштування → Навігація».
 */
export function QuickLinks() {
    const isActive = useIsActive();
    const { all, chosen } = useQuickLinks();
    const reduce = useReducedMotion();
    // Поки сервер зберігає, показуємо вже новий вибір.
    const [pending, setPending] = useState<string[] | null>(null);
    const keys = pending ?? chosen.map((i) => i.key);
    const shown = keys
        .map((key) => all.find((i) => i.key === key))
        .filter((i) => i !== undefined);
    const full = keys.length >= MAX_QUICK;

    const toggle = (key: string) => {
        const next = keys.includes(key)
            ? keys.filter((k) => k !== key)
            : [...keys, key];
        setPending(next);
        router.put(
            saveHeader.url(),
            { header: next },
            {
                preserveScroll: true,
                preserveState: true,
                only: ['auth', 'errors'],
                onFinish: () => setPending(null),
            },
        );
    };

    return (
        <nav
            aria-label={tr('Швидкі кнопки')}
            className="gc-quick"
            data-tour="header-nav"
            data-many={shown.length > 3 || undefined}
        >
            {shown.map((item) => {
                const active = isActive(item.href, item.key);

                return (
                    <Link
                        key={item.key}
                        href={item.href}
                        {...({
                            prefetch: navPrefetch(),
                            cacheFor: NAV_CACHE,
                        } as object)}
                        onClick={() => playNavTick()}
                        aria-current={active ? 'page' : undefined}
                        title={item.label}
                        className="gc-quick__item"
                    >
                        {active && (
                            <m.span
                                layoutId="gc-quick-thumb"
                                aria-hidden
                                className="gc-quick__thumb"
                                transition={
                                    reduce
                                        ? { duration: 0 }
                                        : {
                                              duration: 0.24,
                                              ease: [0.2, 0.8, 0.2, 1],
                                          }
                                }
                            />
                        )}
                        <span className="gc-quick__icon">
                            <ModuleIcon name={item.icon} size={18} />
                            {item.badge > 0 && (
                                <span className="gc-rail__badge" aria-hidden>
                                    {item.badge > 99 ? '99+' : item.badge}
                                </span>
                            )}
                        </span>
                        <span className="gc-quick__label">{item.label}</span>
                        {item.badge > 0 && (
                            <span className="sr-only">
                                {tr('непрочитано: {n}', { n: item.badge })}
                            </span>
                        )}
                    </Link>
                );
            })}
            <DropdownMenu>
                <DropdownMenuTrigger
                    aria-label={tr('Вибрати кнопки шапки')}
                    title={tr('Вибрати кнопки шапки')}
                    data-test="quick-edit"
                    className="gc-quick__edit"
                >
                    <SlidersHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                    align="end"
                    sideOffset={14}
                    className="gc-web-pop max-h-[min(70dvh,560px)] w-72 overflow-y-auto rounded-2xl p-1.5"
                >
                    <DropdownMenuLabel className="px-3 pt-2 pb-1">
                        <span className="block text-sm font-semibold">
                            {tr('Кнопки шапки')}
                        </span>
                        <span className="block text-xs font-normal text-muted-foreground">
                            {tr('Вибрано {n} з {max}', {
                                n: keys.length,
                                max: MAX_QUICK,
                            })}
                        </span>
                    </DropdownMenuLabel>
                    {all.map((item) => {
                        const on = keys.includes(item.key);

                        return (
                            <DropdownMenuCheckboxItem
                                key={item.key}
                                checked={on}
                                disabled={
                                    pending !== null ||
                                    (!on && full) ||
                                    (on && keys.length === 1)
                                }
                                // Меню лишається відкритим: кнопки зручно добирати кілька поспіль.
                                onSelect={(e) => {
                                    e.preventDefault();
                                    toggle(item.key);
                                }}
                                className={cn(
                                    'min-h-10 gap-3 rounded-lg',
                                    on && 'font-semibold',
                                )}
                            >
                                <ModuleIcon name={item.icon} size={18} />
                                {item.label}
                            </DropdownMenuCheckboxItem>
                        );
                    })}
                </DropdownMenuContent>
            </DropdownMenu>
        </nav>
    );
}
