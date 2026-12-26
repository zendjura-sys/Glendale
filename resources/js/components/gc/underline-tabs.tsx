import { Link } from '@inertiajs/react';
import { m, useReducedMotion } from 'motion/react';
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { navPrefetch } from '@/lib/prefetch';
import { cn } from '@/lib/utils';
import { centerInRow } from '@/lib/scroll-row';

type UnderlineTab = {
    key: string;
    label: ReactNode;
    href?: string;
    onClick?: () => void;
    count?: number;
    icon?: ReactNode;
};

/**
 * Вкладки розділу: горизонтальна прокрутка, під активною — капсула повного контрасту,
 * що плавно перетікає (без руху — миттєво).
 */
export function UnderlineTabs({
    tabs,
    active,
    className,
    before,
}: {
    tabs: UnderlineTab[];
    active: string;
    className?: string;
    /** Елемент перед вкладками (напр. кнопка фільтрів). */
    before?: ReactNode;
}) {
    const reduce = useReducedMotion();
    const id = useId();
    const scroller = useRef<HTMLDivElement>(null);

    useEffect(() => {
        centerInRow(
            scroller.current,
            scroller.current?.querySelector<HTMLElement>('[data-active]'),
        );
    }, [active]);

    return (
        <div
            className={cn(
                'flex max-w-full min-w-0 items-center gap-1',
                className,
            )}
        >
            {before}
            <div
                ref={scroller}
                role="tablist"
                className="scrollbar-none flex min-w-0 flex-1 gap-1 overflow-x-auto"
            >
                {tabs.map((tab) => {
                    const on = tab.key === active;
                    const body = (
                        <>
                            {on && (
                                <m.span
                                    layoutId={`ut-${id}`}
                                    transition={
                                        reduce
                                            ? { duration: 0 }
                                            : {
                                                  type: 'spring',
                                                  stiffness: 500,
                                                  damping: 38,
                                              }
                                    }
                                    className="absolute inset-0 rounded-xl bg-[var(--gc-text)]"
                                />
                            )}
                            <span className="relative flex items-center gap-1.5">
                                {tab.icon}
                                {tab.label}
                                {tab.count !== undefined && tab.count > 0 && (
                                    <span className="text-xs font-normal tabular-nums opacity-70">
                                        {tab.count}
                                    </span>
                                )}
                            </span>
                        </>
                    );
                    const className = cn(
                        'relative shrink-0 rounded-xl px-3.5 py-2 text-[15px] font-semibold whitespace-nowrap transition-colors',
                        on
                            ? 'text-[var(--gc-l1)]'
                            : 'text-white/60 hover:text-white',
                    );

                    return tab.href ? (
                        <Link
                            key={tab.key}
                            href={tab.href}
                            role="tab"
                            aria-selected={on}
                            data-active={on || undefined}
                            preserveScroll
                            prefetch={navPrefetch()}
                            cacheFor="1m"
                            className={className}
                        >
                            {body}
                        </Link>
                    ) : (
                        <button
                            key={tab.key}
                            type="button"
                            role="tab"
                            aria-selected={on}
                            data-active={on || undefined}
                            onClick={tab.onClick}
                            className={className}
                        >
                            {body}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
