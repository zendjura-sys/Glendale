import { Head, Link, router } from '@inertiajs/react';
import {
    Flag,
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
    reports: {
        id: number;
        reason: string;
        note: string | null;
        user: string | null;
        at: string | null;
    }[];
    reports_open: number;
};

/** Адмінка → Застосунки розробників: хто створив, скільки людей підключили, блокування (у журналі). */
export default function DeveloperApps({
    apps,
    default_limit,
    reported,
}: {
    apps: Paginated<Item>;
    default_limit: number;
    reported: number;
}) {
    const resolve = (app: Item) => {
        const restore = confirm(
            tr(
                'Закрити скарги на «{name}». Якщо бота сховала автоматика — повернути його в каталог?',
                { name: app.name },
            ),
        );
        router.post(
            `/admin/developer-apps/${app.id}/bot-reports/resolve`,
            { restore },
            { preserveScroll: true },
        );
    };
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
            {reported > 0 && (
                <p className="mb-3 flex items-center gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-300 ring-1 ring-red-500/25">
                    <Flag className="size-4" />
                    {tr('Ботів зі скаргами: {n}', { n: reported })}
                </p>
            )}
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
                            <div className="min-w-0 grow basis-52">
                                <p className="text-sm font-semibold text-white">
                                    {app.name}
                                    <span className="block font-mono text-xs font-normal break-all text-white/40 sm:ml-2 sm:inline">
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
                                {app.reports_open > 0 && (
                                    <div className="mt-2 space-y-1 rounded-xl bg-red-500/[0.07] p-2.5 ring-1 ring-red-500/20">
                                        <p className="flex items-center gap-1.5 text-xs font-semibold text-red-300">
                                            <Flag className="size-3.5" />
                                            {tr('Скарг: {n}', {
                                                n: app.reports_open,
                                            })}
                                            <button
                                                type="button"
                                                onClick={() => resolve(app)}
                                                className="ml-auto rounded-lg px-2 py-0.5 text-xs font-medium text-white/80 hover:bg-white/[0.08]"
                                            >
                                                {tr('Закрити скарги')}
                                            </button>
                                        </p>
                                        {app.reports.map((r) => (
                                            <p
                                                key={r.id}
                                                className="text-xs text-white/70"
                                            >
                                                <span className="font-medium text-white/85">
                                                    {tr(r.reason)}
                                                </span>
                                                {r.note ? ` — ${r.note}` : ''}
                                                <span className="text-white/40">
                                                    {' · @'}
                                                    {r.user}
                                                    {r.at
                                                        ? ` · ${timeAgo(r.at)}`
                                                        : ''}
                                                </span>
                                            </p>
                                        ))}
                                    </div>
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
