import { thumb } from '@/lib/thumb';
import { Head, Link } from '@inertiajs/react';
import {
    ChevronLeft,
    ChevronRight,
    Gamepad2,
    Server,
    ShieldHalf,
    UsersRound,
} from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/gc/widget';
import { CollectionLinks, Crumbs } from '@/components/public/catalog-links';
import { tr } from '@/lib/i18n';

type Item = {
    title: string;
    href: string;
    text: string;
    image: string | null;
};

type Directory = {
    kind: 'games' | 'servers' | 'families' | 'clans';
    title: string;
    lead: string;
    crumbs: { title: string; href: string }[];
    items: Item[];
    links: { title: string; href: string; count: number }[];
    page: number;
    pages: number;
    path: string;
};

const ICONS = {
    games: Gamepad2,
    servers: Server,
    families: UsersRound,
    clans: ShieldHalf,
};

function Card({ item, kind }: { item: Item; kind: Directory['kind'] }) {
    const Icon = ICONS[kind];
    const [broken, setBroken] = useState(false);

    return (
        <li className="min-w-0">
            <Link
                href={item.href}
                className="gc-solid flex h-full items-center gap-3 rounded-[20px] p-4 transition hover:bg-[var(--gc-l3)]"
            >
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.06]">
                    {item.image && !broken ? (
                        <img
                            src={thumb(item.image, 640)}
                            alt=""
                            loading="lazy"
                            onError={() => setBroken(true)}
                            className="size-full object-cover"
                        />
                    ) : (
                        <Icon aria-hidden className="size-5 text-white/45" />
                    )}
                </span>
                <span className="min-w-0">
                    <span className="block truncate text-[15.5px] font-bold text-white">
                        {item.title}
                    </span>
                    {item.text && (
                        <span className="block truncate text-sm text-white/60">
                            {item.text}
                        </span>
                    )}
                </span>
            </Link>
        </li>
    );
}

/** Каталог серверів, сімей, кланів або добірка (жанр, мова, сервер, гра) для гостя й пошуковика. */
export default function PublicDirectory({
    directory: d,
}: {
    directory: Directory;
}) {
    const pageHref = (n: number) => (n > 1 ? `${d.path}?page=${n}` : d.path);

    return (
        <>
            <Head
                title={
                    d.page > 1
                        ? `${d.title}, ${tr('сторінка')} ${d.page}`
                        : d.title
                }
            />
            <div className="mx-auto w-full max-w-5xl space-y-4 px-1 py-4">
                <Crumbs items={d.crumbs.slice(1)} />
                <header>
                    <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
                        {tr(d.title)}
                    </h1>
                    {d.items.length > 0 && (
                        <p className="mt-2 max-w-2xl text-sm text-white/65">
                            {d.lead}
                        </p>
                    )}
                </header>

                {d.items.length > 0 ? (
                    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {d.items.map((item) => (
                            <Card key={item.href} item={item} kind={d.kind} />
                        ))}
                    </ul>
                ) : (
                    <EmptyState
                        icon={ICONS[d.kind]}
                        title={tr('Тут поки порожньо')}
                        text={tr(
                            'Щойно з’являться перші записи, ви побачите їх тут.',
                        )}
                    />
                )}

                {d.pages > 1 && (
                    <nav
                        aria-label={tr('Сторінки')}
                        className="flex items-center justify-center gap-3 text-sm text-white/65"
                    >
                        {d.page > 1 && (
                            <Link
                                href={pageHref(d.page - 1)}
                                aria-label={tr('Попередня сторінка')}
                                className="gc-solid grid size-11 place-items-center rounded-xl"
                            >
                                <ChevronLeft className="size-5" />
                            </Link>
                        )}
                        <span>
                            {d.page} {tr('з')} {d.pages}
                        </span>
                        {d.page < d.pages && (
                            <Link
                                href={pageHref(d.page + 1)}
                                aria-label={tr('Наступна сторінка')}
                                className="gc-solid grid size-11 place-items-center rounded-xl"
                            >
                                <ChevronRight className="size-5" />
                            </Link>
                        )}
                    </nav>
                )}

                <CollectionLinks links={d.links} />
            </div>
        </>
    );
}
