import { Link, usePage } from '@inertiajs/react';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const tabs = [
    ['/party', 'Зібрати паті'],
    ['/party/match', 'Підбір тімейтів'],
    ['/party/hub', 'Разом із друзями'],
] as const;

/** Перемикач розділу «Паті» — однаковий на всіх його сторінках. */
export function PartyTabs() {
    const path = usePage().url.split(/[?#]/)[0];

    return (
        <nav
            aria-label={tr('Паті')}
            className="gc-solid flex gap-1 overflow-x-auto rounded-2xl p-1.5"
        >
            {tabs.map(([href, label]) => (
                <Link
                    key={href}
                    href={href}
                    aria-current={path === href ? 'page' : undefined}
                    className={cn(
                        'flex h-10 flex-1 items-center justify-center rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition',
                        path === href
                            ? 'bg-[var(--gc-l3)] text-[var(--gc-text)]'
                            : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]',
                    )}
                >
                    {tr(label)}
                </Link>
            ))}
        </nav>
    );
}
