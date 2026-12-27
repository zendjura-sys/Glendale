import { formatText } from '@/components/gc/inline-format';
import { Link } from '@inertiajs/react';
import {
    ArrowLeft,
    Eye,
    Film,
    Heart,
    Lock,
    MessageSquare,
    Pin,
    Plus,
    Trash2,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { askLater } from '@/lib/ask-later';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

export type DiscussionCard = {
    id: number;
    title: string;
    excerpt: string | null;
    category: string;
    category_label: string;
    subject_type: string | null;
    spoiler: boolean;
    is_pinned: boolean;
    is_locked: boolean;
    replies_count: number;
    likes_count: number;
    views_count: number;
    liked: boolean;
    user: UserCard | null;
    created_at: string;
    last_reply_at: string | null;
    can_edit: boolean;
    can_moderate: boolean;
};
type Embed = {
    type: string;
    id: number;
    label: string;
    title: string;
    href: string;
    cover: string | null;
    subtitle: string | null;
};
type Reply = {
    embeds?: Embed[];
    id: number;
    body: string;
    spoiler: boolean;
    likes_count: number;
    liked: boolean;
    user: UserCard | null;
    parent: { id: number; author: string | null; body: string | null } | null;
    created_at: string;
    edited: boolean;
    can_delete: boolean;
};
type Thread = {
    discussion: DiscussionCard & { body: string | null; embeds?: Embed[] };
    subject: { title: string; href: string; label: string } | null;
    replies: { data: Reply[]; current_page: number; last_page: number };
};
type List = {
    subject: { title: string } | null;
    categories: Record<string, string>;
    discussions: {
        data: DiscussionCard[];
        current_page: number;
        last_page: number;
        total: number;
    };
};

const GHOST = { name: '—', avatar_url: null };
const ago = (iso: string): string =>
    new Date(iso).toLocaleString('uk-UA', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });

/**
 * «Обговорення» — теми й відповіді. Із subject — до конкретного фільму, гри, сервера, сім’ї, клану,
 * спільноти чи статті (вбудовується на їхні сторінки); без subject — загальний розділ з категоріями.
 */
export function Discussions({
    subject,
    category: initial,
    familyForum = false,
    compact = false,
}: {
    subject?: { type: string; id: number };
    category?: string;
    familyForum?: boolean;
    compact?: boolean;
}) {
    const [list, setList] = useState<List | null>(null);
    const [category, setCategory] = useState(initial ?? '');
    const [sort, setSort] = useState<'active' | 'new' | 'top'>('active');
    const [open, setOpen] = useState<number | null>(null);
    const [creating, setCreating] = useState(false);
    const [page, setPage] = useState(1);
    const [failed, setFailed] = useState(false);

    const query = subject
        ? `type=${subject.type}&id=${subject.id}`
        : `${familyForum ? 'forum=families&' : ''}category=${category}`;
    const request = useRef(0);
    const load = useCallback(() => {
        const current = ++request.current;
        void api<List>(
            'GET',
            `/discussions/list?${query}&sort=${sort}&page=${page}`,
        )
            .then((data) => {
                if (request.current !== current) return;
                setList(data);
                setFailed(false);
            })
            .catch(() => {
                if (request.current !== current) return;
                setList(null);
                setFailed(true);
            });
    }, [query, sort, page]);
    useEffect(load, [load]);

    if (open)
        return <ThreadView id={open} onBack={() => (setOpen(null), load())} />;

    return (
        <section
            className="glass rounded-2xl p-4"
            aria-label={tr('Обговорення')}
        >
            <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                    <MessageSquare className="size-5 text-white/60" />{' '}
                    {tr('Обговорення')}
                    {list && (
                        <span className="text-sm font-normal text-white/45">
                            {list.discussions.total}
                        </span>
                    )}
                </h2>
                <div className="ml-auto flex flex-wrap gap-1 max-sm:order-2 max-sm:ml-0 max-sm:w-full">
                    {(['active', 'new', 'top'] as const).map((s) => (
                        <button
                            key={s}
                            type="button"
                            onClick={() => (setSort(s), setPage(1))}
                            className={cn(
                                'rounded-full px-3 py-1 text-sm transition',
                                sort === s
                                    ? 'gc-on'
                                    : 'text-white/55 hover:bg-white/10',
                            )}
                        >
                            {s === 'active'
                                ? tr('Активні')
                                : s === 'new'
                                  ? tr('Нові')
                                  : tr('Найкращі')}
                        </button>
                    ))}
                </div>
                <button
                    type="button"
                    disabled={!list}
                    onClick={() => setCreating((v) => !v)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold whitespace-nowrap text-primary-foreground max-sm:ml-auto"
                >
                    <Plus className="size-4" /> {tr('Нова тема')}
                </button>
            </div>
            {!subject && list && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                    {[['', tr('Усе')], ...Object.entries(list.categories)].map(
                        ([k, v]) => (
                            <button
                                key={k}
                                type="button"
                                onClick={() => (setCategory(k), setPage(1))}
                                className={cn(
                                    'rounded-full px-3 py-1 text-sm ring-1 transition',
                                    category === k
                                        ? 'gc-on ring-transparent'
                                        : 'text-white/60 ring-white/10 hover:bg-white/10',
                                )}
                            >
                                {v}
                            </button>
                        ),
                    )}
                </div>
            )}
            {creating && (
                <NewTopic
                    subject={subject}
                    categories={list?.categories ?? {}}
                    category={category || (familyForum ? 'family_help' : '')}
                    onDone={(id) => {
                        setCreating(false);
                        setOpen(id);
                    }}
                />
            )}
            {list === null ? (
                failed && (
                    <div className="py-6 text-center text-sm text-white/65">
                        <p>{tr('Не вдалося завантажити обговорення.')}</p>
                        <button
                            type="button"
                            onClick={load}
                            className="gc-soft-btn mt-3 h-9 rounded-xl px-4 font-semibold"
                        >
                            {tr('Спробувати ще раз')}
                        </button>
                    </div>
                )
            ) : list.discussions.data.length === 0 ? (
                <p className="py-6 text-center text-sm text-white/50">
                    {tr('Тем ще немає — почніть першу.')}
                </p>
            ) : (
                <ul className="divide-y divide-white/[0.06]">
                    {list.discussions.data
                        .slice(0, compact ? 5 : undefined)
                        .map((d) => (
                            <li key={d.id}>
                                <button
                                    type="button"
                                    onClick={() => setOpen(d.id)}
                                    className="flex w-full items-start gap-3 py-3 text-left transition hover:bg-white/[0.03]"
                                >
                                    <UserAvatar
                                        user={d.user ?? GHOST}
                                        size="sm"
                                    />
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-1.5 font-medium text-white">
                                            {d.is_pinned && (
                                                <Pin className="size-3.5 text-amber-300" />
                                            )}
                                            {d.is_locked && (
                                                <Lock className="size-3.5 text-white/45" />
                                            )}
                                            <span className="truncate">
                                                {d.title}
                                            </span>
                                            {d.spoiler && (
                                                <span className="rounded bg-rose-500/20 px-1.5 text-[11px] text-rose-200">
                                                    {tr('спойлер')}
                                                </span>
                                            )}
                                        </span>
                                        {d.excerpt && !d.spoiler && (
                                            <span className="line-clamp-1 text-sm text-white/55">
                                                {formatText(d.excerpt)}
                                            </span>
                                        )}
                                        <span className="text-xs text-white/40">
                                            {d.user?.name} ·{' '}
                                            {!subject &&
                                                `${d.category_label} · `}
                                            {ago(
                                                d.last_reply_at ?? d.created_at,
                                            )}
                                        </span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-3 text-xs text-white/50 tabular-nums">
                                        <span className="flex items-center gap-1">
                                            <MessageSquare className="size-3.5" />
                                            {d.replies_count}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <Heart className="size-3.5" />
                                            {d.likes_count}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        ))}
                </ul>
            )}
            {list && list.discussions.last_page > 1 && !compact && (
                <div className="mt-3 flex items-center justify-center gap-3 text-sm text-white/60">
                    <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage(page - 1)}
                        className="disabled:opacity-30"
                    >
                        ←
                    </button>
                    {page} / {list.discussions.last_page}
                    <button
                        type="button"
                        disabled={page >= list.discussions.last_page}
                        onClick={() => setPage(page + 1)}
                        className="disabled:opacity-30"
                    >
                        →
                    </button>
                </div>
            )}
        </section>
    );
}

function NewTopic({
    subject,
    categories,
    category,
    onDone,
}: {
    subject?: { type: string; id: number };
    categories: Record<string, string>;
    category: string;
    onDone: (id: number) => void;
}) {
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [cat, setCat] = useState(category || (subject ? '' : 'general'));
    const [spoiler, setSpoiler] = useState(false);
    const [embeds, setEmbeds] = useState<Embed[]>([]);
    const [busy, setBusy] = useState(false);
    const submit = (e: FormEvent) => {
        e.preventDefault();
        setBusy(true);
        api<{ discussion: { id: number } }>('POST', '/discussions', {
            ...(subject ? { type: subject.type, id: subject.id } : {}),
            category: cat || null,
            title,
            body: body || null,
            spoiler,
            embeds: embeds.map((x) => ({ type: x.type, id: x.id })),
        })
            .then((r) => onDone(r.discussion.id))
            .catch((err: { message?: string }) =>
                toast.error(err.message ?? tr('Не вдалося. Спробуйте ще раз.')),
            )
            .finally(() => setBusy(false));
    };
    return (
        <form
            onSubmit={submit}
            className="mb-4 space-y-2 rounded-xl bg-white/[0.04] p-3"
        >
            <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                placeholder={tr('Тема (від 4 символів)')}
                className="w-full rounded-lg bg-white/[0.06] px-3 py-2 text-sm text-white outline-none"
            />
            <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={3}
                maxLength={10000}
                placeholder={tr('Що хочете обговорити?')}
                className="w-full rounded-lg bg-white/[0.06] px-3 py-2 text-sm text-white outline-none"
            />
            <EmbedPicker category={cat} value={embeds} onChange={setEmbeds} />
            <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-white/65">
                    {tr('Розділ')}
                    <select
                        value={cat}
                        onChange={(e) => setCat(e.target.value)}
                        className="rounded-lg bg-white/[0.06] px-2 py-1.5 text-sm text-white"
                    >
                        {subject && (
                            <option value="">{tr('Автоматично')}</option>
                        )}
                        {Object.entries(categories).map(([k, v]) => (
                            <option key={k} value={k}>
                                {v}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex items-center gap-1.5 text-sm text-white/65">
                    <input
                        type="checkbox"
                        checked={spoiler}
                        onChange={(e) => setSpoiler(e.target.checked)}
                    />{' '}
                    {tr('Спойлер')}
                </label>
                <button
                    type="submit"
                    disabled={busy || title.trim().length < 4}
                    className="ml-auto rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-40"
                >
                    {tr('Створити')}
                </button>
            </div>
        </form>
    );
}

function ThreadView({ id, onBack }: { id: number; onBack: () => void }) {
    const [t, setT] = useState<Thread | null>(null);
    const [body, setBody] = useState('');
    const [reply, setReply] = useState<Reply | null>(null);
    const [embeds, setEmbeds] = useState<Embed[]>([]);
    const [attach, setAttach] = useState(false);
    const [shown, setShown] = useState<Record<number, boolean>>({});
    const load = useCallback(
        () =>
            void api<Thread>('GET', `/discussions/${id}`)
                .then(setT)
                .catch(() => onBack()),
        [id, onBack],
    );
    useEffect(load, [load]);
    if (!t) return null;
    const d = t.discussion;
    const act = (
        method: string,
        url: string,
        data?: Record<string, unknown>,
        after?: () => void,
    ) =>
        api<{ message?: string }>(method as 'POST', url, data)
            .then((r) => {
                if (r?.message) toast.success(r.message);
                after?.();
                load();
            })
            .catch((err: { message?: string }) =>
                toast.error(err.message ?? tr('Не вдалося. Спробуйте ще раз.')),
            );
    const send = (e: FormEvent) => {
        e.preventDefault();
        if (body.trim())
            void act(
                'POST',
                `/discussions/${id}/replies`,
                {
                    body,
                    parent_id: reply?.id ?? null,
                    embeds: embeds.map((x) => ({ type: x.type, id: x.id })),
                },
                () => (
                    setBody(''),
                    setReply(null),
                    setEmbeds([]),
                    setAttach(false)
                ),
            );
    };
    return (
        <section className="glass rounded-2xl p-4">
            <button
                type="button"
                onClick={onBack}
                className="mb-3 inline-flex items-center gap-1.5 text-sm text-white/60 hover:text-white"
            >
                <ArrowLeft className="size-4" /> {tr('До тем')}
            </button>
            <div className="flex items-start gap-3">
                <UserAvatar user={d.user ?? GHOST} />
                <div className="min-w-0 flex-1">
                    <h3 className="font-display text-xl font-semibold text-white">
                        {d.title}
                    </h3>
                    <p className="text-xs text-white/45">
                        {d.user?.name} · {ago(d.created_at)} ·{' '}
                        {t.subject
                            ? `${t.subject.label}: ${t.subject.title}`
                            : d.category_label}
                        <span className="ml-2 inline-flex items-center gap-1">
                            <Eye className="size-3" />
                            {d.views_count}
                        </span>
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void act('POST', `/discussions/${id}/like`)}
                    className={cn(
                        'inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm ring-1',
                        d.liked
                            ? 'text-rose-300 ring-rose-300/40'
                            : 'text-white/60 ring-white/15',
                    )}
                >
                    <Heart
                        className={cn('size-4', d.liked && 'fill-current')}
                    />{' '}
                    {d.likes_count}
                </button>
                {d.can_moderate && (
                    <>
                        <button
                            type="button"
                            title={tr('Закріпити')}
                            onClick={() =>
                                void act(
                                    'POST',
                                    `/discussions/${id}/moderate`,
                                    { pinned: !d.is_pinned },
                                )
                            }
                            className="rounded-full p-1.5 text-white/55 hover:bg-white/10"
                        >
                            <Pin className="size-4" />
                        </button>
                        <button
                            type="button"
                            title={tr('Закрити тему')}
                            onClick={() =>
                                void act(
                                    'POST',
                                    `/discussions/${id}/moderate`,
                                    { locked: !d.is_locked },
                                )
                            }
                            className="rounded-full p-1.5 text-white/55 hover:bg-white/10"
                        >
                            <Lock className="size-4" />
                        </button>
                    </>
                )}
                {d.can_edit && (
                    <button
                        type="button"
                        title={tr('Видалити')}
                        onClick={() =>
                            window.confirm(tr('Видалити тему?')) &&
                            void act(
                                'DELETE',
                                `/discussions/${id}`,
                                undefined,
                                onBack,
                            )
                        }
                        className="rounded-full p-1.5 text-white/55 hover:bg-white/10 hover:text-rose-300"
                    >
                        <Trash2 className="size-4" />
                    </button>
                )}
            </div>
            {d.body && (
                <p
                    className={cn(
                        'mt-3 whitespace-pre-wrap text-white/85',
                        d.spoiler && !shown[0] && 'cursor-pointer blur-sm',
                    )}
                    {...(d.spoiler && !shown[0]
                        ? {
                              role: 'button',
                              tabIndex: 0,
                              'aria-label': tr('Показати спойлер'),
                              onKeyDown: (event: React.KeyboardEvent) => {
                                  if (
                                      event.key === 'Enter' ||
                                      event.key === ' '
                                  ) {
                                      event.preventDefault();
                                      setShown({ ...shown, 0: true });
                                  }
                              },
                          }
                        : {})}
                    onClick={() => setShown({ ...shown, 0: true })}
                >
                    {formatText(d.body)}
                </p>
            )}
            <EmbedCards embeds={d.embeds} />
            <ul className="mt-4 space-y-3 border-t border-white/[0.06] pt-4">
                {t.replies.data.map((r) => (
                    <li key={r.id} className="flex gap-3">
                        <UserAvatar user={r.user ?? GHOST} size="sm" />
                        <div className="min-w-0 flex-1 rounded-xl bg-white/[0.04] px-3 py-2">
                            <p className="text-sm">
                                <span className="font-semibold text-white">
                                    {r.user?.name}
                                </span>{' '}
                                <span className="text-xs text-white/40">
                                    {ago(r.created_at)}
                                </span>
                            </p>
                            {r.parent && (
                                <p className="my-1 border-l-2 border-white/20 pl-2 text-xs text-white/50">
                                    <b>{r.parent.author}</b>{' '}
                                    {r.parent.body ?? tr('видалена відповідь')}
                                </p>
                            )}
                            <p
                                className={cn(
                                    'text-sm whitespace-pre-wrap text-white/80',
                                    r.spoiler &&
                                        !shown[r.id] &&
                                        'cursor-pointer blur-sm',
                                )}
                                {...(r.spoiler && !shown[r.id]
                                    ? {
                                          role: 'button',
                                          tabIndex: 0,
                                          'aria-label': tr('Показати спойлер'),
                                          onKeyDown: (
                                              event: React.KeyboardEvent,
                                          ) => {
                                              if (
                                                  event.key === 'Enter' ||
                                                  event.key === ' '
                                              ) {
                                                  event.preventDefault();
                                                  setShown({
                                                      ...shown,
                                                      [r.id]: true,
                                                  });
                                              }
                                          },
                                      }
                                    : {})}
                                onClick={() =>
                                    setShown({ ...shown, [r.id]: true })
                                }
                            >
                                {formatText(r.body)}
                            </p>
                            <EmbedCards embeds={r.embeds} />
                            <div className="mt-1 flex gap-3 text-xs text-white/45">
                                <button
                                    type="button"
                                    onClick={() =>
                                        void act(
                                            'POST',
                                            `/discussions/${id}/replies/${r.id}/like`,
                                        )
                                    }
                                    className={cn(
                                        'inline-flex items-center gap-1',
                                        r.liked && 'text-rose-300',
                                    )}
                                >
                                    <Heart
                                        className={cn(
                                            'size-3',
                                            r.liked && 'fill-current',
                                        )}
                                    />
                                    {r.likes_count}
                                </button>
                                {!d.is_locked && (
                                    <button
                                        type="button"
                                        onClick={() => setReply(r)}
                                    >
                                        {tr('Відповісти')}
                                    </button>
                                )}
                                {r.can_delete && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            void act(
                                                'DELETE',
                                                `/discussions/${id}/replies/${r.id}`,
                                            )
                                        }
                                    >
                                        {tr('Видалити')}
                                    </button>
                                )}
                            </div>
                        </div>
                    </li>
                ))}
            </ul>
            {d.is_locked ? (
                <p className="mt-4 text-center text-sm text-white/45">
                    {tr('Тему закрито.')}
                </p>
            ) : (
                <form onSubmit={send} className="mt-4">
                    {reply && (
                        <p className="mb-1 text-xs text-white/50">
                            {tr('Відповідь для {name}', {
                                name: reply.user?.name ?? '',
                            })}{' '}
                            <button
                                type="button"
                                onClick={() => setReply(null)}
                            >
                                ✕
                            </button>
                        </p>
                    )}
                    {attach && (
                        <div className="mb-2">
                            <EmbedPicker
                                category={d.category}
                                value={embeds}
                                onChange={setEmbeds}
                            />
                        </div>
                    )}
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setAttach((v) => !v)}
                            title={tr('Додати картку')}
                            className={cn(
                                'self-end rounded-full p-2 ring-1',
                                attach
                                    ? 'text-sky-300 ring-sky-300/40'
                                    : 'text-white/55 ring-white/15',
                            )}
                        >
                            <Plus className="size-4" />
                        </button>
                        <textarea
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                            rows={2}
                            maxLength={5000}
                            placeholder={tr('Ваша відповідь…')}
                            className="min-w-0 flex-1 rounded-xl bg-white/[0.06] px-3 py-2 text-sm text-white outline-none"
                        />
                        <button
                            type="submit"
                            disabled={!body.trim()}
                            className="self-end rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-40"
                        >
                            {tr('Надіслати')}
                        </button>
                    </div>
                </form>
            )}
        </section>
    );
}

const TYPE_FOR: Record<string, string> = {
    cinema: 'movie',
    series: 'movie',
    anime: 'movie',
    games: 'game',
    music: 'track',
};
const TYPES: Record<string, string> = {
    movie: tr('Фільм / серіал / аніме'),
    game: tr('Гра'),
    server: tr('Сервер'),
    track: tr('Трек'),
    family: tr('Сім’я'),
    clan: tr('Клан'),
    community: tr('Спільнота'),
    article: tr('Стаття'),
};

/** Вбудовані картки (фільм, гра, сервер, трек…) у темі чи відповіді. */
function EmbedCards({ embeds }: { embeds?: Embed[] }) {
    if (!embeds?.length) return null;
    return (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {embeds.map((e) => (
                <Link
                    key={`${e.type}-${e.id}`}
                    href={e.href}
                    className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-2 ring-1 ring-white/10 transition hover:ring-white/25"
                >
                    {e.cover ? (
                        <img
                            src={e.cover}
                            alt=""
                            className={cn(
                                'shrink-0 rounded-lg object-cover',
                                e.type === 'movie' ? 'h-16 w-11' : 'size-12',
                            )}
                        />
                    ) : (
                        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-white/10 text-white/50">
                            <Film className="size-5" />
                        </span>
                    )}
                    <span className="min-w-0">
                        <span className="block text-[11px] tracking-wide text-white/45 uppercase">
                            {e.label}
                        </span>
                        <span className="block truncate text-sm font-semibold text-white">
                            {e.title}
                        </span>
                        {e.subtitle && (
                            <span className="block truncate text-xs text-white/50">
                                {e.subtitle}
                            </span>
                        )}
                    </span>
                </Link>
            ))}
        </div>
    );
}

/** Вибір картки для вставки: тип (за розділом — підказаний) і пошук за назвою. */
function EmbedPicker({
    category,
    value,
    onChange,
}: {
    category: string;
    value: Embed[];
    onChange: (v: Embed[]) => void;
}) {
    const [type, setType] = useState(
        category.startsWith('family_')
            ? 'family'
            : (TYPE_FOR[category] ?? 'movie'),
    );
    const [q, setQ] = useState('');
    const [items, setItems] = useState<Embed[]>([]);
    useEffect(() => setType(TYPE_FOR[category] ?? type), [category]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (q.trim().length < 2) return setItems([]);
        return askLater(
            250,
            () =>
                api<{ items: Embed[] }>(
                    'GET',
                    `/discussions/embeds?type=${type}&q=${encodeURIComponent(q)}`,
                ),
            (r) => setItems(r.items),
            () => setItems([]),
        );
    }, [q, type]);
    return (
        <div className="space-y-2">
            {value.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {value.map((e) => (
                        <span
                            key={`${e.type}-${e.id}`}
                            className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs text-white"
                        >
                            {e.title}
                            <button
                                type="button"
                                onClick={() =>
                                    onChange(value.filter((x) => x !== e))
                                }
                                aria-label={tr('Прибрати')}
                            >
                                <X className="size-3" />
                            </button>
                        </span>
                    ))}
                </div>
            )}
            {value.length < 6 && (
                <div className="flex gap-2">
                    <select
                        aria-label={tr('Тип картки')}
                        value={type}
                        onChange={(e) => setType(e.target.value)}
                        className="rounded-lg bg-white/[0.06] px-2 py-1.5 text-sm text-white"
                    >
                        {Object.entries(TYPES).map(([k, v]) => (
                            <option key={k} value={k}>
                                {v}
                            </option>
                        ))}
                    </select>
                    <div className="relative min-w-0 flex-1">
                        <input
                            value={q}
                            onChange={(e) => setQ(e.target.value)}
                            placeholder={tr(
                                'Додати картку: почніть вводити назву',
                            )}
                            className="w-full rounded-lg bg-white/[0.06] px-3 py-1.5 text-sm text-white outline-none"
                        />
                        {items.length > 0 && (
                            <div className="gc-float-panel absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl p-1 shadow-xl ring-1 ring-white/10">
                                {items.map((it) => (
                                    <button
                                        key={it.id}
                                        type="button"
                                        onClick={() => (
                                            onChange([...value, it]),
                                            setQ(''),
                                            setItems([])
                                        )}
                                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-white hover:bg-white/10"
                                    >
                                        {it.cover && (
                                            <img
                                                src={it.cover}
                                                alt=""
                                                className="size-8 rounded object-cover"
                                            />
                                        )}
                                        <span className="min-w-0 flex-1 truncate">
                                            {it.title}
                                        </span>
                                        {it.subtitle && (
                                            <span className="text-xs text-white/45">
                                                {it.subtitle}
                                            </span>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
