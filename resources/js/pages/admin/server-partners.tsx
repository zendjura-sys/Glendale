import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router } from '@inertiajs/react';
import { Check, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { PageHeader, Pagination, Pill } from '@/components/gc/admin';
import { ServerIcon } from '@/components/servers/server-icon';
import { Button } from '@/components/ui/button';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';

type Status = 'pending' | 'active' | 'rejected' | 'revoked' | 'withdrawn';
type Action = 'approve' | 'reject' | 'revoke';

type Item = {
    id: number;
    status: Status;
    message: string;
    review_note: string | null;
    created_at: string;
    history: { at: string; action: string; by: string; note: string | null }[];
    server: {
        name: string;
        slug: string;
        icon: string | null;
        players_online: number | null;
        verified: boolean;
        same_owner: boolean;
    } | null;
    user: { name: string; username: string } | null;
};

const tabs = (): { id: Status; label: string }[] => [
    { id: 'pending', label: tr('Заявки') },
    { id: 'active', label: tr('Партнери') },
    { id: 'rejected', label: tr('Відхилено') },
    { id: 'revoked', label: tr('Завершено') },
    { id: 'withdrawn', label: tr('Відкликав власник') },
];

const actionLabel = (action: string) =>
    ({
        requested: tr('Подано заявку'),
        approved: tr('Підтверджено'),
        rejected: tr('Відхилено'),
        revoked: tr('Завершено'),
        withdrawn: tr('Відкликав власник'),
    })[action] ?? action;

export default function AdminServerPartners({
    status,
    items,
    counts,
}: {
    status: Status;
    items: Paginated<Item>;
    counts: Partial<Record<Status, number>>;
}) {
    return (
        <>
            <Head title={tr('Сервери-партнери, адмін-панель')} />
            <PageHeader
                title={tr('Сервери-партнери')}
                description={tr(
                    'Безкоштовне партнерство власників підтверджених серверів. Воно не пов’язане з платним просуванням і не змінює місце в каталозі.',
                )}
            />
            <div className="mb-3.5 flex flex-wrap gap-1.5">
                {tabs().map((tab) => (
                    <Link
                        key={tab.id}
                        href={`/admin/server-partners?status=${tab.id}`}
                        preserveScroll
                        className={cn(
                            'inline-flex h-9 items-center gap-2 rounded-xl px-3.5 text-sm font-medium',
                            status === tab.id
                                ? 'bg-[var(--gc-accent-strong)] text-[#fff]'
                                : 'gc-solid-2 text-white/70 hover:text-white',
                        )}
                    >
                        {tab.label}
                        <span className="tabular-nums opacity-70">
                            {counts[tab.id] ?? 0}
                        </span>
                    </Link>
                ))}
            </div>
            {items.data.length === 0 ? (
                <p className="gc-solid rounded-[20px] px-4 py-10 text-center text-sm text-white/50">
                    {tr('Тут поки порожньо.')}
                </p>
            ) : (
                <div className="grid items-start gap-3 lg:grid-cols-2">
                    {items.data.map((item) => (
                        <Card key={item.id} item={item} />
                    ))}
                </div>
            )}
            <Pagination data={items} />
        </>
    );
}

function Card({ item }: { item: Item }) {
    const [action, setAction] = useState<Action | null>(null);
    const [note, setNote] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const { server, user } = item;

    const submit = () => {
        setBusy(true);
        setError(null);
        router.post(
            `/admin/server-partners/${item.id}/${action}`,
            { note },
            {
                preserveScroll: true,
                onError: (e) => setError(e.note ?? null),
                onSuccess: () => setAction(null),
                onFinish: () => setBusy(false),
            },
        );
    };

    return (
        <article className="gc-solid rounded-[20px] p-4">
            <div className="flex items-start gap-3">
                <ServerIcon
                    name={server?.name ?? '?'}
                    icon={server?.icon ?? null}
                    className="size-12 rounded-xl"
                />
                <div className="min-w-0 flex-1">
                    {server ? (
                        <a
                            href={`/servers/${server.slug}`}
                            className="font-semibold break-words text-white hover:underline"
                        >
                            {server.name}
                        </a>
                    ) : (
                        <p className="text-white/55">{tr('Сервер видалено')}</p>
                    )}
                    <p className="text-xs text-white/55">
                        {user && (
                            <a
                                href={`/@${user.username}`}
                                className="hover:underline"
                            >
                                @{user.username}
                            </a>
                        )}{' '}
                        · {timeAgo(item.created_at)}
                        {server?.players_online != null &&
                            ` · ${server.players_online} ${tr('онлайн')}`}
                    </p>
                </div>
                {server && !server.verified && (
                    <Pill tone="gold">{tr('Не підтверджено')}</Pill>
                )}
                {server && !server.same_owner && (
                    <Pill tone="gold">{tr('Інший власник')}</Pill>
                )}
            </div>
            <p className="mt-3 text-sm break-words whitespace-pre-line text-white/80">
                {formatText(item.message)}
            </p>
            <details className="mt-3 text-xs text-white/60">
                <summary className="cursor-pointer font-medium">
                    {tr('Журнал')} ({item.history.length})
                </summary>
                <ul className="mt-2 space-y-1.5">
                    {item.history.map((h) => (
                        <li key={`${h.at}-${h.action}`}>
                            <span className="text-white/80">
                                {actionLabel(h.action)}
                            </span>{' '}
                            · {h.by} · {timeAgo(h.at)}
                            {h.note && <span className="block">{h.note}</span>}
                        </li>
                    ))}
                </ul>
            </details>
            {action ? (
                <div className="mt-3 space-y-2 border-t border-white/[0.08] pt-3">
                    <label className="block text-sm text-white/70">
                        {action === 'approve'
                            ? tr('Коментар для власника (необов’язково)')
                            : tr('Причина, її побачить власник')}
                        <textarea
                            autoFocus
                            rows={2}
                            maxLength={500}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            className="input-glass mt-1.5 w-full rounded-control px-3 py-2 text-sm text-white"
                        />
                    </label>
                    {error && <p className="text-xs text-red-400">{error}</p>}
                    <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setAction(null)}>
                            {tr('Скасувати')}
                        </Button>
                        <Button
                            variant={
                                action === 'approve' ? 'default' : 'destructive'
                            }
                            disabled={
                                busy ||
                                (action !== 'approve' && note.trim().length < 3)
                            }
                            onClick={submit}
                        >
                            {action === 'approve'
                                ? tr('Підтвердити')
                                : action === 'reject'
                                  ? tr('Відхилити')
                                  : tr('Завершити')}
                        </Button>
                    </div>
                </div>
            ) : (
                (item.status === 'pending' || item.status === 'active') && (
                    <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-white/[0.08] pt-3">
                        {item.status === 'pending' ? (
                            <>
                                <Button
                                    variant="outline"
                                    onClick={() => setAction('reject')}
                                >
                                    <X className="size-4" /> {tr('Відхилити')}
                                </Button>
                                <Button onClick={() => setAction('approve')}>
                                    <Check className="size-4" />{' '}
                                    {tr('Підтвердити')}
                                </Button>
                            </>
                        ) : (
                            <Button
                                variant="outline"
                                onClick={() => setAction('revoke')}
                            >
                                <Undo2 className="size-4" />{' '}
                                {tr('Завершити партнерство')}
                            </Button>
                        )}
                    </div>
                )
            )}
        </article>
    );
}
