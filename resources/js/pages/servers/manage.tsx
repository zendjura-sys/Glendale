import { formatText } from '@/components/gc/inline-format';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowLeft,
    BarChart3,
    CalendarClock,
    Check,
    ClipboardCheck,
    Handshake,
    Plus,
    Target,
    Users,
    X,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { ServerCommunityPanel } from '@/components/servers/server-community';
import { ServerPartnershipPanel } from '@/components/servers/server-partner';
import type { PartnershipData } from '@/components/servers/server-partner';
import { ServerScheduleEditor } from '@/components/servers/server-schedule';
import type { ServerScheduleData } from '@/lib/server-schedule';
import { api } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type WhitelistApp = {
    id: number;
    character_name: string;
    answers: { q: string; a: string }[];
    status: 'pending' | 'approved' | 'rejected';
    note: string | null;
    created_at: string;
    user: {
        id: number;
        name: string;
        username: string;
        avatar_url: string | null;
    };
};

type OwnerQuest = {
    id: number;
    title: string;
    description: string | null;
    kind: 'streak' | 'code' | 'server';
    target: number;
    xp: number;
    reward: string | null;
    ends_at: string | null;
    active: boolean;
    players: number;
    done: number;
    unrewarded: number;
};

type Props = {
    server: { id: number; name: string; slug: string; icon_url: string | null };
    hub: {
        bugs: { counts: { new: number } } | null;
        petitions: { items: { status: string }[] } | null;
        chronicle: { items: { status: string }[] } | null;
    };
    whitelist: {
        open: boolean;
        questions: string[];
        pending: number;
        apps: WhitelistApp[];
    } | null;
    quests: OwnerQuest[] | null;
    kinds: Record<string, string>;
    analytics: {
        days: { date: string; views: number; clicks: number }[];
        totals: Record<string, number>;
        previous_views: number;
    };
    partnership: PartnershipData | null;
    schedule: ServerScheduleData | null;
    tab: string;
};

const input =
    'input-glass w-full rounded-control px-3 py-2 text-sm text-white placeholder:text-white/30';

/** Кабінет власника сервера: огляд, заявки у вайтлист, квести, спільнота (баги, петиції, хроніка). */
export default function ServerManage(props: Props) {
    const { server, whitelist, quests } = props;
    const tabs = [
        ['overview', tr('Огляд'), BarChart3],
        ...(whitelist
            ? [['whitelist', tr('Заявки'), ClipboardCheck] as const]
            : []),
        ...(quests ? [['quests', tr('Квести'), Target] as const] : []),
        ...(props.schedule
            ? [['schedule', tr('Розклад'), CalendarClock] as const]
            : []),
        ['community', tr('Спільнота'), Users],
        ...(props.partnership
            ? [['partnership', tr('Партнерство'), Handshake] as const]
            : []),
    ] as const;
    const [tab, setTab] = useState(
        tabs.some((t) => t[0] === props.tab) ? props.tab : 'overview',
    );
    const reload = () =>
        router.reload({ only: ['whitelist', 'quests', 'hub'] });
    const send = (url: string, body: Record<string, unknown>, ok: string) =>
        api('POST', `/servers/${server.slug}${url}`, body)
            .then(() => {
                toast.success(ok);
                reload();
                return true;
            })
            .catch((e: Error) => {
                toast.error(e.message);
                return false;
            });

    return (
        <>
            <Head title={tr('Кабінет: {name}', { name: server.name })} />
            <div className="mx-auto max-w-4xl space-y-3.5">
                <Link
                    href={`/servers/${server.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm text-white/55 hover:text-white"
                >
                    <ArrowLeft className="size-4" />
                    {server.name}
                </Link>
                <h1 className="font-display text-xl font-semibold text-white">
                    {tr('Кабінет власника')}
                </h1>
                <div
                    role="tablist"
                    aria-label={tr('Кабінет власника')}
                    className="flex gap-1 overflow-x-auto"
                >
                    {tabs.map(([id, label, Icon]) => (
                        <button
                            key={id}
                            type="button"
                            role="tab"
                            aria-selected={tab === id}
                            onClick={() => setTab(id)}
                            className={cn(
                                'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm',
                                tab === id
                                    ? 'gc-on font-semibold'
                                    : 'text-white/55 hover:text-white',
                            )}
                        >
                            <Icon className="size-4" />
                            {label}
                            {id === 'whitelist' &&
                                (whitelist?.pending ?? 0) > 0 && (
                                    <span className="rounded-full bg-amber-500/25 px-1.5 text-[11px] text-amber-100">
                                        {whitelist?.pending}
                                    </span>
                                )}
                        </button>
                    ))}
                </div>
                {tab === 'overview' && <Overview {...props} go={setTab} />}
                {tab === 'whitelist' && whitelist && (
                    <Whitelist data={whitelist} send={send} />
                )}
                {tab === 'quests' && quests && (
                    <Quests quests={quests} kinds={props.kinds} send={send} />
                )}
                {tab === 'schedule' && props.schedule && (
                    <ServerScheduleEditor
                        slug={server.slug}
                        data={props.schedule}
                    />
                )}
                {tab === 'community' && (
                    <ServerCommunityPanel slug={server.slug} />
                )}
                {tab === 'partnership' && props.partnership && (
                    <ServerPartnershipPanel
                        slug={server.slug}
                        data={props.partnership}
                    />
                )}
            </div>
        </>
    );
}

function Overview({
    analytics,
    hub,
    whitelist,
    quests,
    go,
}: Props & { go: (tab: string) => void }) {
    const max = Math.max(1, ...analytics.days.map((d) => d.views));
    const counters = [
        [tr('Нові баги'), hub.bugs?.counts.new ?? 0, 'community'],
        [
            tr('Відкриті петиції'),
            hub.petitions?.items.filter((p) => p.status === 'open').length ?? 0,
            'community',
        ],
        [
            tr('Хроніка на перевірку'),
            hub.chronicle?.items.filter((c) => c.status === 'pending').length ??
                0,
            'community',
        ],
        [tr('Заявки у вайтлист'), whitelist?.pending ?? 0, 'whitelist'],
        [
            tr('Нагороди до видачі'),
            (quests ?? []).reduce((s, q) => s + q.unrewarded, 0),
            'quests',
        ],
    ] as const;
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {counters.map(([label, value, tab]) => (
                    <button
                        key={label}
                        type="button"
                        onClick={() => go(tab)}
                        className="gc-solid rounded-2xl p-3 text-left hover:bg-white/5"
                    >
                        <p className="font-display text-2xl font-semibold text-white tabular-nums">
                            {value}
                        </p>
                        <p className="text-xs text-white/55">{label}</p>
                    </button>
                ))}
            </div>
            <section className="gc-solid rounded-2xl p-4">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <h2 className="text-sm font-semibold text-white">
                        {tr('Перегляди за 30 днів')}
                    </h2>
                    <span className="text-xs text-white/55">
                        {tr('{n} переглядів · попередні 30 днів: {p}', {
                            n: analytics.totals.views ?? 0,
                            p: analytics.previous_views,
                        })}
                    </span>
                    <span className="text-xs text-white/55">
                        {tr('Голосів: {v} · Грають: {g} · Сімей: {f}', {
                            v: analytics.totals.votes ?? 0,
                            g: analytics.totals.playing ?? 0,
                            f: analytics.totals.families ?? 0,
                        })}
                    </span>
                </div>
                <div
                    className="mt-3 flex h-28 items-end gap-0.5"
                    role="img"
                    aria-label={tr('Графік переглядів')}
                >
                    {analytics.days.map((d) => (
                        <div
                            key={d.date}
                            title={`${d.date}: ${d.views}`}
                            className="flex-1 rounded-t bg-indigo-400/70"
                            style={{
                                height: `${Math.max(2, (d.views / max) * 100)}%`,
                            }}
                        />
                    ))}
                </div>
            </section>
        </div>
    );
}

type SendFn = (
    url: string,
    body: Record<string, unknown>,
    ok: string,
) => Promise<boolean>;

function Whitelist({
    data,
    send,
}: {
    data: NonNullable<Props['whitelist']>;
    send: SendFn;
}) {
    const [open, setOpen] = useState(data.open);
    const [questions, setQuestions] = useState<string[]>(
        data.questions.length > 0 ? data.questions : [''],
    );
    const [notes, setNotes] = useState<Record<number, string>>({});
    return (
        <div className="space-y-3">
            <section className="gc-solid space-y-2 rounded-2xl p-4">
                <h2 className="text-sm font-semibold text-white">
                    {tr('Анкета вайтлисту')}
                </h2>
                <label className="flex items-center gap-2 text-sm text-white/80">
                    <input
                        type="checkbox"
                        checked={open}
                        onChange={(e) => setOpen(e.target.checked)}
                    />
                    {tr('Приймати заявки')}
                </label>
                {questions.map((q, i) => (
                    <div key={i} className="flex gap-2">
                        <input
                            maxLength={200}
                            value={q}
                            onChange={(e) =>
                                setQuestions(
                                    questions.map((x, j) =>
                                        j === i ? e.target.value : x,
                                    ),
                                )
                            }
                            placeholder={tr('Питання {n}', { n: i + 1 })}
                            aria-label={tr('Питання {n}', { n: i + 1 })}
                            className={input}
                        />
                        <button
                            type="button"
                            aria-label={tr('Прибрати питання')}
                            onClick={() =>
                                setQuestions(
                                    questions.filter((_, j) => j !== i),
                                )
                            }
                            className="grid size-9 shrink-0 place-items-center rounded-xl text-white/50 hover:bg-white/10"
                        >
                            <X className="size-4" />
                        </button>
                    </div>
                ))}
                <div className="flex flex-wrap gap-2">
                    {questions.length < 10 && (
                        <button
                            type="button"
                            onClick={() => setQuestions([...questions, ''])}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/5 px-3 text-sm text-white/75"
                        >
                            <Plus className="size-4" />
                            {tr('Питання')}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() =>
                            void send(
                                '/whitelist/settings',
                                {
                                    open,
                                    questions: questions.filter(
                                        (q) => q.trim() !== '',
                                    ),
                                },
                                tr('Анкету збережено.'),
                            )
                        }
                        className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                    >
                        {tr('Зберегти')}
                    </button>
                </div>
                <p className="text-xs text-white/45">
                    {tr(
                        'Сервер перевіряє статус гравця за GC ID: GET /api/oauth/server/whitelist/{id} з ключами застосунку.',
                    )}
                </p>
            </section>
            {data.apps.length === 0 && (
                <p className="gc-solid rounded-2xl p-6 text-center text-sm text-white/50">
                    {tr('Заявок поки немає.')}
                </p>
            )}
            {data.apps.map((a) => (
                <article key={a.id} className="gc-solid rounded-2xl p-4">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold text-white">
                            {a.character_name}
                        </span>
                        <Link
                            href={`/${a.user.username}`}
                            className="text-white/60 hover:text-white"
                        >
                            {a.user.name} · GC {a.user.id}
                        </Link>
                        <span className="text-xs text-white/45">
                            {timeAgo(a.created_at)}
                        </span>
                        {a.status !== 'pending' && (
                            <span
                                className={cn(
                                    'rounded-full px-2 py-0.5 text-[11px]',
                                    a.status === 'approved'
                                        ? 'bg-emerald-500/15 text-emerald-100'
                                        : 'bg-rose-500/15 text-rose-100',
                                )}
                            >
                                {a.status === 'approved'
                                    ? tr('Схвалено')
                                    : tr('Відхилено')}
                            </span>
                        )}
                    </div>
                    <dl className="mt-2 space-y-1.5">
                        {a.answers.map((qa, i) => (
                            <div key={i}>
                                <dt className="text-xs text-white/50">
                                    {qa.q}
                                </dt>
                                <dd className="text-sm whitespace-pre-line text-white/80">
                                    {formatText(qa.a)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    {a.note && (
                        <p className="mt-2 text-xs text-white/55">
                            {formatText(a.note)}
                        </p>
                    )}
                    {a.status === 'pending' && (
                        <div className="mt-3 flex flex-wrap gap-2">
                            <input
                                maxLength={300}
                                value={notes[a.id] ?? ''}
                                onChange={(e) =>
                                    setNotes({
                                        ...notes,
                                        [a.id]: e.target.value,
                                    })
                                }
                                placeholder={tr(
                                    'Коментар гравцю (необов’язково)',
                                )}
                                aria-label={tr('Коментар гравцю')}
                                className={cn(input, 'h-9 min-w-0 flex-1 py-0')}
                            />
                            <button
                                type="button"
                                onClick={() =>
                                    void send(
                                        `/whitelist/${a.id}/decide`,
                                        {
                                            approve: true,
                                            note: notes[a.id] || null,
                                        },
                                        tr('Заявку схвалено.'),
                                    )
                                }
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 text-sm text-emerald-100"
                            >
                                <Check className="size-4" />
                                {tr('Схвалити')}
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    void send(
                                        `/whitelist/${a.id}/decide`,
                                        {
                                            approve: false,
                                            note: notes[a.id] || null,
                                        },
                                        tr('Заявку відхилено.'),
                                    )
                                }
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/5 px-3 text-sm text-white/70"
                            >
                                <X className="size-4" />
                                {tr('Відхилити')}
                            </button>
                        </div>
                    )}
                </article>
            ))}
        </div>
    );
}

function Quests({
    quests,
    kinds,
    send,
}: {
    quests: OwnerQuest[];
    kinds: Record<string, string>;
    send: SendFn;
}) {
    const empty = {
        title: '',
        description: '',
        kind: 'streak',
        target: '3',
        code: '',
        xp: '20',
        reward: '',
        ends_at: '',
    };
    const [form, setForm] = useState(empty);
    return (
        <div className="space-y-3">
            <form
                className="gc-solid space-y-2 rounded-2xl p-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    void send(
                        '/quests',
                        {
                            title: form.title,
                            description: form.description || null,
                            kind: form.kind,
                            target: Number(form.target) || 1,
                            code: form.kind === 'code' ? form.code : null,
                            xp: Number(form.xp) || 20,
                            reward: form.reward || null,
                            ends_at: form.ends_at || null,
                        },
                        tr('Квест додано.'),
                    ).then((ok) => ok && setForm(empty));
                }}
            >
                <h2 className="text-sm font-semibold text-white">
                    {tr('Новий квест')}
                </h2>
                <input
                    required
                    maxLength={120}
                    value={form.title}
                    onChange={(e) =>
                        setForm({ ...form, title: e.target.value })
                    }
                    placeholder={tr('Наприклад: «7 днів поспіль у грі»')}
                    aria-label={tr('Назва квесту')}
                    className={input}
                />
                <textarea
                    rows={2}
                    maxLength={600}
                    value={form.description}
                    onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                    }
                    placeholder={tr('Умови й підказки')}
                    aria-label={tr('Опис')}
                    className={input}
                />
                <div className="grid gap-2 sm:grid-cols-4">
                    <select
                        value={form.kind}
                        onChange={(e) =>
                            setForm({ ...form, kind: e.target.value })
                        }
                        aria-label={tr('Вид')}
                        className={input}
                    >
                        {Object.entries(kinds).map(([k, label]) => (
                            <option key={k} value={k}>
                                {label}
                            </option>
                        ))}
                    </select>
                    {form.kind === 'code' ? (
                        <input
                            required
                            minLength={4}
                            maxLength={40}
                            value={form.code}
                            onChange={(e) =>
                                setForm({ ...form, code: e.target.value })
                            }
                            placeholder={tr('Код пасхалки')}
                            aria-label={tr('Код пасхалки')}
                            className={input}
                        />
                    ) : (
                        <input
                            inputMode="numeric"
                            value={form.target}
                            onChange={(e) =>
                                setForm({
                                    ...form,
                                    target: e.target.value.replace(/\D/g, ''),
                                })
                            }
                            placeholder={
                                form.kind === 'streak'
                                    ? tr('Днів')
                                    : tr('Скільки разів')
                            }
                            aria-label={tr('Мета')}
                            className={input}
                        />
                    )}
                    <input
                        inputMode="numeric"
                        value={form.xp}
                        onChange={(e) =>
                            setForm({
                                ...form,
                                xp: e.target.value.replace(/\D/g, ''),
                            })
                        }
                        placeholder="XP"
                        aria-label={tr('XP за виконання (5–100)')}
                        className={input}
                    />
                    <input
                        type="date"
                        value={form.ends_at}
                        onChange={(e) =>
                            setForm({ ...form, ends_at: e.target.value })
                        }
                        aria-label={tr('Діє до')}
                        className={input}
                    />
                </div>
                <input
                    maxLength={120}
                    value={form.reward}
                    onChange={(e) =>
                        setForm({ ...form, reward: e.target.value })
                    }
                    placeholder={tr(
                        'Нагорода в грі (необов’язково): $5000, авто…',
                    )}
                    aria-label={tr('Нагорода в грі')}
                    className={input}
                />
                <button
                    type="submit"
                    className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                >
                    {tr('Додати квест')}
                </button>
                <p className="text-xs text-white/45">
                    {tr(
                        '«Днів поспіль» рахується з онлайну, який шле сервер (server/sync). Квести «підтверджує сервер» і нагороди — через OAuth API: server/quests/{id}/progress, server/quests/rewards.',
                    )}
                </p>
            </form>
            {quests.map((q) => (
                <article
                    key={q.id}
                    className={cn(
                        'gc-solid rounded-2xl p-4',
                        !q.active && 'opacity-60',
                    )}
                >
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">
                            {q.title}
                        </span>
                        <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-100">
                            {kinds[q.kind]}
                        </span>
                        <span className="text-xs text-white/50">
                            ID {q.id} · +{q.xp} XP
                            {q.reward ? ` · ${q.reward}` : ''}
                        </span>
                    </div>
                    <p className="mt-1 text-xs text-white/60">
                        {tr(
                            'Учасників: {p} · Виконали: {d} · Нагород до видачі: {u}',
                            { p: q.players, d: q.done, u: q.unrewarded },
                        )}
                    </p>
                    <button
                        type="button"
                        onClick={() =>
                            void send(
                                `/quests/${q.id}/toggle`,
                                { active: !q.active },
                                q.active
                                    ? tr('Квест вимкнено.')
                                    : tr('Квест увімкнено.'),
                            )
                        }
                        className="mt-2 text-xs text-white/55 hover:text-white"
                    >
                        {q.active ? tr('Вимкнути') : tr('Увімкнути')}
                    </button>
                </article>
            ))}
        </div>
    );
}
