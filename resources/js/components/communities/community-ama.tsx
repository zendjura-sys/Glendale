import { formatText } from '@/components/gc/inline-format';
import {
    ChevronUp,
    MessageCircleQuestion,
    Pin,
    Plus,
    Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { Widget } from '@/components/gc/widget';
import { api } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

type Question = {
    id: number;
    body: string;
    user: UserCard;
    votes: number;
    voted: boolean;
    answer: string | null;
    answered_at: string | null;
    pinned: boolean;
    can_delete: boolean;
};

type Ama = {
    id: number;
    title: string;
    status: 'open' | 'live' | 'done';
    starts_at: string | null;
    host: UserCard;
    can_answer: boolean;
    answered: number;
    questions: Question[];
};

type Payload = { amas: Ama[]; can_manage: boolean };

const STATUS: Record<Ama['status'], string> = {
    open: 'Збираємо питання',
    live: 'Наживо',
    done: 'Завершено',
};

function errorText(e: unknown): string {
    return e instanceof Error
        ? e.message
        : tr('Щось пішло не так. Спробуйте ще раз.');
}

/**
 * AMA спільноти (група 15): «питайте що завгодно». Питання заздалегідь, голоси за найкращі,
 * відповіді гостя закріплюються нагорі.
 */
export function CommunityAma({ slug }: { slug: string }) {
    const base = `/c/${slug}/ama`;
    const [data, setData] = useState<Payload | null>(null);
    const [creating, setCreating] = useState(false);
    const load = useCallback(
        () =>
            void api<Payload>('GET', base)
                .then(setData)
                .catch(() => setData(null)),
        [base],
    );
    useEffect(() => {
        load();
    }, [load]);

    if (!data || (data.amas.length === 0 && !data.can_manage)) return null;

    return (
        <Widget title={tr('AMA')} icon={MessageCircleQuestion}>
            <div className="space-y-4 px-1">
                {data.amas.map((ama) => (
                    <AmaCard
                        key={ama.id}
                        ama={ama}
                        base={base}
                        onChange={load}
                    />
                ))}
                {data.can_manage &&
                    (creating ? (
                        <CreateForm
                            base={base}
                            onDone={() => {
                                setCreating(false);
                                load();
                            }}
                        />
                    ) : (
                        <button
                            type="button"
                            className="gc-ghost-btn"
                            onClick={() => setCreating(true)}
                        >
                            <Plus className="size-4" />
                            {tr('Оголосити AMA')}
                        </button>
                    ))}
            </div>
        </Widget>
    );
}

function CreateForm({ base, onDone }: { base: string; onDone: () => void }) {
    const [title, setTitle] = useState('');
    const [host, setHost] = useState('');
    const [startsAt, setStartsAt] = useState('');
    const [busy, setBusy] = useState(false);
    const submit = () => {
        setBusy(true);
        api<{ message: string }>('POST', base, {
            title,
            host: host || null,
            starts_at: startsAt ? new Date(startsAt).toISOString() : null,
        })
            .then((r) => {
                toast.success(r.message);
                onDone();
            })
            .catch((e) => {
                toast.error(errorText(e));
            })
            .finally(() => setBusy(false));
    };
    return (
        <form
            className="space-y-2"
            onSubmit={(e) => {
                e.preventDefault();
                submit();
            }}
        >
            <label className="block text-xs text-[var(--gc-text-2)]">
                {tr('Тема')}
                <input
                    className="input-glass mt-1 h-10 w-full rounded-xl px-3 text-sm text-[var(--gc-text)] placeholder:text-[var(--gc-text-2)]"
                    value={title}
                    maxLength={160}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={tr('Наприклад: розробник нашого сервера')}
                    required
                />
            </label>
            <label className="block text-xs text-[var(--gc-text-2)]">
                {tr('Хто відповідає (нік, порожньо — ви)')}
                <input
                    className="input-glass mt-1 h-10 w-full rounded-xl px-3 text-sm text-[var(--gc-text)] placeholder:text-[var(--gc-text-2)]"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    placeholder="@nickname"
                />
            </label>
            <label className="block text-xs text-[var(--gc-text-2)]">
                {tr('Коли відповіді (необов’язково)')}
                <input
                    type="datetime-local"
                    className="input-glass mt-1 h-10 w-full rounded-xl px-3 text-sm text-[var(--gc-text)] placeholder:text-[var(--gc-text-2)]"
                    value={startsAt}
                    onChange={(e) => setStartsAt(e.target.value)}
                />
            </label>
            <button
                type="submit"
                className="gc-primary-btn"
                disabled={busy || title.trim().length < 3}
            >
                {tr('Оголосити')}
            </button>
        </form>
    );
}

function AmaCard({
    ama,
    base,
    onChange,
}: {
    ama: Ama;
    base: string;
    onChange: () => void;
}) {
    const [ask, setAsk] = useState('');
    const [busy, setBusy] = useState(false);
    const path = `${base}/${ama.id}`;
    const run = (
        method: 'POST' | 'PUT' | 'DELETE',
        url: string,
        body?: Record<string, unknown>,
        ok?: string,
    ) => {
        setBusy(true);
        return api(method, url, body)
            .then(() => {
                if (ok) toast.success(ok);
                onChange();
            })
            .catch((e) => {
                toast.error(errorText(e));
            })
            .finally(() => setBusy(false));
    };

    return (
        <section className="space-y-2">
            <header className="flex items-start gap-2">
                <UserAvatar user={ama.host} size="sm" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-pretty text-[var(--gc-text)]">
                        {ama.title}
                    </p>
                    <p className="text-xs text-[var(--gc-text-2)]">
                        {ama.host.name} ·{' '}
                        <span
                            className={cn(
                                ama.status === 'live' &&
                                    'text-[var(--gc-accent)]',
                            )}
                        >
                            {tr(STATUS[ama.status])}
                        </span>
                        {ama.starts_at && ama.status === 'open' && (
                            <>
                                {' · '}
                                {new Date(ama.starts_at).toLocaleString(
                                    LOCALE,
                                    {
                                        day: 'numeric',
                                        month: 'short',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                    },
                                )}
                            </>
                        )}
                    </p>
                </div>
                {ama.can_answer && ama.status !== 'done' && (
                    <button
                        type="button"
                        className="text-xs text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                        disabled={busy}
                        onClick={() =>
                            void run('PUT', `${path}/status`, {
                                status: 'done',
                            })
                        }
                    >
                        {tr('Завершити')}
                    </button>
                )}
            </header>

            {ama.status !== 'done' && (
                <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (ask.trim().length < 3) return;
                        void run(
                            'POST',
                            `${path}/questions`,
                            { body: ask },
                            tr('Питання додано.'),
                        ).then(() => setAsk(''));
                    }}
                >
                    <input
                        className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 text-sm text-[var(--gc-text)] placeholder:text-[var(--gc-text-2)]"
                        value={ask}
                        maxLength={500}
                        onChange={(e) => setAsk(e.target.value)}
                        placeholder={tr('Ваше питання…')}
                        aria-label={tr('Ваше питання')}
                    />
                    <button
                        type="submit"
                        className="gc-primary-btn"
                        disabled={busy || ask.trim().length < 3}
                    >
                        {tr('Запитати')}
                    </button>
                </form>
            )}

            {ama.questions.length === 0 ? (
                <p className="text-sm text-[var(--gc-text-2)]">
                    {tr('Питань ще немає — будьте першими.')}
                </p>
            ) : (
                <ul className="space-y-2">
                    {ama.questions.map((q) => (
                        <QuestionRow
                            key={q.id}
                            q={q}
                            ama={ama}
                            path={path}
                            busy={busy}
                            run={run}
                        />
                    ))}
                </ul>
            )}
        </section>
    );
}

function QuestionRow({
    q,
    ama,
    path,
    busy,
    run,
}: {
    q: Question;
    ama: Ama;
    path: string;
    busy: boolean;
    run: (
        method: 'POST' | 'PUT' | 'DELETE',
        url: string,
        body?: Record<string, unknown>,
        ok?: string,
    ) => Promise<void>;
}) {
    const [answering, setAnswering] = useState(false);
    const [answer, setAnswer] = useState(q.answer ?? '');
    return (
        <li
            className={cn(
                'rounded-xl border border-[var(--gc-hairline)] p-2.5',
                q.pinned && 'border-[var(--gc-accent)]/40',
            )}
        >
            <div className="flex gap-2">
                <button
                    type="button"
                    aria-pressed={q.voted}
                    aria-label={tr('Голос за питання')}
                    disabled={busy || ama.status === 'done'}
                    onClick={() =>
                        void run('POST', `${path}/questions/${q.id}/vote`)
                    }
                    className={cn(
                        'flex w-9 shrink-0 flex-col items-center rounded-lg py-1 text-xs tabular-nums',
                        q.voted
                            ? 'bg-[var(--gc-accent)]/15 text-[var(--gc-accent)]'
                            : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]',
                    )}
                >
                    <ChevronUp className="size-4" />
                    {q.votes}
                </button>
                <div className="min-w-0 flex-1">
                    <p className="text-sm text-pretty text-[var(--gc-text)]">
                        {formatText(q.body)}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--gc-text-2)]">
                        {q.user.name}
                    </p>
                    {q.answer && (
                        <div className="mt-2 rounded-lg bg-[var(--gc-hover)] p-2 text-sm text-pretty whitespace-pre-line text-[var(--gc-text)]">
                            <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-[var(--gc-accent)]">
                                <Pin className="size-3" />
                                {tr('Відповідає {name}', {
                                    name: ama.host.name,
                                })}
                            </span>
                            {formatText(q.answer)}
                        </div>
                    )}
                    {answering && (
                        <form
                            className="mt-2 space-y-2"
                            onSubmit={(e) => {
                                e.preventDefault();
                                void run(
                                    'POST',
                                    `${path}/questions/${q.id}/answer`,
                                    { answer },
                                    tr('Відповідь закріплено.'),
                                ).then(() => setAnswering(false));
                            }}
                        >
                            <textarea
                                className="input-glass w-full rounded-xl px-3 py-2 text-sm text-[var(--gc-text)]"
                                rows={3}
                                maxLength={4000}
                                value={answer}
                                onChange={(e) => setAnswer(e.target.value)}
                                aria-label={tr('Відповідь')}
                            />
                            <button
                                type="submit"
                                className="gc-primary-btn"
                                disabled={busy || answer.trim() === ''}
                            >
                                {tr('Відповісти')}
                            </button>
                        </form>
                    )}
                    <div className="mt-1 flex gap-3 text-xs">
                        {ama.can_answer && !answering && (
                            <button
                                type="button"
                                className="text-[var(--gc-accent)]"
                                onClick={() => setAnswering(true)}
                            >
                                {q.answer
                                    ? tr('Змінити відповідь')
                                    : tr('Відповісти')}
                            </button>
                        )}
                        {q.can_delete && (
                            <button
                                type="button"
                                className="inline-flex items-center gap-1 text-[var(--gc-text-2)] hover:text-red-400"
                                disabled={busy}
                                onClick={() =>
                                    void run(
                                        'DELETE',
                                        `${path}/questions/${q.id}`,
                                    )
                                }
                            >
                                <Trash2 className="size-3" />
                                {tr('Прибрати')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </li>
    );
}
