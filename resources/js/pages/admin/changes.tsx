import { Head, router } from '@inertiajs/react';
import { ArrowRight, History, RotateCcw, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader, Pagination } from '@/components/gc/admin';
import { EmptyState } from '@/components/gc/widget';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Paginated } from '@/types';

type Kind = 'setting' | 'module' | 'maintenance' | 'plugin' | 'rollout';
type Value = string | number | boolean | null;

type Change = {
    id: number;
    kind: Kind;
    title: string;
    by: string | null;
    at: string;
    old: Value;
    new: Value;
    current: Value;
    stale: boolean;
    can_revert: boolean;
    is_revert: boolean;
    reverted: boolean;
};

const kinds: Record<Kind, string> = {
    setting: tr('Налаштування'),
    module: tr('Модуль'),
    maintenance: tr('Техроботи'),
    plugin: tr('Плагін'),
    rollout: tr('Скільком людям'),
};

function shown(kind: Kind, value: Value): string {
    if (kind === 'rollout') return `${value}%`;
    if (typeof value === 'boolean')
        return value ? tr('Увімкнено') : tr('Вимкнено');
    if (value === null || value === '')
        return kind === 'maintenance' ? tr('Працює') : tr('порожньо');

    return String(value);
}

/** Адмінка → Журнал змін: «було → стало» й «Повернути». */
export default function Changes({
    kind,
    changes,
}: {
    kind: Kind | null;
    changes: Paginated<Change>;
}) {
    const [asking, setAsking] = useState<Change | null>(null);
    const [busy, setBusy] = useState(false);
    const revert = (change: Change) => {
        setBusy(true);
        api<{ message: string }>('POST', `/admin/changes/${change.id}/revert`, {
            force: change.stale,
        })
            .then(({ message }) => {
                toast.success(tr(message));
                setAsking(null);
                // Модуль чи плагін міг змінити й саме меню.
                router.reload();
            })
            .catch((e: unknown) =>
                toast.error(
                    e instanceof Error
                        ? e.message
                        : tr('Не вдалося. Спробуйте ще раз.'),
                ),
            )
            .finally(() => setBusy(false));
    };

    return (
        <>
            <Head title={tr('Журнал змін — Адмін-панель')} />
            <PageHeader
                title={tr('Журнал змін')}
                description={tr(
                    'Хто й коли міняв налаштування, модулі та плагіни. Помилкову зміну можна повернути. Ключів і паролів тут немає.',
                )}
            />
            <div className="gc-solid-2 mb-4 flex w-fit max-w-full flex-wrap rounded-xl p-1 text-sm">
                {[null, ...(Object.keys(kinds) as Kind[])].map((key) => (
                    <button
                        key={key ?? 'all'}
                        type="button"
                        aria-pressed={kind === key}
                        onClick={() =>
                            router.get(
                                '/admin/changes',
                                key ? { kind: key } : {},
                                { preserveScroll: true },
                            )
                        }
                        className={cn(
                            'min-h-9 rounded-lg px-3 py-1.5 font-medium transition',
                            kind === key
                                ? 'gc-on'
                                : 'text-(--gc-text-2) hover:text-(--gc-text)',
                        )}
                    >
                        {key ? kinds[key] : tr('Усі')}
                    </button>
                ))}
            </div>
            {changes.data.length === 0 ? (
                <EmptyState
                    icon={History}
                    title={tr('Змін ще немає')}
                    text={tr(
                        'Журнал почався з цього оновлення: раніші зміни сюди не потрапили.',
                    )}
                />
            ) : (
                <ul className="gc-solid divide-y divide-[var(--gc-hairline)] rounded-2xl px-4">
                    {changes.data.map((change) => (
                        <li
                            key={change.id}
                            className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5"
                        >
                            <div className="min-w-0 flex-1 basis-64">
                                <p className="text-sm font-semibold text-(--gc-text)">
                                    {tr(change.title)}
                                </p>
                                <FromTo change={change} to={change.new} />
                                <p className="mt-1 text-xs text-(--gc-text-2)">
                                    {[
                                        kinds[change.kind],
                                        change.by ?? tr('Акаунт видалено'),
                                        timeAgo(change.at),
                                        change.is_revert && tr('повернення'),
                                        change.reverted && tr('вже повертали'),
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            </div>
                            {change.can_revert && (
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setAsking(change)}
                                >
                                    <RotateCcw />
                                    {tr('Повернути')}
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            <Pagination data={changes} />
            <Dialog
                open={asking !== null}
                onOpenChange={(open) => !open && setAsking(null)}
            >
                {asking && (
                    <DialogContent className="sm:max-w-md">
                        <DialogTitle>{tr('Повернути, як було?')}</DialogTitle>
                        <DialogDescription>
                            {tr(asking.title)}
                        </DialogDescription>
                        <FromTo
                            change={{ ...asking, old: asking.current }}
                            to={asking.old}
                        />
                        {asking.stale && (
                            <p className="flex gap-2 text-sm text-(--gc-text)">
                                <TriangleAlert
                                    aria-hidden
                                    className="mt-0.5 size-4 shrink-0 text-amber-500"
                                />
                                {tr(
                                    'Після цього запису значення змінили ще раз. Повернення прибере й ту зміну.',
                                )}
                            </p>
                        )}
                        <DialogFooter>
                            <Button
                                variant="secondary"
                                onClick={() => setAsking(null)}
                            >
                                {tr('Скасувати')}
                            </Button>
                            <Button
                                disabled={busy}
                                onClick={() => revert(asking)}
                            >
                                {tr('Повернути')}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>
        </>
    );
}

function FromTo({ change, to }: { change: Change; to: Value }) {
    return (
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] break-words text-(--gc-text-2)">
            <span className="line-clamp-3 min-w-0">
                {shown(change.kind, change.old)}
            </span>
            <ArrowRight
                className="size-3.5 shrink-0"
                aria-label={tr('стало')}
            />
            <span className="line-clamp-3 min-w-0 text-(--gc-text)">
                {shown(change.kind, to)}
            </span>
        </p>
    );
}
