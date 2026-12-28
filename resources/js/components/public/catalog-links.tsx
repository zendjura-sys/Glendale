import { Link } from '@inertiajs/react';
import { ChevronRight } from 'lucide-react';
import { tr } from '@/lib/i18n';

export type LinkGroup = {
    title: string;
    links: { title: string; href: string; text?: string }[];
};

/** Шлях до сторінки: розділ, добірка, назва. Остання крихта — поточна сторінка. */
export function Crumbs({
    items,
}: {
    items: { title: string; href: string }[];
}) {
    return (
        <nav aria-label={tr('Шлях')}>
            <ol className="flex flex-wrap items-center gap-1 text-sm text-white/55">
                {items.map((item, i) => (
                    <li key={item.href} className="flex min-w-0 items-center">
                        {i > 0 && (
                            <ChevronRight
                                aria-hidden
                                className="mr-1 size-4 shrink-0"
                            />
                        )}
                        {i === items.length - 1 ? (
                            <span
                                aria-current="page"
                                className="truncate text-white/80"
                            >
                                {tr(item.title)}
                            </span>
                        ) : (
                            <Link
                                href={item.href}
                                className="rounded-lg py-1 hover:text-white"
                            >
                                {tr(item.title)}
                            </Link>
                        )}
                    </li>
                ))}
            </ol>
        </nav>
    );
}

/** Посилання на пов’язані сторінки: сім’ї сервера, інші клани гри, добірки. */
export function LinkGroups({ groups }: { groups: LinkGroup[] }) {
    if (groups.length === 0) {
        return null;
    }

    return (
        <div className="grid gap-3 sm:grid-cols-2">
            {groups.map((group) => (
                <section
                    key={group.title}
                    className="gc-solid min-w-0 rounded-[20px] p-5"
                >
                    <h2 className="text-[15.5px] font-bold text-white">
                        {tr(group.title)}
                    </h2>
                    <ul className="mt-2">
                        {group.links.map((link) => (
                            <li key={link.href}>
                                <Link
                                    href={link.href}
                                    className="flex min-h-11 items-center justify-between gap-3 text-sm text-white/80 hover:text-white"
                                >
                                    <span className="truncate">
                                        {link.title}
                                    </span>
                                    {link.text && (
                                        <span className="shrink-0 text-xs text-white/50">
                                            {link.text}
                                        </span>
                                    )}
                                </Link>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
}

/** Добірки розділу: кнопки з кількістю записів. */
export function CollectionLinks({
    links,
}: {
    links: { title: string; href: string; count: number }[];
}) {
    if (links.length === 0) {
        return null;
    }

    return (
        <section aria-labelledby="collections" className="pt-2">
            <h2 id="collections" className="text-lg font-bold text-white">
                {tr('Добірки')}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
                {links.map((link) => (
                    <li key={link.href} className="max-w-full">
                        <Link
                            href={link.href}
                            className="gc-solid flex min-h-11 items-center gap-2 rounded-xl px-3.5 text-sm text-white/80 transition hover:text-white"
                        >
                            <span className="truncate">{tr(link.title)}</span>
                            <span className="text-white/45">{link.count}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
