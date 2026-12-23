import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router } from '@inertiajs/react';
import { Bot, Code2, Plus, Search, Sparkles, Users } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Pagination } from '@/components/gc/admin';
import { plural } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types/social';

type CatalogBot = {
    client_id: string;
    name: string;
    avatar: string | null;
    description: string | null;
    category: string | null;
    installs: number;
    commands: string[];
    builder: boolean;
    permissions: string;
};

type Props = {
    bots: Paginated<CatalogBot>;
    categories: Record<string, string>;
    filters: { q: string; category: string | null; sort: 'popular' | 'new' };
};

/** Каталог ботів: пошук, категорії, «Додати» — на сторінку встановлення. */
export default function BotCatalog({ bots, categories, filters }: Props) {
    const [q, setQ] = useState(filters.q);

    const go = (next: Partial<Props['filters']>) => {
        const params = { ...filters, q, ...next };
        router.get(
            '/bots',
            {
                ...(params.q ? { q: params.q } : {}),
                ...(params.category ? { category: params.category } : {}),
                ...(params.sort !== 'popular' ? { sort: params.sort } : {}),
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();
        go({ q });
    };

    const chip = (active: boolean) =>
        cn(
            'rounded-full px-3 py-1.5 text-sm transition',
            active
                ? 'bg-primary font-semibold text-white'
                : 'bg-white/[0.06] text-(color:--gc-text-secondary) hover:bg-white/[0.1] hover:text-(color:--gc-text-primary)',
        );

    return (
        <>
            <Head title={tr('Каталог ботів')} />
            <div className="mx-auto max-w-5xl space-y-5 py-4">
                <header className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h1 className="flex items-center gap-2 font-display text-3xl font-bold text-(color:--gc-text-primary)">
                            <Bot className="size-7 text-primary" />
                            {tr('Каталог ботів')}
                        </h1>
                        <p className="mt-1 max-w-xl text-sm text-(color:--gc-text-secondary)">
                            {tr(
                                'Модерація, міні-ігри, ролі й сповіщення для сім’ї, клану, гільдії чи спільноти. Додайте бота — і він працюватиме в чаті групи.',
                            )}
                        </p>
                    </div>
                    <Link
                        href="/developers#bots"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.07] px-3 py-2 text-sm font-medium text-(color:--gc-text-primary) hover:bg-white/[0.12]"
                    >
                        <Code2 className="size-4" />
                        {tr('Створити свого бота')}
                    </Link>
                </header>

                <form onSubmit={submit} className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-(color:--gc-text-secondary)" />
                    <input
                        type="search"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        maxLength={60}
                        placeholder={tr('Пошук: назва чи що вміє бот')}
                        aria-label={tr('Пошук ботів')}
                        className="gc-solid w-full rounded-xl py-3 pr-4 pl-10 text-sm text-(color:--gc-text-primary) outline-none placeholder:text-(color:--gc-text-secondary) focus:ring-2 focus:ring-primary/50"
                    />
                </form>

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                        <button
                            type="button"
                            className={chip(!filters.category)}
                            onClick={() => go({ category: null })}
                        >
                            {tr('Усі')}
                        </button>
                        {Object.entries(categories).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                className={chip(filters.category === key)}
                                onClick={() => go({ category: key })}
                            >
                                {tr(label)}
                            </button>
                        ))}
                    </div>
                    <div
                        className="flex gap-1 rounded-full bg-white/[0.04] p-1"
                        role="group"
                        aria-label={tr('Сортування')}
                    >
                        {(['popular', 'new'] as const).map((sort) => (
                            <button
                                key={sort}
                                type="button"
                                aria-pressed={filters.sort === sort}
                                onClick={() => go({ sort })}
                                className={cn(
                                    'rounded-full px-3 py-1 text-xs font-medium transition',
                                    filters.sort === sort
                                        ? 'bg-white/[0.12] text-(color:--gc-text-primary)'
                                        : 'text-(color:--gc-text-secondary) hover:text-(color:--gc-text-primary)',
                                )}
                            >
                                {sort === 'popular'
                                    ? tr('Популярні')
                                    : tr('Нові')}
                            </button>
                        ))}
                    </div>
                </div>

                {bots.data.length === 0 ? (
                    <div className="gc-solid rounded-2xl px-6 py-12 text-center">
                        <Bot className="mx-auto size-10 text-(color:--gc-text-secondary)" />
                        <p className="mt-3 font-semibold text-(color:--gc-text-primary)">
                            {filters.q || filters.category
                                ? tr('Нічого не знайшли')
                                : tr('У каталозі ще немає ботів')}
                        </p>
                        <p className="mt-1 text-sm text-(color:--gc-text-secondary)">
                            {filters.q || filters.category
                                ? tr('Спробуйте інше слово чи категорію.')
                                : tr(
                                      'Зберіть першого бота в конструкторі — це кілька хвилин.',
                                  )}
                        </p>
                    </div>
                ) : (
                    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {bots.data.map((bot) => (
                            <li
                                key={bot.client_id}
                                className="gc-solid flex flex-col gap-3 rounded-2xl p-4"
                            >
                                <div className="flex items-start gap-3">
                                    {bot.avatar ? (
                                        <img
                                            src={thumb(bot.avatar, 160)}
                                            alt=""
                                            className="size-12 rounded-xl object-cover"
                                        />
                                    ) : (
                                        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                                            <Bot className="size-6" />
                                        </span>
                                    )}
                                    <div className="min-w-0">
                                        <p className="truncate font-semibold text-(color:--gc-text-primary)">
                                            {bot.name}
                                        </p>
                                        <p className="flex flex-wrap items-center gap-x-2 text-xs text-(color:--gc-text-secondary)">
                                            {bot.category &&
                                                categories[bot.category] && (
                                                    <span>
                                                        {tr(
                                                            categories[
                                                                bot.category
                                                            ],
                                                        )}
                                                    </span>
                                                )}
                                            <span className="inline-flex items-center gap-1">
                                                <Users className="size-3" />
                                                {bot.installs}{' '}
                                                {plural(bot.installs, [
                                                    tr('група'),
                                                    tr('групи'),
                                                    tr('груп'),
                                                ])}
                                            </span>
                                            {bot.builder && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Sparkles className="size-3" />
                                                    {tr('конструктор')}
                                                </span>
                                            )}
                                        </p>
                                    </div>
                                </div>
                                <p className="line-clamp-3 flex-1 text-sm text-(color:--gc-text-secondary)">
                                    {formatText(bot.description)}
                                </p>
                                {bot.commands.length > 0 && (
                                    <p className="truncate text-xs text-sky-400">
                                        {bot.commands
                                            .map((c) => `/${c}`)
                                            .join('  ')}
                                    </p>
                                )}
                                <Link
                                    href={`/bots/${bot.client_id}/install?permissions=${bot.permissions}`}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary/90"
                                >
                                    <Plus className="size-4" />
                                    {tr('Додати')}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}

                <Pagination data={bots} />
            </div>
        </>
    );
}
