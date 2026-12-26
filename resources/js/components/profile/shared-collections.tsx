import { BookOpen, Link2, Newspaper, Plus, Trash2, Video } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';

type Item = {
    id: number;
    kind: 'guide' | 'video' | 'link' | 'post';
    topic: string | null;
    title: string;
    url: string | null;
    post_id: number | null;
    by: { id: number; name: string } | null;
};
type Collection = {
    id: number;
    title: string;
    topics: string[];
    items: Item[];
};

const KIND = {
    guide: { icon: BookOpen, label: 'Гайд' },
    video: { icon: Video, label: 'Відео' },
    link: { icon: Link2, label: 'Посилання' },
    post: { icon: Newspaper, label: 'Запис' },
} as const;

/** Спільні добірки паті, клану чи сім’ї: дошка закладок за темами. Бачать лише учасники. */
export function SharedCollectionsPanel({
    scope,
    id,
}: {
    scope: 'party' | 'clan' | 'family';
    id: number;
}) {
    const on = usePlugin('shared_collections');
    const [list, setList] = useState<Collection[] | null>(null);
    const [active, setActive] = useState<number | null>(null);
    const [topic, setTopic] = useState<string | null>(null);
    const [newTitle, setNewTitle] = useState('');
    const [form, setForm] = useState({
        kind: 'link' as Item['kind'],
        title: '',
        url: '',
        topic: '',
    });

    useEffect(() => {
        if (!on) return;
        api<{ collections: Collection[] }>(
            'GET',
            `/shared-collections/${scope}/${id}`,
        ).then(
            (r) => {
                setList(r.collections);
                setActive(r.collections[0]?.id ?? null);
            },
            () => setList(null),
        );
    }, [on, scope, id]);

    const current = useMemo(
        () => list?.find((c) => c.id === active) ?? null,
        [list, active],
    );
    if (!on || list === null) return null;

    const replace = (c: Collection) =>
        setList((l) => (l ?? []).map((x) => (x.id === c.id ? c : x)));

    const create = async () => {
        if (newTitle.trim().length < 2) return;
        const r = await api<{ collection: Collection }>(
            'POST',
            '/shared-collections',
            { scope, scope_id: id, title: newTitle },
        );
        setList((l) => [r.collection, ...(l ?? [])]);
        setActive(r.collection.id);
        setNewTitle('');
    };
    const add = async () => {
        if (!current) return;
        try {
            const r = await api<{ collection: Collection }>(
                'POST',
                `/shared-collections/${current.id}/items`,
                {
                    kind: form.kind,
                    title: form.title,
                    url: form.url || null,
                    topic: form.topic || null,
                },
            );
            replace(r.collection);
            setForm((f) => ({ ...f, title: '', url: '' }));
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        }
    };
    const remove = async (item: Item) => {
        if (!current) return;
        await api('DELETE', `/shared-collections/items/${item.id}`);
        replace({
            ...current,
            items: current.items.filter((i) => i.id !== item.id),
        });
    };

    const items = (current?.items ?? []).filter(
        (i) => topic === null || i.topic === topic,
    );

    return (
        <section className="gc-solid space-y-3 rounded-2xl p-4 ring-1 ring-white/[0.05]">
            <header className="flex flex-wrap items-center gap-2">
                <h2 className="mr-auto text-sm font-semibold text-white">
                    {tr('Спільні добірки')}
                </h2>
                <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void create();
                    }}
                >
                    <input
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        maxLength={80}
                        placeholder={tr('Нова дошка…')}
                        aria-label={tr('Назва добірки')}
                        className="h-8 w-36 rounded-lg bg-white/[0.05] px-2.5 text-xs text-white placeholder:text-white/35"
                    />
                    <button
                        type="submit"
                        aria-label={tr('Створити добірку')}
                        className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
                    >
                        <Plus className="size-4" />
                    </button>
                </form>
            </header>
            {list.length === 0 ? (
                <p className="text-xs text-white/50">
                    {tr(
                        'Збирайте разом гайди, відео, посилання й записи — за темами.',
                    )}
                </p>
            ) : (
                <>
                    <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
                        {list.map((c) => (
                            <button
                                key={c.id}
                                type="button"
                                onClick={() => {
                                    setActive(c.id);
                                    setTopic(null);
                                }}
                                className={cn(
                                    'shrink-0 rounded-lg px-3 py-1.5 text-xs',
                                    c.id === active
                                        ? 'gc-on'
                                        : 'bg-white/[0.04] text-white/60',
                                )}
                            >
                                {c.title}
                            </button>
                        ))}
                    </div>
                    {current && current.topics.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                            {[null, ...current.topics].map((t) => (
                                <button
                                    key={t ?? 'all'}
                                    type="button"
                                    onClick={() => setTopic(t)}
                                    className={cn(
                                        'rounded-full px-2.5 py-0.5 text-[11px]',
                                        topic === t
                                            ? 'gc-on'
                                            : 'bg-white/[0.05] text-white/60',
                                    )}
                                >
                                    {t ?? tr('Усі теми')}
                                </button>
                            ))}
                        </div>
                    )}
                    <ul className="space-y-1.5">
                        {items.map((item) => {
                            const Icon = KIND[item.kind].icon;
                            const href =
                                item.kind === 'post' && item.post_id
                                    ? `/posts/${item.post_id}`
                                    : item.url;

                            return (
                                <li
                                    key={item.id}
                                    className="group flex items-center gap-2.5 rounded-lg bg-white/[0.03] px-2.5 py-2"
                                >
                                    <Icon className="size-4 shrink-0 text-white/45" />
                                    <a
                                        href={href ?? undefined}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="min-w-0 flex-1 truncate text-sm text-white hover:underline"
                                    >
                                        {item.title}
                                    </a>
                                    {item.topic && (
                                        <span className="shrink-0 text-[11px] text-white/40">
                                            {item.topic}
                                        </span>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => void remove(item)}
                                        aria-label={tr('Прибрати')}
                                        className="shrink-0 text-white/30 opacity-0 group-hover:opacity-100 hover:text-white focus:opacity-100"
                                    >
                                        <Trash2 className="size-3.5" />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    {current && (
                        <form
                            className="grid gap-1.5 sm:grid-cols-[auto_1fr_1fr_8rem_auto]"
                            onSubmit={(e) => {
                                e.preventDefault();
                                void add();
                            }}
                        >
                            <select
                                value={form.kind}
                                onChange={(e) =>
                                    setForm((f) => ({
                                        ...f,
                                        kind: e.target.value as Item['kind'],
                                    }))
                                }
                                aria-label={tr('Тип')}
                                className="h-8 rounded-lg bg-white/[0.05] px-2 text-xs text-white"
                            >
                                {(['guide', 'video', 'link'] as const).map(
                                    (k) => (
                                        <option key={k} value={k}>
                                            {tr(KIND[k].label)}
                                        </option>
                                    ),
                                )}
                            </select>
                            <input
                                value={form.title}
                                onChange={(e) =>
                                    setForm((f) => ({
                                        ...f,
                                        title: e.target.value,
                                    }))
                                }
                                maxLength={160}
                                placeholder={tr('Назва')}
                                aria-label={tr('Назва')}
                                className="h-8 rounded-lg bg-white/[0.05] px-2.5 text-xs text-white placeholder:text-white/35"
                            />
                            <input
                                value={form.url}
                                onChange={(e) =>
                                    setForm((f) => ({
                                        ...f,
                                        url: e.target.value,
                                    }))
                                }
                                type="url"
                                placeholder="https://"
                                aria-label={tr('Посилання')}
                                className="h-8 rounded-lg bg-white/[0.05] px-2.5 text-xs text-white placeholder:text-white/35"
                            />
                            <input
                                value={form.topic}
                                onChange={(e) =>
                                    setForm((f) => ({
                                        ...f,
                                        topic: e.target.value,
                                    }))
                                }
                                maxLength={40}
                                placeholder={tr('Тема')}
                                aria-label={tr('Тема')}
                                className="h-8 rounded-lg bg-white/[0.05] px-2.5 text-xs text-white placeholder:text-white/35"
                            />
                            <button
                                type="submit"
                                disabled={
                                    form.title.trim().length < 2 || !form.url
                                }
                                className="h-8 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-40"
                            >
                                {tr('Додати')}
                            </button>
                        </form>
                    )}
                </>
            )}
        </section>
    );
}
