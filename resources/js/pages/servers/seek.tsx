import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router } from '@inertiajs/react';
import { ArrowLeft, MessageSquareReply, Search, Store } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type SeekPost = {
    id: number;
    kind: 'server' | 'business';
    title: string;
    body: string;
    platform: string | null;
    status: 'open' | 'closed';
    author: { name: string; href: string; type: 'family' | 'clan' };
    contact: { name: string; username: string };
    mine: boolean;
    created_at: string;
    replies: {
        id: number;
        body: string;
        server: { name: string; slug: string } | null;
        user: { name: string; username: string };
    }[];
};

type Props = {
    kinds: Record<string, string>;
    platforms: Record<string, string>;
    posts: SeekPost[];
    mine: SeekPost[];
    authors: { type: 'family' | 'clan'; id: number; name: string }[];
    servers: { id: number; name: string; slug: string }[];
};

const input =
    'input-glass w-full rounded-control px-3 text-sm text-white placeholder:text-white/30';

/** Дошка «Шукаємо сервер / бізнес»: сім’ї й клани пишуть, власники серверів відгукуються. */
export default function ServerSeek({
    kinds,
    platforms,
    posts,
    mine,
    authors,
    servers,
}: Props) {
    const [kind, setKind] = useState<string | null>(() =>
        typeof window === 'undefined'
            ? null
            : new URLSearchParams(window.location.search).get('kind'),
    );
    const [form, setForm] = useState({
        author: authors[0] ? `${authors[0].type}:${authors[0].id}` : '',
        kind: 'server',
        title: '',
        body: '',
        platform: '',
    });
    const reload = () => router.reload({ only: ['posts', 'mine'] });
    const send = (url: string, body: Record<string, unknown>, ok: string) =>
        api('POST', url, body)
            .then(() => {
                toast.success(ok);
                reload();
                return true;
            })
            .catch((e: Error) => {
                toast.error(e.message);
                return false;
            });

    const shown = kind ? posts.filter((p) => p.kind === kind) : posts;
    const ownOpen = mine.filter((p) => !posts.some((x) => x.id === p.id));

    return (
        <>
            <Head title={tr('Шукаємо сервер / бізнес')} />
            <div className="mx-auto max-w-3xl space-y-3.5">
                <Link
                    href="/servers"
                    className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white"
                >
                    <ArrowLeft className="size-4" />
                    {tr('Сервери')}
                </Link>
                <section className="gc-solid rounded-2xl p-4">
                    <h1 className="flex items-center gap-2 font-display text-xl font-semibold text-white">
                        <Search className="size-5 text-indigo-300" />
                        {tr('Шукаємо сервер / бізнес')}
                    </h1>
                    <p className="mt-1 text-sm text-white/55">
                        {tr(
                            'Сім’я чи клан пише, що шукає, — власники серверів відгукуються. Лише оголошення: домовляєтесь самі, GameCon не бере оплату.',
                        )}
                    </p>
                    {authors.length > 0 ? (
                        <form
                            className="mt-3 space-y-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                const [owner_type, owner_id] =
                                    form.author.split(':');
                                void send(
                                    '/servers/seek',
                                    {
                                        owner_type,
                                        owner_id: Number(owner_id),
                                        kind: form.kind,
                                        title: form.title,
                                        body: form.body,
                                        platform: form.platform || null,
                                    },
                                    tr('Оголошення опубліковано.'),
                                ).then(
                                    (ok) =>
                                        ok &&
                                        setForm({
                                            ...form,
                                            title: '',
                                            body: '',
                                        }),
                                );
                            }}
                        >
                            <div className="flex flex-wrap gap-2">
                                <select
                                    value={form.author}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            author: e.target.value,
                                        })
                                    }
                                    aria-label={tr('Від імені')}
                                    className={cn(input, 'h-9 w-auto')}
                                >
                                    {authors.map((a) => (
                                        <option
                                            key={`${a.type}:${a.id}`}
                                            value={`${a.type}:${a.id}`}
                                        >
                                            {a.name}
                                        </option>
                                    ))}
                                </select>
                                <select
                                    value={form.kind}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            kind: e.target.value,
                                        })
                                    }
                                    aria-label={tr('Що шукаєте')}
                                    className={cn(input, 'h-9 w-auto')}
                                >
                                    {Object.entries(kinds).map(([k, label]) => (
                                        <option key={k} value={k}>
                                            {label}
                                        </option>
                                    ))}
                                </select>
                                <select
                                    value={form.platform}
                                    onChange={(e) =>
                                        setForm({
                                            ...form,
                                            platform: e.target.value,
                                        })
                                    }
                                    aria-label={tr('Платформа')}
                                    className={cn(input, 'h-9 w-auto')}
                                >
                                    <option value="">
                                        {tr('Будь-яка платформа')}
                                    </option>
                                    {Object.entries(platforms).map(
                                        ([k, label]) => (
                                            <option key={k} value={k}>
                                                {label}
                                            </option>
                                        ),
                                    )}
                                </select>
                            </div>
                            <input
                                required
                                maxLength={120}
                                value={form.title}
                                onChange={(e) =>
                                    setForm({ ...form, title: e.target.value })
                                }
                                placeholder={tr(
                                    'Наприклад: «Сім’я на 40 людей шукає новий сервер»',
                                )}
                                aria-label={tr('Заголовок')}
                                className={cn(input, 'h-9')}
                            />
                            <textarea
                                required
                                maxLength={1000}
                                rows={3}
                                value={form.body}
                                onChange={(e) =>
                                    setForm({ ...form, body: e.target.value })
                                }
                                placeholder={tr(
                                    'Склад, онлайн, що важливо: економіка, адміністрація, бізнес',
                                )}
                                aria-label={tr('Опис')}
                                className={cn(input, 'py-2')}
                            />
                            <button
                                type="submit"
                                className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                            >
                                {tr('Опублікувати')}
                            </button>
                        </form>
                    ) : (
                        <p className="mt-3 text-xs text-white/45">
                            {tr('Писати оголошення може лідер сім’ї чи клану.')}
                        </p>
                    )}
                </section>

                <div className="flex gap-1.5">
                    {[null, ...Object.keys(kinds)].map((k) => (
                        <button
                            key={k ?? 'all'}
                            type="button"
                            aria-pressed={kind === k}
                            onClick={() => setKind(k)}
                            className={cn(
                                'h-8 rounded-full px-3 text-xs',
                                kind === k
                                    ? 'bg-white/15 font-semibold text-white'
                                    : 'bg-white/5 text-white/60',
                            )}
                        >
                            {k ? kinds[k] : tr('Усі')}
                        </button>
                    ))}
                </div>

                {[...ownOpen, ...shown].length === 0 && (
                    <p className="gc-solid rounded-2xl p-6 text-center text-sm text-white/50">
                        {tr('Оголошень поки немає.')}
                    </p>
                )}
                {[...ownOpen, ...shown].map((p) => (
                    <SeekCard
                        key={p.id}
                        post={p}
                        kinds={kinds}
                        platforms={platforms}
                        servers={servers}
                        send={send}
                    />
                ))}
            </div>
        </>
    );
}

function SeekCard({
    post,
    kinds,
    platforms,
    servers,
    send,
}: {
    post: SeekPost;
    kinds: Record<string, string>;
    platforms: Record<string, string>;
    servers: Props['servers'];
    send: (
        url: string,
        body: Record<string, unknown>,
        ok: string,
    ) => Promise<boolean>;
}) {
    const [reply, setReply] = useState({
        server_id: servers[0]?.id ?? 0,
        body: '',
    });
    const answered = post.replies.map((r) => r.server?.slug);
    const canReply =
        post.status === 'open' &&
        !post.mine &&
        servers.some((s) => !answered.includes(s.slug));

    return (
        <article className="gc-solid rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/50">
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2 py-0.5 text-indigo-100">
                    {post.kind === 'business' ? (
                        <Store className="size-3" />
                    ) : (
                        <Search className="size-3" />
                    )}
                    {kinds[post.kind]}
                </span>
                {post.platform && <span>{platforms[post.platform]}</span>}
                <Link
                    href={post.author.href}
                    className="text-white/70 hover:text-white"
                >
                    {post.author.name}
                </Link>
                <span>· {timeAgo(post.created_at)}</span>
                {post.status === 'closed' && <span>· {tr('закрито')}</span>}
            </div>
            <h2 className="mt-1.5 font-display text-base font-semibold text-white">
                {post.title}
            </h2>
            <p className="mt-1 text-sm whitespace-pre-line text-white/70">
                {formatText(post.body)}
            </p>
            <p className="mt-1 text-xs text-white/45">
                {tr('Контакт:')}{' '}
                <Link
                    href={`/${post.contact.username}`}
                    className="text-white/75"
                >
                    {post.contact.name}
                </Link>
            </p>
            {post.replies.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                    {post.replies.map((r) => (
                        <li
                            key={r.id}
                            className="gc-solid-2 rounded-xl px-3 py-2 text-sm"
                        >
                            {r.server && (
                                <Link
                                    href={`/servers/${r.server.slug}`}
                                    className="font-semibold text-indigo-100"
                                >
                                    {r.server.name}
                                </Link>
                            )}
                            <span className="text-white/75">
                                {' '}
                                — {formatText(r.body)}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {canReply && (
                <form
                    className="mt-3 flex flex-wrap gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void send(
                            `/servers/seek/${post.id}/reply`,
                            reply,
                            tr('Відгук надіслано.'),
                        ).then((ok) => ok && setReply({ ...reply, body: '' }));
                    }}
                >
                    {servers.length > 1 && (
                        <select
                            value={reply.server_id}
                            onChange={(e) =>
                                setReply({
                                    ...reply,
                                    server_id: Number(e.target.value),
                                })
                            }
                            aria-label={tr('Від сервера')}
                            className={cn(input, 'h-9 w-auto')}
                        >
                            {servers.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                    )}
                    <input
                        required
                        maxLength={500}
                        value={reply.body}
                        onChange={(e) =>
                            setReply({ ...reply, body: e.target.value })
                        }
                        placeholder={tr('Що пропонує ваш сервер')}
                        aria-label={tr('Відгук')}
                        className={cn(input, 'h-9 min-w-0 flex-1')}
                    />
                    <button
                        type="submit"
                        className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold"
                    >
                        <MessageSquareReply className="size-4" />
                        {tr('Відгукнутися')}
                    </button>
                </form>
            )}
            {post.mine && post.status === 'open' && (
                <button
                    type="button"
                    onClick={() =>
                        void send(
                            `/servers/seek/${post.id}/close`,
                            {},
                            tr('Оголошення закрито.'),
                        )
                    }
                    className="mt-3 text-xs text-white/55 hover:text-white"
                >
                    {tr('Закрити оголошення')}
                </button>
            )}
        </article>
    );
}
