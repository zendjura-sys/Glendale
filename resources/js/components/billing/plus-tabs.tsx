import { Link } from '@inertiajs/react';
import { useEffect, useRef } from 'react';
import { CreditCard, Palette, Scale } from 'lucide-react';
import { usePlugin } from '@/lib/plugins';
import { PlusBadge } from '@/components/gc/plus';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Вкладки розділу GameCon+: тарифи й оплата (білінг живе всередині GameCon+, окремого пункту меню немає). */
export function PlusTabs({
    current,
}: {
    current: 'plus' | 'compare' | 'billing' | 'shop';
}) {
    const nav = useRef<HTMLElement>(null);
    // На телефоні вкладки не вміщаються: поточну показуємо цілком.
    useEffect(() => {
        const at = nav.current?.querySelector<HTMLElement>('[aria-current]');
        if (nav.current && at)
            nav.current.scrollLeft =
                at.offsetLeft - (nav.current.clientWidth - at.offsetWidth) / 2;
    }, [current]);
    const shopOn = usePlugin('cosmetics_shop');
    const tab =
        'inline-flex h-10 flex-1 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap transition sm:flex-none';

    return (
        <nav
            ref={nav}
            className="gc-solid relative flex gap-1 overflow-x-auto rounded-2xl p-1"
            aria-label="GameCon+"
        >
            <Link
                href="/plus"
                aria-current={current === 'plus' ? 'page' : undefined}
                className={cn(
                    tab,
                    current === 'plus'
                        ? 'bg-white/[0.08] text-white'
                        : 'text-white/60 hover:text-white',
                )}
            >
                <PlusBadge className="size-5" />
                GameCon+
            </Link>
            <Link
                href="/plus/compare"
                aria-current={current === 'compare' ? 'page' : undefined}
                className={cn(
                    tab,
                    current === 'compare'
                        ? 'bg-white/[0.08] text-white'
                        : 'text-white/60 hover:text-white',
                )}
            >
                <Scale className="size-4" />
                {tr('Усі підписки')}
            </Link>
            <Link
                href="/plus/billing"
                aria-current={current === 'billing' ? 'page' : undefined}
                className={cn(
                    tab,
                    current === 'billing'
                        ? 'bg-white/[0.08] text-white'
                        : 'text-white/60 hover:text-white',
                )}
            >
                <CreditCard className="size-4" />
                {tr('Оплата й підписки')}
            </Link>
            {shopOn && (
                <Link
                    href="/shop"
                    aria-current={current === 'shop' ? 'page' : undefined}
                    className={cn(
                        tab,
                        current === 'shop'
                            ? 'bg-white/[0.08] text-white'
                            : 'text-white/60 hover:text-white',
                    )}
                >
                    <Palette className="size-4" />
                    {tr('Магазин')}
                </Link>
            )}
        </nav>
    );
}
