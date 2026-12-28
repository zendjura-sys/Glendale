import {
    ArrowLeft,
    CornerDownRight,
    Lock,
    LockOpen,
    MessageSquare,
    MessagesSquare,
    Pin,
    PinOff,
    Plus,
    Search,
    Send,
    Settings,
    Trash2,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { btnGhost, btnPrimary, Modal } from '@/components/families/ui';
import { formatText } from '@/components/gc/inline-format';
import { UserAvatar } from '@/components/gc/user-avatar';
import { EmptyState } from '@/components/gc/widget';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';
import type { ChannelCard } from './channel-dialog';

type Topic = {
    id: number;
    title: string;
    excerpt: string | null;
    body?: string | null;
    user: UserCard | null;
    is_pinned: boolean;
    is_locked: boolean;
    replies_count: number;
    created_at: string;
    active_at: string;
    can_moderate: boolean;
    can_delete: boolean;
};
type Reply = {
    id: number;
    body: string;
    user: UserCard | null;
    created_at: string;
    parent: { id: number; author: string | null; body: string } | null;
    can_delete: boolean;
};
type Paged<T> = { data: T[]; page: number; last: number; total: number };
type TopicPage = { topic: Topic; replies: Paged<Reply>; can_reply: boolean };

const fail = (e: unknown) =>
    void toast.error(
        e instanceof Error ? e.message : tr('Не вдалося. Спробуйте ще раз.'),
    );
const field =
    'input-glass h-10 w-full rounded-xl px-3 text-sm text-white placeholder:text-white/35 focus:outline-none';
const iconButton =
    'flex size-9 shrink-0 items-center justify-center rounded-xl text-white/60 transition hover:bg-[var(--gc-l3)] hover:text-white';

function topicFromUrl(): number | null {
    if (typeof window === 'undefined') return null;
    const id = Number(new URLSearchParams(window.location.search).get('topic'));

    return id > 0 ? id : null;
}

/** Форум-канал: список тем або відкрита тема з відповідями (адреса ?topic= — щоб ділитися). */
export function ForumChannel({
    channel,
    slug,
    onSettings,
}: {
    channel: ChannelCard;
    slug: string;
    onSettings?: () => void;
}) {
    const url = `/c/${slug}/channels/${channel.id}/topics`;
    const [open, setOpen] = useState<number | null>(topicFromUrl);
    const [topics, setTopics] = useState<Paged<Topic> | null>(null);
    const [canCreate, setCanCreate] = useState(false);
    const [sort, setSort] = useState<'active' | 'new'>('active');
    const [query, setQuery] = useState('');
    const [creating, setCreating] = useState(false);

    const request = useRef(0);
    const load = useCallback(
        (page = 1) => {
            // Відповідь на попередній пошук чи порядок не має затерти новішу.
            const mine = ++request.current;

            return api<{ topics: Paged<Topic>; can_create: boolean }>(
                'GET',
                `${url}?sort=${sort}&page=${page}&q=${encodeURIComponent(query.trim())}`,
            )
                .then((r) => {
                    if (mine !== request.current) return;
                    setCanCreate(r.can_create);
                    setTopics((old) =>
                        page > 1 && old
                            ? {
                                  ...r.topics,
                                  data: [...old.data, ...r.topics.data],
                              }
                            : r.topics,
                    );
                })
                .catch(fail);
        },
        [url, sort, query],
    );
    useEffect(() => {
        if (open !== null) return;
        const timer = setTimeout(() => void load(), query ? 250 : 0);

        return () => clearTimeout(timer);
    }, [load, open, query]);

    const go = (id: number | null) => {
        window.history.replaceState(
            window.history.state,
            '',
            id === null
                ? window.location.pathname
                : `${window.location.pathname}?topic=${id}`,
        );
        setOpen(id);
    };

    if (open !== null) {
        return (
            <TopicView
                key={open}
                url={`${url}/${open}`}
                onBack={() => go(null)}
            />
        );
    }

    return (
        <section className="flex min-h-0 flex-1 flex-col">
            <header className="flex items-center gap-3 px-4 py-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-sky-400">
                    <MessagesSquare className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <h1 className="truncate font-display text-lg font-semibold text-white">
                        {channel.name}
                    </h1>
                    <p className="truncate text-xs text-white/50">
                        {channel.topic ??
                            tr('Тем: {n}', { n: topics?.total ?? 0 })}
                    </p>
                </div>
                {onSettings && (
                    <button
                        type="button"
                        onClick={onSettings}
                        aria-label={tr('Налаштування каналу')}
                        title={tr('Налаштування каналу')}
                        className={iconButton}
                    >
                        <Settings className="size-[18px]" />
                    </button>
                )}
                {canCreate && (
                    <button
                        type="button"
                        onClick={() => setCreating(true)}
                        className={btnPrimary}
                    >
                        <Plus className="size-4" />
                        {tr('Нова тема')}
                    </button>
                )}
            </header>

            <div className="flex flex-wrap items-center gap-2 px-4 pb-3">
                <label className="relative min-w-40 flex-1">
                    <span className="sr-only">{tr('Пошук теми')}</span>
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/35" />
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        maxLength={80}
                        placeholder={tr('Пошук теми')}
                        className={cn(field, 'pl-9')}
                    />
                </label>
                <div className="gc-solid-2 flex rounded-xl p-1">
                    {(
                        [
                            ['active', tr('Активні')],
                            ['new', tr('Нові')],
                        ] as const
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={sort === key}
                            onClick={() => setSort(key)}
                            className={cn(
                                'h-8 rounded-lg px-3 text-xs font-medium transition',
                                sort === key
                                    ? 'bg-gc-indigo text-white'
                                    : 'text-white/60 hover:text-white',
                            )}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-4">
                {topics?.data.map((topic) => (
                    <button
                        key={topic.id}
                        type="button"
                        onClick={() => go(topic.id)}
                        className="gc-solid-2 flex w-full items-start gap-3 rounded-2xl p-3.5 text-left transition hover:bg-[var(--gc-l3)]"
                    >
                        {topic.user && (
                            <UserAvatar user={topic.user} size="sm" />
                        )}
                        <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 font-semibold text-white">
                                {topic.is_pinned && (
                                    <Pin
                                        className="size-3.5 shrink-0 text-sky-400"
                                        aria-label={tr('Закріплено')}
                                    />
                                )}
                                {topic.is_locked && (
                                    <Lock
                                        className="size-3.5 shrink-0 text-white/45"
                                        aria-label={tr('Закрито')}
                                    />
                                )}
                                <span className="min-w-0 truncate">
                                    {topic.title}
                                </span>
                            </span>
                            {topic.excerpt && (
                                <span className="mt-0.5 line-clamp-2 text-sm text-white/60">
                                    {topic.excerpt}
                                </span>
                            )}
                            <span className="mt-1 block text-xs text-white/45">
                                {topic.user?.name} · {timeAgo(topic.active_at)}
                            </span>
                        </span>
                        <span
                            className="inline-flex items-center gap-1 text-sm text-white/60 tabular-nums"
                            aria-label={tr('Відповідей: {n}', {
                                n: topic.replies_count,
                            })}
                        >
                            <MessageSquare className="size-4" />
                            {topic.replies_count}
                        </span>
                    </button>
                ))}
                {topics?.data.length === 0 && (
                    <EmptyState
                        icon={MessagesSquare}
                        title={
                            query
                                ? tr('Нічого не знайдено')
                                : tr('Тем поки немає')
                        }
                        text={
                            query
                                ? tr('Спробуйте інші слова.')
                                : tr(
                                      'Поставте питання або поділіться гайдом — тема не загубиться в чаті.',
                                  )
                        }
                    />
                )}
                {topics && topics.page < topics.last && (
                    <button
                        type="button"
                        onClick={() => void load(topics.page + 1)}
                        className={cn(btnGhost, 'w-full')}
                    >
                        {tr('Показати ще')}
                    </button>
                )}
            </div>

            {creating && (
                <NewTopic
                    url={url}
                    onClose={() => setCreating(false)}
                    onCreated={go}
                />
            )}
        </section>
    );
}

function NewTopic({
    url,
    onClose,
    onCreated,
}: {
    url: string;
    onClose: () => void;
    onCreated: (id: number) => void;
}) {
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);
    const submit = (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        api<{ id: number }>('POST', url, { title, body })
            .then((r) => onCreated(r.id))
            .catch(fail)
            .finally(() => setBusy(false));
    };

    return (
        <Modal open onClose={onClose} title={tr('Нова тема')}>
            <form onSubmit={submit} className="space-y-3">
                <label className="block space-y-1.5 text-sm font-medium text-white/80">
                    {tr('Назва теми')}
                    <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        maxLength={160}
                        autoFocus
                        placeholder={tr('Коротко, про що мова')}
                        className={field}
                    />
                </label>
                <label className="block space-y-1.5 text-sm font-medium text-white/80">
                    {tr('Текст (необов’язково)')}
                    <textarea
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        maxLength={10000}
                        rows={6}
                        className={cn(field, 'h-auto resize-y py-2.5')}
                    />
                </label>
                <div className="flex justify-end">
                    <button
                        type="submit"
                        disabled={busy || title.trim().length < 4}
                        className={btnPrimary}
                    >
                        {tr('Створити тему')}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

function TopicView({ url, onBack }: { url: string; onBack: () => void }) {
    const [data, setData] = useState<TopicPage | null>(null);
    const [body, setBody] = useState('');
    const [parent, setParent] = useState<Reply | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(
        (page = 1) =>
            api<TopicPage>('GET', `${url}?page=${page}`)
                .then((r) =>
                    setData((old) =>
                        page > 1 && old
                            ? {
                                  ...r,
                                  replies: {
                                      ...r.replies,
                                      data: [
                                          ...old.replies.data.filter(
                                              (a) =>
                                                  !r.replies.data.some(
                                                      (b) => b.id === a.id,
                                                  ),
                                          ),
                                          ...r.replies.data,
                                      ],
                                  },
                              }
                            : r,
                    ),
                )
                .catch((e) => {
                    fail(e);
                    onBack();
                }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [url],
    );
    useEffect(() => void load(), [load]);

    if (!data) return <div className="flex-1" aria-busy="true" />;
    const { topic, replies } = data;

    const send = (e: FormEvent) => {
        e.preventDefault();
        if (!body.trim()) return;
        setBusy(true);
        api('POST', `${url}/replies`, { body, parent_id: parent?.id })
            .then(() => {
                setBody('');
                setParent(null);

                // Нова відповідь — на останній сторінці.
                return load(Math.max(1, Math.ceil((replies.total + 1) / 50)));
            })
            .catch(fail)
            .finally(() => setBusy(false));
    };
    const patch = (change: { pinned?: boolean; locked?: boolean }) =>
        void api('PATCH', url, change)
            .then(() => load())
            .catch(fail);
    const removeTopic = () => {
        if (window.confirm(tr('Видалити тему з усіма відповідями?'))) {
            void api('DELETE', url).then(onBack).catch(fail);
        }
    };
    const removeReply = (reply: Reply) => {
        if (window.confirm(tr('Видалити відповідь?'))) {
            void api('DELETE', `${url}/replies/${reply.id}`)
                .then(() => load())
                .catch(fail);
        }
    };

    return (
        <section className="flex min-h-0 flex-1 flex-col">
            <header className="flex items-center gap-2 px-3 py-2.5">
                <button
                    type="button"
                    onClick={onBack}
                    aria-label={tr('До списку тем')}
                    className={iconButton}
                >
                    <ArrowLeft className="size-5" />
                </button>
                <h1 className="min-w-0 flex-1 truncate font-display text-lg font-semibold text-white">
                    {topic.title}
                </h1>
                {topic.can_moderate && (
                    <>
                        <button
                            type="button"
                            onClick={() => patch({ pinned: !topic.is_pinned })}
                            aria-label={
                                topic.is_pinned
                                    ? tr('Відкріпити')
                                    : tr('Закріпити')
                            }
                            title={
                                topic.is_pinned
                                    ? tr('Відкріпити')
                                    : tr('Закріпити')
                            }
                            className={iconButton}
                        >
                            {topic.is_pinned ? (
                                <PinOff className="size-[18px]" />
                            ) : (
                                <Pin className="size-[18px]" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => patch({ locked: !topic.is_locked })}
                            aria-label={
                                topic.is_locked
                                    ? tr('Відкрити тему')
                                    : tr('Закрити тему')
                            }
                            title={
                                topic.is_locked
                                    ? tr('Відкрити тему')
                                    : tr('Закрити тему')
                            }
                            className={iconButton}
                        >
                            {topic.is_locked ? (
                                <LockOpen className="size-[18px]" />
                            ) : (
                                <Lock className="size-[18px]" />
                            )}
                        </button>
                    </>
                )}
                {topic.can_delete && (
                    <button
                        type="button"
                        onClick={removeTopic}
                        aria-label={tr('Видалити тему')}
                        title={tr('Видалити тему')}
                        className={cn(iconButton, 'hover:text-red-400')}
                    >
                        <Trash2 className="size-[18px]" />
                    </button>
                )}
            </header>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pb-4">
                <Entry
                    user={topic.user}
                    at={topic.created_at}
                    body={topic.body ?? null}
                    first
                />
                <p className="pt-2 text-xs font-medium text-white/50">
                    {replies.total > 0
                        ? tr('Відповідей: {n}', { n: replies.total })
                        : tr('Відповідей ще немає — будьте першими.')}
                </p>
                {replies.data.map((reply) => (
                    <Entry
                        key={reply.id}
                        user={reply.user}
                        at={reply.created_at}
                        body={reply.body}
                        parent={reply.parent}
                        onReply={
                            data.can_reply ? () => setParent(reply) : undefined
                        }
                        onDelete={
                            reply.can_delete
                                ? () => removeReply(reply)
                                : undefined
                        }
                    />
                ))}
                {replies.page < replies.last && (
                    <button
                        type="button"
                        onClick={() => void load(replies.page + 1)}
                        className={cn(btnGhost, 'w-full')}
                    >
                        {tr('Показати ще')}
                    </button>
                )}
            </div>

            {data.can_reply ? (
                <form onSubmit={send} className="space-y-2 p-3">
                    {parent && (
                        <p className="flex items-center gap-2 text-xs text-white/60">
                            <CornerDownRight className="size-3.5" />
                            <span className="min-w-0 flex-1 truncate">
                                {parent.user?.name}: {parent.body}
                            </span>
                            <button
                                type="button"
                                onClick={() => setParent(null)}
                                aria-label={tr('Не відповідати на це')}
                                className="p-1 hover:text-white"
                            >
                                <X className="size-3.5" />
                            </button>
                        </p>
                    )}
                    <div className="flex items-end gap-2">
                        <textarea
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                            maxLength={5000}
                            rows={2}
                            aria-label={tr('Ваша відповідь')}
                            placeholder={tr('Ваша відповідь')}
                            className={cn(field, 'h-auto resize-none py-2.5')}
                        />
                        <button
                            type="submit"
                            disabled={busy || !body.trim()}
                            aria-label={tr('Надіслати відповідь')}
                            className={cn(btnPrimary, 'h-11 px-4 sm:h-11')}
                        >
                            <Send className="size-4" />
                        </button>
                    </div>
                </form>
            ) : (
                <p className="flex items-center justify-center gap-2 p-4 text-sm text-white/50">
                    <Lock className="size-4" />
                    {tr('Тему закрито — нові відповіді не приймаються.')}
                </p>
            )}
        </section>
    );
}

function Entry({
    user,
    at,
    body,
    parent = null,
    first = false,
    onReply,
    onDelete,
}: {
    user: UserCard | null;
    at: string;
    body: string | null;
    parent?: Reply['parent'];
    first?: boolean;
    onReply?: () => void;
    onDelete?: () => void;
}) {
    return (
        <article
            className={cn(
                'flex gap-3 rounded-2xl p-3.5',
                first && 'gc-solid-2',
            )}
        >
            {user && <UserAvatar user={user} size="sm" />}
            <div className="min-w-0 flex-1">
                <p className="text-sm">
                    <span className="font-semibold text-white">
                        {user?.name ?? tr('Видалений акаунт')}
                    </span>
                    <span className="ml-2 text-xs text-white/45">
                        {timeAgo(at)}
                    </span>
                </p>
                {parent && (
                    <p className="mt-1 truncate rounded-lg bg-white/[0.05] px-2.5 py-1 text-xs text-white/55">
                        {parent.author}: {parent.body}
                    </p>
                )}
                {body && (
                    <div className="mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap text-white/85">
                        {formatText(body)}
                    </div>
                )}
                {(onReply || onDelete) && (
                    <p className="mt-1.5 flex gap-3 text-xs text-white/50">
                        {onReply && (
                            <button
                                type="button"
                                onClick={onReply}
                                className="hover:text-white"
                            >
                                {tr('Відповісти')}
                            </button>
                        )}
                        {onDelete && (
                            <button
                                type="button"
                                onClick={onDelete}
                                className="hover:text-red-400"
                            >
                                {tr('Видалити')}
                            </button>
                        )}
                    </p>
                )}
            </div>
        </article>
    );
}
