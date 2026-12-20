import { formatText } from '@/components/gc/inline-format';
import {
    Activity,
    Bug,
    Check,
    ClipboardCheck,
    History,
    Loader2,
    Megaphone,
    ShieldCheck,
    Sparkles,
    Target,
    ThumbsUp,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
    BackstoryTab,
    QuestsTab,
    StatusTab,
    WhitelistTab,
} from './server-player-tools';
import type {
    PingInfo,
    PlayerQuest,
    UptimeInfo,
    WhitelistInfo,
} from './server-player-tools';

type Person = { name: string; username: string };

type Hub = {
    can_manage: boolean;
    has_owner: boolean;
    played: boolean;
    petitions: {
        statuses: Record<string, string>;
        items: {
            id: number;
            title: string;
            body: string;
            status: string;
            votes: number;
            voted: boolean;
            answer: string | null;
            author: Person;
        }[];
    } | null;
    bugs: {
        statuses: Record<string, string>;
        counts: { new: number; accepted: number; fixed: number };
        items: {
            id: number;
            title: string;
            body: string;
            coords: string | null;
            image_url: string | null;
            status: string;
            owner_note: string | null;
            author: Person;
            mine: boolean;
        }[];
    } | null;
    chronicle: {
        kinds: Record<string, string>;
        items: {
            id: number;
            kind: string;
            title: string;
            body: string | null;
            happened_on: string;
            top: { name: string; slug: string; points: number }[];
            status: 'approved' | 'pending';
            author: string | null;
        }[];
    } | null;
    admin_rating: {
        months: { month: string; avg: number | null; votes: number }[];
        mine: { score: number; comment: string | null } | null;
        can_rate: boolean;
        comments: {
            name: string;
            score: number;
            comment: string;
            month: string;
        }[];
    } | null;
    whitelist: WhitelistInfo | null;
    quests: PlayerQuest[] | null;
    backstory: boolean;
    characters: { id: number; name: string }[];
    uptime: UptimeInfo | null;
    ping: PingInfo | null;
    card: { json: string; embed: string } | null;
};

const TABS = [
    'petitions',
    'bugs',
    'chronicle',
    'admin',
    'whitelist',
    'quests',
    'backstory',
    'status',
] as const;
type Tab = (typeof TABS)[number];

const BUG_TONE: Record<string, string> = {
    new: 'bg-sky-500/15 text-sky-200',
    accepted: 'bg-amber-500/15 text-amber-200',
    fixed: 'bg-emerald-500/15 text-emerald-200',
    rejected: 'bg-white/10 text-white/55',
};

const input =
    'input-glass w-full rounded-control px-3 py-2 text-sm text-white placeholder:text-white/30';

/**
 * Спільнота сервера: петиції власнику з голосами, баг-репорти зі статусами, хроніка
 * (правки гравців — через модерацію) і щомісячна оцінка адміністрації.
 */
export function ServerCommunityPanel({ slug }: { slug: string }) {
    const [hub, setHub] = useState<Hub | null>(null);
    const [tab, setTab] = useState<Tab>(() => {
        if (typeof window === 'undefined') return 'petitions';
        const q = new URLSearchParams(window.location.search).get('tab');
        return TABS.find((t) => t === q) ?? 'petitions';
    });
    const base = `/servers/${slug}`;
    const load = useCallback(() => {
        api<Hub>('GET', `${base}/community`)
            .then(setHub)
            .catch(() => setHub(null));
    }, [base]);
    useEffect(load, [load]);

    const send = (
        path: string,
        body: Record<string, unknown> | FormData,
        ok?: string,
    ) =>
        api('POST', `${base}${path}`, body)
            .then(() => {
                if (ok) toast.success(ok);
                load();
                return true;
            })
            .catch((e: Error) => {
                toast.error(e.message);
                return false;
            });

    if (hub === null) {
        return (
            <section className="gc-solid grid place-items-center rounded-2xl p-6 text-white/45">
                <Loader2 className="size-4 animate-spin" />
            </section>
        );
    }

    const tabs = (
        [
            ['petitions', tr('Петиції'), Megaphone, hub.petitions],
            ['bugs', tr('Баг-репорти'), Bug, hub.bugs],
            ['chronicle', tr('Історія'), History, hub.chronicle],
            ['admin', tr('Адміністрація'), ShieldCheck, hub.admin_rating],
            ['whitelist', tr('Вайтлист'), ClipboardCheck, hub.whitelist],
            ['quests', tr('Квести'), Target, hub.quests],
            ['backstory', tr('Квента'), Sparkles, hub.backstory || null],
            [
                'status',
                tr('Стан'),
                Activity,
                hub.uptime ?? hub.ping ?? hub.card,
            ],
        ] as const
    ).filter((t) => t[3] !== null);
    if (tabs.length === 0) return null;
    const active = tabs.some((t) => t[0] === tab) ? tab : tabs[0][0];

    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <div
                role="tablist"
                className="mb-3 flex gap-1 overflow-x-auto"
                aria-label={tr('Спільнота сервера')}
            >
                {tabs.map(([id, label, Icon]) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active === id}
                        onClick={() => setTab(id)}
                        className={cn(
                            'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm',
                            active === id
                                ? 'bg-white/10 font-semibold text-white'
                                : 'text-white/55 hover:text-white',
                        )}
                    >
                        <Icon className="size-4" />
                        {label}
                        {id === 'bugs' &&
                            hub.can_manage &&
                            (hub.bugs?.counts.new ?? 0) > 0 && (
                                <span className="rounded-full bg-sky-500/25 px-1.5 text-[11px] text-sky-100">
                                    {hub.bugs?.counts.new}
                                </span>
                            )}
                    </button>
                ))}
            </div>
            {active === 'petitions' && hub.petitions && (
                <Petitions hub={hub} send={send} />
            )}
            {active === 'bugs' && hub.bugs && <Bugs hub={hub} send={send} />}
            {active === 'chronicle' && hub.chronicle && (
                <Chronicle hub={hub} send={send} />
            )}
            {active === 'admin' && hub.admin_rating && (
                <AdminRating hub={hub} send={send} />
            )}
            {active === 'whitelist' && hub.whitelist && (
                <WhitelistTab data={hub.whitelist} send={send} />
            )}
            {active === 'quests' && hub.quests && (
                <QuestsTab
                    slug={slug}
                    quests={hub.quests}
                    played={hub.played}
                    reload={load}
                />
            )}
            {active === 'status' && (
                <StatusTab
                    uptime={hub.uptime}
                    ping={hub.ping}
                    card={hub.card}
                />
            )}
            {active === 'backstory' && hub.backstory && (
                <BackstoryTab
                    slug={slug}
                    questions={hub.whitelist?.questions ?? []}
                    characters={hub.characters}
                />
            )}
        </section>
    );
}

type Send = (
    path: string,
    body: Record<string, unknown> | FormData,
    ok?: string,
) => Promise<boolean>;

function Empty({ children }: { children: ReactNode }) {
    return <p className="py-3 text-sm text-white/45">{children}</p>;
}

function Petitions({ hub, send }: { hub: Hub; send: Send }) {
    const data = hub.petitions!;
    const [form, setForm] = useState({ title: '', body: '' });
    const [answering, setAnswering] = useState<number | null>(null);
    const [answer, setAnswer] = useState({ status: 'accepted', text: '' });
    return (
        <div className="space-y-3">
            {!hub.has_owner && (
                <p className="text-xs text-white/45">
                    {tr(
                        'Власник ще не підтвердив сервер на GameCon — петиції побачить, щойно підтвердить.',
                    )}
                </p>
            )}
            <form
                className="space-y-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    void send('/petitions', form, tr('Петицію створено.')).then(
                        (ok) => ok && setForm({ title: '', body: '' }),
                    );
                }}
            >
                <input
                    required
                    maxLength={120}
                    value={form.title}
                    onChange={(e) =>
                        setForm({ ...form, title: e.target.value })
                    }
                    placeholder={tr('Що пропонуєте змінити')}
                    aria-label={tr('Назва петиції')}
                    className={cn(input, 'h-9 py-0')}
                />
                {form.title && (
                    <>
                        <textarea
                            required
                            maxLength={1000}
                            rows={3}
                            value={form.body}
                            onChange={(e) =>
                                setForm({ ...form, body: e.target.value })
                            }
                            placeholder={tr('Чому це важливо для гравців')}
                            aria-label={tr('Текст петиції')}
                            className={input}
                        />
                        <button
                            type="submit"
                            className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                        >
                            {tr('Подати петицію')}
                        </button>
                    </>
                )}
            </form>
            {data.items.length === 0 && (
                <Empty>{tr('Петицій ще немає — запропонуйте першу.')}</Empty>
            )}
            {data.items.map((p) => (
                <article key={p.id} className="gc-solid-2 rounded-xl p-3">
                    <div className="flex items-start gap-3">
                        <button
                            type="button"
                            disabled={p.status !== 'open'}
                            aria-pressed={p.voted}
                            aria-label={tr('Підтримати петицію')}
                            onClick={() =>
                                void send(`/petitions/${p.id}/vote`, {})
                            }
                            className={cn(
                                'flex w-12 shrink-0 flex-col items-center rounded-lg py-1.5 text-xs tabular-nums',
                                p.voted
                                    ? 'bg-indigo-500/25 text-white'
                                    : 'bg-white/5 text-white/65 hover:bg-white/10',
                            )}
                        >
                            <ThumbsUp className="size-4" />
                            {p.votes}
                        </button>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-semibold text-white">
                                    {p.title}
                                </h3>
                                <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-white/60">
                                    {data.statuses[p.status]}
                                </span>
                            </div>
                            <p className="mt-1 text-sm whitespace-pre-line text-white/70">
                                {formatText(p.body)}
                            </p>
                            <p className="mt-1 text-[11px] text-white/40">
                                {p.author.name}
                            </p>
                            {p.answer && (
                                <div className="mt-2 rounded-lg border-l-2 border-indigo-400 bg-indigo-500/10 px-3 py-2 text-sm text-white/85">
                                    <span className="block text-[11px] font-semibold text-indigo-200">
                                        {tr('Відповідь власника')}
                                    </span>
                                    {formatText(p.answer)}
                                </div>
                            )}
                            {hub.can_manage &&
                                p.status === 'open' &&
                                (answering === p.id ? (
                                    <form
                                        className="mt-2 space-y-2"
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            void send(
                                                `/petitions/${p.id}/answer`,
                                                {
                                                    status: answer.status,
                                                    answer: answer.text,
                                                },
                                                tr('Відповідь опубліковано.'),
                                            ).then(
                                                (ok) =>
                                                    ok && setAnswering(null),
                                            );
                                        }}
                                    >
                                        <select
                                            value={answer.status}
                                            onChange={(e) =>
                                                setAnswer({
                                                    ...answer,
                                                    status: e.target.value,
                                                })
                                            }
                                            aria-label={tr('Рішення')}
                                            className="input-glass h-9 rounded-control px-2 text-sm text-white"
                                        >
                                            <option value="accepted">
                                                {tr('Прийнято')}
                                            </option>
                                            <option value="rejected">
                                                {tr('Відхилено')}
                                            </option>
                                            <option value="answered">
                                                {tr('Просто відповідь')}
                                            </option>
                                        </select>
                                        <textarea
                                            required
                                            rows={2}
                                            maxLength={2000}
                                            value={answer.text}
                                            onChange={(e) =>
                                                setAnswer({
                                                    ...answer,
                                                    text: e.target.value,
                                                })
                                            }
                                            placeholder={tr(
                                                'Офіційна відповідь',
                                            )}
                                            aria-label={tr(
                                                'Офіційна відповідь',
                                            )}
                                            className={input}
                                        />
                                        <button
                                            type="submit"
                                            className="btn-glow h-8 rounded-xl px-3 text-xs font-semibold"
                                        >
                                            {tr('Опублікувати відповідь')}
                                        </button>
                                    </form>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAnswer({
                                                status: 'accepted',
                                                text: '',
                                            });
                                            setAnswering(p.id);
                                        }}
                                        className="mt-2 text-xs font-semibold text-indigo-200 hover:text-white"
                                    >
                                        {tr('Відповісти офіційно')}
                                    </button>
                                ))}
                        </div>
                    </div>
                </article>
            ))}
        </div>
    );
}

function Bugs({ hub, send }: { hub: Hub; send: Send }) {
    const data = hub.bugs!;
    const [open, setOpen] = useState(false);
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/55">
                <span>
                    {tr('Нових {n} · прийнято {a} · виправлено {f}', {
                        n: data.counts.new,
                        a: data.counts.accepted,
                        f: data.counts.fixed,
                    })}
                </span>
                <span className="flex-1" />
                <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    className="btn-glow h-8 rounded-xl px-3 text-xs font-semibold"
                >
                    {tr('Повідомити про баг')}
                </button>
            </div>
            {open && (
                <form
                    className="space-y-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const fd = new FormData(e.currentTarget);
                        if (!(fd.get('image') as File | null)?.size)
                            fd.delete('image');
                        void send(
                            '/bugs',
                            fd,
                            tr('Дякуємо! Власник побачить звіт.'),
                        ).then((ok) => ok && setOpen(false));
                    }}
                >
                    <input
                        name="title"
                        required
                        maxLength={120}
                        placeholder={tr('Що зламалося')}
                        aria-label={tr('Що зламалося')}
                        className={cn(input, 'h-9 py-0')}
                    />
                    <textarea
                        name="body"
                        required
                        rows={3}
                        maxLength={1000}
                        placeholder={tr(
                            'Як відтворити: що робили, що сталося, що мало статися',
                        )}
                        aria-label={tr('Опис бага')}
                        className={input}
                    />
                    <div className="flex flex-wrap gap-2">
                        <input
                            name="coords"
                            maxLength={80}
                            placeholder={tr('Координати чи місце (X, Y, Z)')}
                            aria-label={tr('Координати')}
                            className={cn(input, 'h-9 flex-1 py-0')}
                        />
                        <label className="gc-solid-2 inline-flex h-9 cursor-pointer items-center rounded-xl px-3 text-xs text-white/70">
                            {tr('Скрін')}
                            <input
                                type="file"
                                name="image"
                                accept="image/*"
                                className="sr-only"
                            />
                        </label>
                    </div>
                    <button
                        type="submit"
                        className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                    >
                        {tr('Надіслати')}
                    </button>
                </form>
            )}
            {data.items.length === 0 && (
                <Empty>
                    {hub.can_manage
                        ? tr('Черга порожня — багів не знайдено.')
                        : tr('Ваші звіти з’являться тут разом зі статусом.')}
                </Empty>
            )}
            {data.items.map((b) => (
                <article key={b.id} className="gc-solid-2 rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="flex-1 text-sm font-semibold text-white">
                            {b.title}
                        </h3>
                        <span
                            className={cn(
                                'rounded-full px-2 py-0.5 text-[11px]',
                                BUG_TONE[b.status],
                            )}
                        >
                            {data.statuses[b.status]}
                        </span>
                    </div>
                    <p className="mt-1 text-sm whitespace-pre-line text-white/70">
                        {formatText(b.body)}
                    </p>
                    <p className="mt-1 text-[11px] text-white/40">
                        {b.author.name}
                        {b.coords && ` · ${b.coords}`}
                    </p>
                    {b.image_url && (
                        <a href={b.image_url} target="_blank" rel="noopener">
                            <img
                                src={b.image_url}
                                alt={tr('Скрін бага')}
                                className="mt-2 max-h-56 rounded-lg object-contain"
                            />
                        </a>
                    )}
                    {b.owner_note && (
                        <p className="mt-2 text-sm text-indigo-100">
                            {tr('Власник:')} {b.owner_note}
                        </p>
                    )}
                    {hub.can_manage && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {Object.entries(data.statuses)
                                .filter(([key]) => key !== b.status)
                                .map(([key, label]) => (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => {
                                            const note =
                                                key === 'new'
                                                    ? null
                                                    : window.prompt(
                                                          tr(
                                                              'Коментар гравцю (необов’язково)',
                                                          ),
                                                      );
                                            void send(`/bugs/${b.id}/status`, {
                                                status: key,
                                                note,
                                            });
                                        }}
                                        className="rounded-lg bg-white/5 px-2.5 py-1 text-xs text-white/70 hover:bg-white/10 hover:text-white"
                                    >
                                        {label}
                                    </button>
                                ))}
                        </div>
                    )}
                </article>
            ))}
        </div>
    );
}

function Chronicle({ hub, send }: { hub: Hub; send: Send }) {
    const data = hub.chronicle!;
    const [form, setForm] = useState({
        kind: 'event',
        title: '',
        body: '',
        happened_on: new Date().toISOString().slice(0, 10),
    });
    const [open, setOpen] = useState(false);
    return (
        <div className="space-y-3">
            <div className="flex items-center gap-2">
                <p className="flex-1 text-xs text-white/50">
                    {hub.can_manage
                        ? tr(
                              'Ваші записи з’являються одразу; пропозиції гравців чекають тут на перевірку.',
                          )
                        : tr(
                              'Знаєте подію, якої тут немає? Запропонуйте — власник перевірить.',
                          )}
                </p>
                <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    className="btn-glow h-8 shrink-0 rounded-xl px-3 text-xs font-semibold"
                >
                    {hub.can_manage ? tr('Додати подію') : tr('Запропонувати')}
                </button>
            </div>
            {open && (
                <form
                    className="space-y-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void send(
                            '/chronicle',
                            form,
                            hub.can_manage
                                ? tr('Додано в історію.')
                                : tr('Надіслано на перевірку.'),
                        ).then((ok) => ok && setOpen(false));
                    }}
                >
                    <div className="flex flex-wrap gap-2">
                        <select
                            value={form.kind}
                            onChange={(e) =>
                                setForm({ ...form, kind: e.target.value })
                            }
                            aria-label={tr('Тип події')}
                            className="input-glass h-9 rounded-control px-2 text-sm text-white"
                        >
                            {Object.entries(data.kinds).map(([k, label]) => (
                                <option key={k} value={k}>
                                    {label}
                                </option>
                            ))}
                        </select>
                        <input
                            type="date"
                            value={form.happened_on}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    happened_on: e.target.value,
                                })
                            }
                            aria-label={tr('Дата')}
                            className="input-glass h-9 rounded-control px-2 text-sm text-white"
                        />
                    </div>
                    <input
                        required
                        maxLength={120}
                        value={form.title}
                        onChange={(e) =>
                            setForm({ ...form, title: e.target.value })
                        }
                        placeholder={tr('Що сталося')}
                        aria-label={tr('Що сталося')}
                        className={cn(input, 'h-9 py-0')}
                    />
                    <textarea
                        rows={2}
                        maxLength={1000}
                        value={form.body}
                        onChange={(e) =>
                            setForm({ ...form, body: e.target.value })
                        }
                        placeholder={
                            form.kind === 'season'
                                ? tr(
                                      'Підсумки сезону — топ-3 сімей за місяць додасться сам',
                                  )
                                : tr('Подробиці')
                        }
                        aria-label={tr('Подробиці')}
                        className={input}
                    />
                    <button
                        type="submit"
                        className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                    >
                        {tr('Зберегти')}
                    </button>
                </form>
            )}
            {data.items.length === 0 && (
                <Empty>{tr('Історія сервера ще не написана.')}</Empty>
            )}
            <ol className="relative space-y-3 border-l border-white/10 pl-4">
                {data.items.map((e) => (
                    <li key={e.id} className="relative">
                        <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full bg-indigo-400" />
                        <p className="text-[11px] text-white/45">
                            {new Date(e.happened_on).toLocaleDateString(
                                LOCALE,
                                {
                                    day: 'numeric',
                                    month: 'long',
                                    year: 'numeric',
                                },
                            )}{' '}
                            · {data.kinds[e.kind]}
                            {e.status === 'pending' && (
                                <span className="ml-1 text-amber-200">
                                    · {tr('на перевірці')}
                                </span>
                            )}
                        </p>
                        <h3 className="text-sm font-semibold text-white">
                            {e.title}
                        </h3>
                        {e.body && (
                            <p className="text-sm whitespace-pre-line text-white/70">
                                {formatText(e.body)}
                            </p>
                        )}
                        {e.top.length > 0 && (
                            <p className="mt-1 text-xs text-amber-100">
                                {e.top
                                    .map((f, i) => `${i + 1}. ${f.name}`)
                                    .join('  ')}
                            </p>
                        )}
                        {hub.can_manage && e.status === 'pending' && (
                            <div className="mt-1.5 flex gap-1.5">
                                <button
                                    type="button"
                                    onClick={() =>
                                        void send(`/chronicle/${e.id}/decide`, {
                                            approve: true,
                                        })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-100"
                                >
                                    <Check className="size-3.5" />
                                    {tr('Додати')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        void send(`/chronicle/${e.id}/decide`, {
                                            approve: false,
                                        })
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1 text-xs text-white/60"
                                >
                                    <X className="size-3.5" />
                                    {tr('Відхилити')}
                                </button>
                            </div>
                        )}
                    </li>
                ))}
            </ol>
        </div>
    );
}

function AdminRating({ hub, send }: { hub: Hub; send: Send }) {
    const data = hub.admin_rating!;
    const [score, setScore] = useState(data.mine?.score ?? 0);
    const [comment, setComment] = useState(data.mine?.comment ?? '');
    const max = 5;
    return (
        <div className="space-y-3">
            <div className="flex h-28 items-end gap-2">
                {data.months.map((m) => (
                    <div
                        key={m.month}
                        className="flex flex-1 flex-col items-center gap-1"
                    >
                        <span className="text-xs font-semibold text-white tabular-nums">
                            {m.avg ?? '—'}
                        </span>
                        <span
                            className="w-full rounded-t-md bg-indigo-400/60"
                            style={{
                                height: `${((m.avg ?? 0) / max) * 64 + 2}px`,
                            }}
                        />
                        <span className="text-[10px] text-white/45">
                            {new Date(`${m.month}-01`).toLocaleDateString(
                                LOCALE,
                                { month: 'short' },
                            )}
                        </span>
                    </div>
                ))}
            </div>
            {data.can_rate ? (
                <form
                    className="space-y-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (score > 0)
                            void send(
                                '/admin-rating',
                                { score, comment: comment || null },
                                tr('Оцінку за цей місяць збережено.'),
                            );
                    }}
                >
                    <p className="text-sm text-white/70">
                        {tr('Як адміністрація працює цього місяця?')}
                    </p>
                    <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                            <button
                                key={n}
                                type="button"
                                aria-label={tr('{n} з 5', { n })}
                                aria-pressed={score === n}
                                onClick={() => setScore(n)}
                                className={cn(
                                    'size-9 rounded-lg text-lg',
                                    n <= score
                                        ? 'text-amber-300'
                                        : 'text-white/25 hover:text-white/50',
                                )}
                            >
                                ★
                            </button>
                        ))}
                    </div>
                    <input
                        maxLength={300}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder={tr(
                            'Що добре, що варто покращити (необов’язково)',
                        )}
                        aria-label={tr('Коментар')}
                        className={cn(input, 'h-9 py-0')}
                    />
                    <button
                        type="submit"
                        disabled={score === 0}
                        className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold disabled:opacity-50"
                    >
                        {data.mine ? tr('Оновити оцінку') : tr('Оцінити')}
                    </button>
                </form>
            ) : (
                !hub.can_manage && (
                    <p className="text-xs text-white/45">
                        {tr(
                            'Оцінити адміністрацію можна, поставивши «граю тут».',
                        )}
                    </p>
                )
            )}
            {data.comments.map((c, i) => (
                <div
                    key={i}
                    className="gc-solid-2 rounded-xl px-3 py-2 text-sm"
                >
                    <span className="text-amber-200">
                        {'★'.repeat(c.score)}
                    </span>{' '}
                    <span className="text-white/80">
                        {formatText(c.comment)}
                    </span>
                    <span className="block text-[11px] text-white/40">
                        {c.name}
                    </span>
                </div>
            ))}
        </div>
    );
}
