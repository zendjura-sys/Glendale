import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router } from '@inertiajs/react';
import { Check, ExternalLink, Pencil, Plus, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { PageHeader, Pagination, Pill } from '@/components/gc/admin';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';

type Status = 'pending' | 'active' | 'rejected' | 'revoked';

type Program = { key: string; label: string; hint: string; scopes: string[] };

type Item = {
    id: number;
    program: string;
    program_label: string;
    status: Status;
    working: boolean;
    note: string | null;
    link: string | null;
    until: string | null;
    review_note: string | null;
    created_at: string | null;
    reviewer: string | null;
    user: { id: number; name: string; username: string } | null;
};

type Props = {
    status: Status;
    items: Paginated<Item>;
    counts: Partial<Record<Status, number>>;
    programs: Program[];
};

const TABS: { id: Status; label: string }[] = [
    { id: 'pending', label: 'Заявки' },
    { id: 'active', label: tr('Діють') },
    { id: 'rejected', label: 'Відхилено' },
    { id: 'revoked', label: 'Завершено' },
];

const field =
    'h-10 w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 text-sm text-white outline-none focus:border-indigo-400';

/** Форма рішення: програма, строк (порожньо — без строку), коментар. */
function Decision({
    programs,
    initial,
    withUser,
    submit,
    cancel,
    label,
}: {
    programs: Program[];
    initial?: { program: string; until: string | null };
    withUser?: boolean;
    submit: (data: Record<string, string>) => void;
    cancel: () => void;
    label: string;
}) {
    const [username, setUsername] = useState('');
    const [program, setProgram] = useState(
        initial?.program ?? programs[0]?.key ?? '',
    );
    const [until, setUntil] = useState(initial?.until?.slice(0, 10) ?? '');
    const [note, setNote] = useState('');
    const hint = programs.find((p) => p.key === program);

    return (
        <div className="mt-3 grid gap-2 rounded-2xl border border-indigo-400/20 bg-indigo-500/[0.06] p-3">
            {withUser && (
                <input
                    className={field}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={tr('Нік людини, напр. @nick')}
                />
            )}
            <select
                aria-label={tr('Програма')}
                className={field}
                value={program}
                onChange={(e) => setProgram(e.target.value)}
            >
                {programs.map((p) => (
                    <option key={p.key} value={p.key}>
                        {tr(p.label)}
                    </option>
                ))}
            </select>
            {hint && (
                <p className="text-xs text-white/55">
                    {tr(hint.hint)}{' '}
                    <span className="text-white/40">
                        ({hint.scopes.map((s) => tr(s)).join(' · ')})
                    </span>
                </p>
            )}
            <label className="grid gap-1 text-xs text-white/55">
                {tr('Діє до (порожньо — без строку)')}
                <input
                    type="date"
                    className={field}
                    value={until}
                    onChange={(e) => setUntil(e.target.value)}
                />
            </label>
            <input
                className={field}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr('Коментар для людини (необов’язково)')}
            />
            <div className="flex justify-end gap-1.5">
                <button
                    type="button"
                    onClick={cancel}
                    className="h-9 rounded-xl px-3 text-sm text-white/60 hover:bg-white/[0.06]"
                >
                    {tr('Скасувати')}
                </button>
                <button
                    type="button"
                    onClick={() =>
                        submit({
                            ...(withUser ? { username } : {}),
                            program,
                            until,
                            note,
                        })
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-500 px-3 text-sm font-medium text-white hover:bg-indigo-400"
                >
                    <Check className="size-4" />
                    {label}
                </button>
            </div>
        </div>
    );
}

export default function AdminPartners({
    status,
    items,
    counts,
    programs,
}: Props) {
    const [editing, setEditing] = useState<number | null>(null);
    const [granting, setGranting] = useState(false);

    const ask = (item: Item, path: 'reject' | 'revoke') => {
        const note = prompt(
            path === 'reject'
                ? tr('Чому відхиляємо? Людина побачить це в сповіщенні.')
                : tr('Чому завершуємо програму?'),
        );
        if (!note) return;
        router.post(
            `/admin/partners/${item.id}/${path}`,
            { note },
            { preserveScroll: true },
        );
    };

    return (
        <>
            <Head title={tr('Партнерські програми — Адмін-панель')} />
            <PageHeader
                title={tr('Партнерські програми')}
                description={tr(
                    'Верифікація людей із привілеями: програма відкриває свої платні функції безкоштовно. Рішення можна змінити будь-коли.',
                )}
                actions={
                    <button
                        type="button"
                        onClick={() => setGranting((v) => !v)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-500 px-3 text-sm font-medium text-white hover:bg-indigo-400"
                    >
                        <Plus className="size-4" />
                        {tr('Видати напряму')}
                    </button>
                }
            />

            {granting && (
                <div className="mb-4 max-w-xl">
                    <Decision
                        programs={programs}
                        withUser
                        label={tr('Видати')}
                        cancel={() => setGranting(false)}
                        submit={(data) =>
                            router.post('/admin/partners', data, {
                                preserveScroll: true,
                                onSuccess: () => setGranting(false),
                            })
                        }
                    />
                </div>
            )}

            <div className="mb-3.5 flex flex-wrap gap-1.5">
                {TABS.map((tab) => (
                    <Link
                        key={tab.id}
                        href={`/admin/partners?status=${tab.id}`}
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
                    {tr('Тут поки порожньо.')}
                </p>
            ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                    {items.data.map((item) => (
                        <article
                            key={item.id}
                            className="rounded-[20px] border border-white/[0.08] bg-(--gc-l1) p-4"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-xs text-white/45">
                                        {item.created_at &&
                                            timeAgo(item.created_at)}
                                        {item.reviewer &&
                                            ` · ${tr('рішення')}: ${item.reviewer}`}
                                    </p>
                                    {item.user ? (
                                        <a
                                            href={`/@${item.user.username}`}
                                            className="mt-0.5 block truncate font-semibold text-white hover:underline"
                                        >
                                            {item.user.name}{' '}
                                            <span className="font-normal text-white/50">
                                                @{item.user.username}
                                            </span>
                                        </a>
                                    ) : (
                                        <p className="mt-0.5 text-white/50">
                                            {tr('Акаунт видалено')}
                                        </p>
                                    )}
                                    {item.until && (
                                        <p className="mt-0.5 text-xs text-white/55">
                                            {tr('Діє до {date}', {
                                                date: new Date(
                                                    item.until,
                                                ).toLocaleDateString('uk-UA'),
                                            })}
                                        </p>
                                    )}
                                </div>
                                <Pill tone={item.working ? 'green' : 'violet'}>
                                    {tr(item.program_label)}
                                </Pill>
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
                                    {tr('Коментар:')} {item.review_note}
                                </p>
                            )}
                            {editing === item.id ? (
                                <Decision
                                    programs={programs}
                                    initial={{
                                        program: item.program,
                                        until: item.until,
                                    }}
                                    label={
                                        item.status === 'active'
                                            ? tr('Зберегти')
                                            : tr('Підключити')
                                    }
                                    cancel={() => setEditing(null)}
                                    submit={(data) =>
                                        router.patch(
                                            `/admin/partners/${item.id}`,
                                            data,
                                            {
                                                preserveScroll: true,
                                                onSuccess: () =>
                                                    setEditing(null),
                                            },
                                        )
                                    }
                                />
                            ) : (
                                <div className="mt-3 flex flex-wrap justify-end gap-1.5 border-t border-white/[0.06] pt-3">
                                    {item.status === 'pending' && (
                                        <button
                                            type="button"
                                            onClick={() => ask(item, 'reject')}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-rose-400 hover:bg-rose-500/10"
                                        >
                                            <X className="size-4" />
                                            {tr('Відхилити')}
                                        </button>
                                    )}
                                    {item.status === 'active' && (
                                        <button
                                            type="button"
                                            onClick={() => ask(item, 'revoke')}
                                            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm text-rose-400 hover:bg-rose-500/10"
                                        >
                                            <Undo2 className="size-4" />
                                            {tr('Завершити')}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setEditing(item.id)}
                                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-indigo-500 px-3 text-sm font-medium text-white hover:bg-indigo-400"
                                    >
                                        {item.status === 'active' ? (
                                            <Pencil className="size-4" />
                                        ) : (
                                            <Check className="size-4" />
                                        )}
                                        {item.status === 'active'
                                            ? tr('Змінити')
                                            : tr('Підключити')}
                                    </button>
                                </div>
                            )}
                        </article>
                    ))}
                </div>
            )}

            <Pagination data={items} />
        </>
    );
}
