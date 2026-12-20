import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router } from '@inertiajs/react';
import { BadgeCheck, Check, ExternalLink, Undo2, X } from 'lucide-react';
import { PageHeader, Pagination, Pill } from '@/components/gc/admin';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';

type Status = 'pending' | 'approved' | 'rejected' | 'revoked';

type Item = {
    id: number;
    kind: string;
    kind_label: string;
    status: Status;
    note: string | null;
    link: string | null;
    review_note: string | null;
    created_at: string | null;
    user: { id: number; name: string; username: string } | null;
    subject: {
        type: 'family' | 'clan' | 'guild';
        id: number;
        name: string;
        tag: string | null;
        url: string;
        verified: boolean;
    } | null;
};

type Props = {
    status: Status;
    items: Paginated<Item>;
    counts: Partial<Record<Status, number>>;
};

const TABS: { id: Status; label: string }[] = [
    { id: 'pending', label: 'На розгляді' },
    { id: 'approved', label: 'Видано' },
    { id: 'rejected', label: 'Відхилено' },
    { id: 'revoked', label: 'Знято' },
];

const TYPE_LABEL = { family: 'Сім’я', clan: 'Клан', guild: 'Гільдія' };

export default function AdminCommunityVerifications({
    status,
    items,
    counts,
}: Props) {
    const reject = (item: Item) => {
        const note = prompt(
            tr('Чому відхиляємо? Власник побачить це в сповіщенні.'),
        );
        if (!note) return;
        router.post(
            `/admin/community-verifications/${item.id}/reject`,
            { note },
            { preserveScroll: true },
        );
    };

    const revoke = (item: Item) => {
        if (!item.subject) return;
        const note = prompt(tr('Чому знімаємо значок?'));
        if (!note) return;
        router.post(
            `/admin/community-verifications/${item.subject.type}/${item.subject.id}/revoke`,
            { note },
            { preserveScroll: true },
        );
    };

    return (
        <>
            <Head title={tr('Верифікація спільнот — Адмін-панель')} />
            <PageHeader
                title={tr('Верифікація спільнот')}
                description={tr(
                    'Сім’ї, клани й гільдії працюють одразу — тут лише заявки на значок',
                )}
            />

            <div className="mb-3.5 flex flex-wrap gap-1.5">
                {TABS.map((tab) => (
                    <Link
                        key={tab.id}
                        href={`/admin/community-verifications?status=${tab.id}`}
                        preserveScroll
                        className={cn(
                            'inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-medium',
                            status === tab.id
                                ? 'bg-indigo-500 text-white'
                                : 'bg-white/[0.05] text-white/70 hover:bg-white/[0.09]',
                        )}
                    >
                        {tr(tab.label)}
                        <span className="tabular-nums opacity-70">
                            {counts[tab.id] ?? 0}
                        </span>
                    </Link>
                ))}
            </div>

            {items.data.length === 0 ? (
                <p className="rounded-2xl border border-white/[0.08] px-4 py-10 text-center text-sm text-white/50">
                    {tr('Заявок немає.')}
                </p>
            ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                    {items.data.map((item) => (
                        <article
                            key={item.id}
                            className="rounded-[20px] border border-white/[0.08] bg-[#13161D] p-4"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-xs text-white/45">
                                        {item.subject
                                            ? tr(TYPE_LABEL[item.subject.type])
                                            : tr('Спільноту видалено')}
                                        {item.created_at &&
                                            ` · ${timeAgo(item.created_at)}`}
                                    </p>
                                    {item.subject && (
                                        <a
                                            href={item.subject.url}
                                            className="mt-0.5 flex items-center gap-1.5 truncate font-semibold text-white hover:underline"
                                        >
                                            {item.subject.tag &&
                                                `[${item.subject.tag}] `}
                                            {item.subject.name}
                                            {item.subject.verified && (
                                                <BadgeCheck className="size-4 shrink-0 text-indigo-400" />
                                            )}
                                        </a>
                                    )}
                                    {item.user && (
                                        <p className="mt-0.5 text-xs text-white/55">
                                            {tr('Власник')}: @
                                            {item.user.username}
                                        </p>
                                    )}
                                </div>
                                <Pill tone="violet">{tr(item.kind_label)}</Pill>
                            </div>
                            {item.note && (
                                <p className="mt-3 text-sm whitespace-pre-line text-white/75">
                                    {formatText(item.note)}
                                </p>
                            )}
                            {item.link && (
                                <a
                                    href={item.link}
                                    target="_blank"
                                    rel="noopener noreferrer nofollow"
                                    className="mt-2 inline-flex max-w-full items-center gap-1.5 truncate text-sm text-indigo-300 hover:underline"
                                >
                                    <ExternalLink className="size-3.5 shrink-0" />
                                    {item.link}
                                </a>
                            )}
                            {item.review_note && (
                                <p className="mt-2 text-xs text-white/50">
                                    {tr('Рішення:')} {item.review_note}
                                </p>
                            )}
                            <div className="mt-3 flex flex-wrap justify-end gap-1.5 border-t border-white/[0.06] pt-3">
                                {item.status === 'pending' && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => reject(item)}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-rose-400 hover:bg-rose-500/10"
                                        >
                                            <X className="size-4" />
                                            {tr('Відхилити')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                router.post(
                                                    `/admin/community-verifications/${item.id}/approve`,
                                                    {},
                                                    { preserveScroll: true },
                                                )
                                            }
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-500 px-3 text-sm font-medium text-white hover:bg-indigo-400"
                                        >
                                            <Check className="size-4" />
                                            {tr('Видати значок')}
                                        </button>
                                    </>
                                )}
                                {item.status === 'approved' &&
                                    item.subject?.verified && (
                                        <button
                                            type="button"
                                            onClick={() => revoke(item)}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-rose-400 hover:bg-rose-500/10"
                                        >
                                            <Undo2 className="size-4" />
                                            {tr('Зняти значок')}
                                        </button>
                                    )}
                            </div>
                        </article>
                    ))}
                </div>
            )}

            <Pagination data={items} />
        </>
    );
}
