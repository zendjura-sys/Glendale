import { Head, Link, router } from '@inertiajs/react';
import {
    AppWindow,
    Ban,
    CheckCircle2,
    Gauge,
    LayoutGrid,
    Webhook,
} from 'lucide-react';
import { PageHeader, Pagination } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { Paginated } from '@/types';

type Item = {
    id: number;
    name: string;
    website: string | null;
    client_id: string;
    owner: { name: string; username: string };
    scopes: string[];
    users: number;
    last_used_at: string | null;
    blocked: boolean;
    blocked_reason: string | null;
    created_at: string | null;
    rate_limit: number | null;
    webhook: boolean;
    webhook_failed: number;
    bot_listed: boolean;
    bot_unlisted: boolean;
    bot_unlisted_reason: string | null;
};

/** Адмінка → Застосунки розробників: хто створив, скільки людей підключили, блокування (у журналі). */
export default function DeveloperApps({
    apps,
    default_limit,
}: {
    apps: Paginated<Item>;
    default_limit: number;
}) {
    const setLimit = (app: Item) => {
        const value = prompt(
            tr(
                'Запитів на хвилину для «{name}» (10–100000). Порожньо — звичайний ліміт {n}.',
                { name: app.name, n: default_limit },
            ),
            app.rate_limit ? String(app.rate_limit) : '',
        );
        if (value === null) return;
        router.put(
            `/admin/developer-apps/${app.id}/limit`,
            { rate_limit: value.trim() === '' ? null : Number(value) },
            { preserveScroll: true },
        );
    };
    const toggle = (app: Item) => {
        const reason = app.blocked
            ? null
            : prompt(tr('Причина блокування (побачить розробник)'));
        if (!app.blocked && reason === null) return;
        router.post(
            `/admin/developer-apps/${app.id}/block`,
            { blocked: !app.blocked, reason },
            { preserveScroll: true },
        );
    };

    const catalog = (app: Item) => {
        const reason = app.bot_unlisted
            ? null
            : prompt(
                  tr('Чому прибираємо з каталогу ботів (побачить розробник)'),
              );
        if (!app.bot_unlisted && reason === null) return;
        router.post(
            `/admin/developer-apps/${app.id}/bot-catalog`,
            { unlisted: !app.bot_unlisted, reason },
            { preserveScroll: true },
        );
    };

    return (
        <>
            <Head title={tr('Застосунки розробників — Адмін-панель')} />
            <PageHeader
                title={tr('Застосунки розробників')}
                description={tr(
                    'OAuth-застосунки й боти з /developers. Блокування одразу відкликає всі токени застосунку. Ліміт запитів можна змінити для кожного (у журналі).',
                )}
            />
            {apps.data.length === 0 ? (
                <EmptyState
                    icon={AppWindow}
                    title={tr('Застосунків ще немає')}
                />
            ) : (
                <ul className="gc-solid divide-y divide-white/[0.06] rounded-2xl">
                    {apps.data.map((app) => (
                        <li
                            key={app.id}
                            className="flex flex-wrap items-center gap-3 p-4"
                        >
                            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                                <AppWindow className="size-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-white">
                                    {app.name}
                                    <span className="ml-2 font-mono text-xs font-normal text-white/40">
                                        {app.client_id}
                                    </span>
                                </p>
                                <p className="text-xs text-white/50">
                                    <Link
                                        href={`/u/${app.owner.username}`}
                                        className="hover:underline"
                                    >
                                        {app.owner.name}
                                    </Link>
                                    {' · '}
                                    {tr('{n} людей', { n: app.users })}
                                    {app.last_used_at &&
                                        ` · ${tr('останній запит {t}', { t: timeAgo(app.last_used_at) })}`}
                                    {' · '}
                                    <span className="font-mono">
                                        {app.scopes.join(' ')}
                                    </span>
                                </p>
                                {(app.webhook || app.webhook_failed > 0) && (
                                    <p className="flex items-center gap-1 text-xs text-white/50">
                                        <Webhook className="size-3" />
                                        {tr('Вебхук')}
                                        {app.webhook_failed > 0 && (
                                            <span className="text-rose-300">
                                                {' · '}
                                                {tr('збоїв за добу: {n}', {
                                                    n: app.webhook_failed,
                                                })}
                                            </span>
                                        )}
                                    </p>
                                )}
                                {app.blocked && (
                                    <p className="text-xs text-rose-300">
                                        {tr('Заблоковано')}
                                        {app.blocked_reason
                                            ? `: ${app.blocked_reason}`
                                            : ''}
                                    </p>
                                )}
                                {app.bot_unlisted && (
                                    <p className="text-xs text-amber-300">
                                        {tr('Прибрано з каталогу ботів')}
                                        {app.bot_unlisted_reason
                                            ? `: ${app.bot_unlisted_reason}`
                                            : ''}
                                    </p>
                                )}
                            </div>
                            {(app.bot_listed || app.bot_unlisted) && (
                                <button
                                    type="button"
                                    onClick={() => catalog(app)}
                                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white/75 hover:bg-white/[0.06]"
                                >
                                    <LayoutGrid className="size-4 text-amber-300" />
                                    {app.bot_unlisted
                                        ? tr('Повернути в каталог')
                                        : tr('Прибрати з каталогу')}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setLimit(app)}
                                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white/75 hover:bg-white/[0.06]"
                            >
                                <Gauge className="size-4 text-primary" />
                                {tr('{n}/хв', {
                                    n: app.rate_limit ?? default_limit,
                                })}
                            </button>
                            <button
                                type="button"
                                onClick={() => toggle(app)}
                                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white/75 hover:bg-white/[0.06]"
                            >
                                {app.blocked ? (
                                    <CheckCircle2 className="size-4 text-emerald-300" />
                                ) : (
                                    <Ban className="size-4 text-rose-300" />
                                )}
                                {app.blocked
                                    ? tr('Розблокувати')
                                    : tr('Заблокувати')}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <Pagination data={apps} />
        </>
    );
}
