import { formatText } from '@/components/gc/inline-format';
import { Link } from '@inertiajs/react';
import { Check, KeyRound, Loader2, Sparkles, Target } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type WhitelistInfo = {
    open: boolean;
    questions: string[];
    mine: {
        status: 'pending' | 'approved' | 'rejected';
        character_name: string;
        note: string | null;
        created_at: string;
    } | null;
    gc_id: number;
};

export type PlayerQuest = {
    id: number;
    title: string;
    description: string | null;
    kind: 'streak' | 'code' | 'server';
    target: number;
    xp: number;
    reward: string | null;
    ends_at: string | null;
    progress: number;
    completed: boolean;
    rewarded: boolean;
};

type Send = (
    path: string,
    body: Record<string, unknown>,
    ok?: string,
) => Promise<boolean>;

const input =
    'input-glass w-full rounded-control px-3 py-2 text-sm text-white placeholder:text-white/30';

const STATUS: Record<string, { label: string; tone: string }> = {
    pending: { label: 'На розгляді', tone: 'bg-amber-500/15 text-amber-100' },
    approved: { label: 'Схвалено', tone: 'bg-emerald-500/15 text-emerald-100' },
    rejected: { label: 'Відхилено', tone: 'bg-rose-500/15 text-rose-100' },
};

/** Вайтлист: анкета сервера й статус власної заявки (сервер перевіряє його за GC ID). */
export function WhitelistTab({
    data,
    send,
}: {
    data: WhitelistInfo;
    send: Send;
}) {
    const [name, setName] = useState('');
    const [answers, setAnswers] = useState<string[]>(() =>
        data.questions.map(() => ''),
    );
    const mine = data.mine;
    const canApply = data.open && (mine === null || mine.status === 'rejected');
    return (
        <div className="space-y-3">
            <p className="text-xs text-white/50">
                {tr(
                    'Ваш GC ID — {id}. Сервер перевіряє за ним, чи вас прийнято.',
                    { id: data.gc_id },
                )}
            </p>
            {mine && (
                <div className="gc-solid-2 rounded-xl p-3 text-sm">
                    <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">
                            {mine.character_name}
                        </span>
                        <span
                            className={cn(
                                'rounded-full px-2 py-0.5 text-[11px]',
                                STATUS[mine.status].tone,
                            )}
                        >
                            {tr(STATUS[mine.status].label)}
                        </span>
                    </div>
                    {mine.note && (
                        <p className="mt-1 text-white/65">
                            {formatText(mine.note)}
                        </p>
                    )}
                </div>
            )}
            {!data.open && (
                <p className="text-sm text-white/45">
                    {tr('Сервер зараз не приймає заявок у вайтлист.')}
                </p>
            )}
            {canApply && (
                <form
                    className="space-y-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void send(
                            '/whitelist',
                            { character_name: name, answers },
                            tr('Заявку надіслано.'),
                        );
                    }}
                >
                    <input
                        required
                        maxLength={60}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={tr('Ім’я персонажа')}
                        aria-label={tr('Ім’я персонажа')}
                        className={input}
                    />
                    {data.questions.map((q, i) => (
                        <label key={i} className="block space-y-1">
                            <span className="text-xs text-white/65">{q}</span>
                            <textarea
                                required
                                rows={2}
                                maxLength={1500}
                                value={answers[i] ?? ''}
                                onChange={(e) =>
                                    setAnswers(
                                        answers.map((a, j) =>
                                            j === i ? e.target.value : a,
                                        ),
                                    )
                                }
                                className={input}
                            />
                        </label>
                    ))}
                    <button
                        type="submit"
                        className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                    >
                        {tr('Подати заявку')}
                    </button>
                </form>
            )}
        </div>
    );
}

/** Квести сервера: прогрес, введення коду пасхалки, нагорода на сервері. */
export function QuestsTab({
    slug,
    quests,
    played,
    reload,
}: {
    slug: string;
    quests: PlayerQuest[];
    played: boolean;
    reload: () => void;
}) {
    const [codes, setCodes] = useState<Record<number, string>>({});
    if (quests.length === 0) {
        return (
            <p className="py-3 text-sm text-white/45">
                {tr('Власник ще не додав квестів.')}
            </p>
        );
    }
    const hint: Record<PlayerQuest['kind'], string> = {
        streak: tr('Заходьте в гру щодня — сервер рахує сам.'),
        code: tr('Знайдіть код у грі й введіть тут.'),
        server: tr('Виконання підтверджує сервер.'),
    };
    return (
        <ul className="space-y-2">
            {quests.map((q) => (
                <li key={q.id} className="gc-solid-2 rounded-xl p-3">
                    <div className="flex items-start gap-2">
                        {q.completed ? (
                            <Check className="mt-0.5 size-4 shrink-0 text-emerald-300" />
                        ) : (
                            <Target className="mt-0.5 size-4 shrink-0 text-indigo-300" />
                        )}
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white">
                                {q.title}
                            </p>
                            {q.description && (
                                <p className="text-xs text-white/60">
                                    {formatText(q.description)}
                                </p>
                            )}
                            <p className="mt-1 text-[11px] text-white/45">
                                +{q.xp} XP
                                {q.reward &&
                                    ` · ${tr('нагорода: {r}', { r: q.reward })}`}
                                {' · '}
                                {hint[q.kind]}
                            </p>
                        </div>
                        <span className="shrink-0 text-xs text-white/60 tabular-nums">
                            {q.progress}/{q.target}
                        </span>
                    </div>
                    {q.target > 1 && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                            <div
                                className="h-full rounded-full bg-indigo-400"
                                style={{
                                    width: `${Math.min(100, (q.progress / q.target) * 100)}%`,
                                }}
                            />
                        </div>
                    )}
                    {q.kind === 'code' && !q.completed && played && (
                        <div className="mt-2 flex gap-2">
                            <input
                                maxLength={40}
                                value={codes[q.id] ?? ''}
                                onChange={(e) =>
                                    setCodes({
                                        ...codes,
                                        [q.id]: e.target.value,
                                    })
                                }
                                placeholder={tr('Код з гри')}
                                aria-label={tr('Код з гри')}
                                className={cn(input, 'h-9 py-0')}
                            />
                            <button
                                type="button"
                                onClick={() =>
                                    void api<{ ok: boolean }>(
                                        'POST',
                                        `/servers/${slug}/quests/${q.id}/code`,
                                        { code: codes[q.id] ?? '' },
                                    )
                                        .then((r) => {
                                            if (r.ok) {
                                                toast.success(
                                                    tr(
                                                        'Квест виконано: +{xp} XP',
                                                        {
                                                            xp: q.xp,
                                                        },
                                                    ),
                                                );
                                                reload();
                                            } else {
                                                toast.error(
                                                    tr('Код не підходить.'),
                                                );
                                            }
                                        })
                                        .catch((e: Error) =>
                                            toast.error(e.message),
                                        )
                                }
                                className="btn-glow inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold"
                            >
                                <KeyRound className="size-4" />
                                {tr('Перевірити')}
                            </button>
                        </div>
                    )}
                </li>
            ))}
        </ul>
    );
}

/** ШІ-квента: анкета → чернетка → правка → збереження в персонажа. */
export function BackstoryTab({
    slug,
    questions,
    characters,
}: {
    slug: string;
    questions: string[];
    characters: { id: number; name: string }[];
}) {
    const [form, setForm] = useState({
        name: characters[0]?.name ?? '',
        age: '',
        occupation: '',
        traits: '',
    });
    const [answers, setAnswers] = useState<string[]>(() =>
        questions.map(() => ''),
    );
    const [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState<{ bio: string; story: string } | null>(
        null,
    );
    const [character, setCharacter] = useState(characters[0]?.id ?? 0);

    const generate = () => {
        setBusy(true);
        api<{ bio: string; story: string }>(
            'POST',
            `/servers/${slug}/backstory`,
            {
                ...form,
                age: form.age ? Number(form.age) : null,
                answers,
            },
        )
            .then(setDraft)
            .catch((e: Error) => toast.error(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <div className="space-y-2">
            <p className="text-xs text-white/50">
                {tr(
                    'ШІ напише чернетку біографії з урахуванням сервера — ви правите й зберігаєте в персонажа.',
                )}
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
                <input
                    maxLength={60}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={tr('Ім’я персонажа')}
                    aria-label={tr('Ім’я персонажа')}
                    className={input}
                />
                <input
                    inputMode="numeric"
                    maxLength={3}
                    value={form.age}
                    onChange={(e) =>
                        setForm({
                            ...form,
                            age: e.target.value.replace(/\D/g, ''),
                        })
                    }
                    placeholder={tr('Вік')}
                    aria-label={tr('Вік')}
                    className={input}
                />
                <input
                    maxLength={80}
                    value={form.occupation}
                    onChange={(e) =>
                        setForm({ ...form, occupation: e.target.value })
                    }
                    placeholder={tr('Заняття')}
                    aria-label={tr('Заняття')}
                    className={input}
                />
            </div>
            <textarea
                rows={2}
                maxLength={800}
                value={form.traits}
                onChange={(e) => setForm({ ...form, traits: e.target.value })}
                placeholder={tr('Характер, минуле, мета — кілька слів')}
                aria-label={tr('Риси персонажа')}
                className={input}
            />
            {questions.map((q, i) => (
                <label key={i} className="block space-y-1">
                    <span className="text-xs text-white/65">{q}</span>
                    <input
                        maxLength={1500}
                        value={answers[i] ?? ''}
                        onChange={(e) =>
                            setAnswers(
                                answers.map((a, j) =>
                                    j === i ? e.target.value : a,
                                ),
                            )
                        }
                        className={input}
                    />
                </label>
            ))}
            <button
                type="button"
                disabled={busy || form.name.trim() === ''}
                onClick={generate}
                className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold disabled:opacity-50"
            >
                {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                ) : (
                    <Sparkles className="size-4" />
                )}
                {draft ? tr('Написати ще раз') : tr('Написати квенту')}
            </button>
            {draft && (
                <div className="space-y-2 pt-2">
                    <textarea
                        rows={3}
                        maxLength={600}
                        value={draft.bio}
                        onChange={(e) =>
                            setDraft({ ...draft, bio: e.target.value })
                        }
                        aria-label={tr('Коротко')}
                        className={input}
                    />
                    <textarea
                        rows={10}
                        maxLength={5000}
                        value={draft.story}
                        onChange={(e) =>
                            setDraft({ ...draft, story: e.target.value })
                        }
                        aria-label={tr('Квента')}
                        className={input}
                    />
                    {characters.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                            <select
                                value={character}
                                onChange={(e) =>
                                    setCharacter(Number(e.target.value))
                                }
                                aria-label={tr('Персонаж')}
                                className={cn(input, 'h-9 w-auto py-0')}
                            >
                                {characters.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                onClick={() =>
                                    api<{ url: string }>(
                                        'POST',
                                        `/servers/${slug}/backstory/save`,
                                        {
                                            character_id: character,
                                            ...draft,
                                        },
                                    )
                                        .then(() =>
                                            toast.success(
                                                tr(
                                                    'Квенту збережено в персонажа.',
                                                ),
                                            ),
                                        )
                                        .catch((e: Error) =>
                                            toast.error(e.message),
                                        )
                                }
                                className="btn-glow h-9 rounded-xl px-3.5 text-sm font-semibold"
                            >
                                {tr('Зберегти в персонажа')}
                            </button>
                        </div>
                    ) : (
                        <p className="text-xs text-white/50">
                            {tr('Щоб зберегти квенту, спершу')}{' '}
                            <Link
                                href="/characters/create"
                                className="text-indigo-200 underline"
                            >
                                {tr('створіть персонажа')}
                            </Link>
                            .
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}

export type UptimeInfo = {
    known: boolean;
    is_up: boolean | null;
    since: string | null;
    percent: number | null;
    downs_7d: number;
    events: { up: boolean; at: string; minutes: number }[];
};

export type PingInfo = {
    players: number;
    reports: number;
    median: number | null;
    p90: number | null;
    loss: number | null;
    mine: { ping: number; loss: number; at: string } | null;
    daily:
        | {
              date: string;
              ping: number | null;
              loss: number | null;
              players: number;
          }[]
        | null;
};

const duration = (minutes: number) =>
    minutes >= 60
        ? tr('{h} год {m} хв', { h: Math.floor(minutes / 60), m: minutes % 60 })
        : tr('{m} хв', { m: minutes });

/** Стан сервера: аптайм і падіння, пінг гравців (міряє ПК-програма), публічна картка. */
export function StatusTab({
    uptime,
    ping,
    card,
}: {
    uptime: UptimeInfo | null;
    ping: PingInfo | null;
    card: { json: string; embed: string } | null;
}) {
    const fmt = (iso: string) =>
        new Date(iso).toLocaleString(LOCALE, {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
        });
    const maxPing = Math.max(1, ...(ping?.daily ?? []).map((d) => d.ping ?? 0));
    return (
        <div className="space-y-4">
            {uptime && (
                <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-3">
                        <span
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
                                uptime.is_up === null
                                    ? 'bg-white/10 text-white/60'
                                    : uptime.is_up
                                      ? 'bg-emerald-500/15 text-emerald-100'
                                      : 'bg-rose-500/15 text-rose-100',
                            )}
                        >
                            <span
                                className={cn(
                                    'size-2 rounded-full',
                                    uptime.is_up === null
                                        ? 'bg-white/40'
                                        : uptime.is_up
                                          ? 'bg-emerald-400'
                                          : 'bg-rose-400',
                                )}
                            />
                            {uptime.is_up === null
                                ? tr('Стан ще невідомий')
                                : uptime.is_up
                                  ? tr('Працює')
                                  : tr('Не працює')}
                        </span>
                        {uptime.percent !== null && (
                            <span className="text-sm text-white/75">
                                {tr('Аптайм 30 днів: {p}%', {
                                    p: uptime.percent,
                                })}
                            </span>
                        )}
                        <span className="text-sm text-white/55">
                            {tr('Падінь за 7 днів: {n}', {
                                n: uptime.downs_7d,
                            })}
                        </span>
                    </div>
                    {uptime.events.length > 0 && (
                        <ul className="space-y-1 text-sm">
                            {uptime.events.map((e) => (
                                <li
                                    key={e.at}
                                    className="flex items-center gap-2 text-white/70"
                                >
                                    <span
                                        className={cn(
                                            'size-2 shrink-0 rounded-full',
                                            e.up
                                                ? 'bg-emerald-400'
                                                : 'bg-rose-400',
                                        )}
                                    />
                                    <span className="text-white/50 tabular-nums">
                                        {fmt(e.at)}
                                    </span>
                                    {e.up
                                        ? tr('піднявся · працював {d}', {
                                              d: duration(e.minutes),
                                          })
                                        : tr('впав · лежав {d}', {
                                              d: duration(e.minutes),
                                          })}
                                </li>
                            ))}
                        </ul>
                    )}
                    <p className="text-xs text-white/45">
                        {tr(
                            'Підпишіться на сервер — напишемо, коли він знову запрацює після падіння.',
                        )}
                    </p>
                </div>
            )}
            {ping && (
                <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-white">
                        {tr('Пінг гравців за 7 днів')}
                    </h3>
                    {ping.reports === 0 ? (
                        <p className="text-sm text-white/50">
                            {tr(
                                'Ще немає замірів. Пінг міряє ПК-програма GameCon: відкрийте цей сервер у ній.',
                            )}
                        </p>
                    ) : (
                        <p className="text-sm text-white/75">
                            {tr(
                                'Медіана {m} мс · у 90% гравців до {p} мс · втрати {l}% · гравців: {n}',
                                {
                                    m: ping.median ?? '—',
                                    p: ping.p90 ?? '—',
                                    l: ping.loss ?? 0,
                                    n: ping.players,
                                },
                            )}
                        </p>
                    )}
                    {ping.mine && (
                        <p className="text-xs text-white/55">
                            {tr('Ваш останній замір: {p} мс, втрати {l}%', {
                                p: ping.mine.ping,
                                l: ping.mine.loss,
                            })}
                        </p>
                    )}
                    {ping.daily && (
                        <div>
                            <p className="text-xs text-white/50">
                                {tr('Звіт власнику: середній пінг по днях')}
                            </p>
                            <div
                                className="mt-1 flex h-20 items-end gap-1"
                                role="img"
                                aria-label={tr('Графік пінгу по днях')}
                            >
                                {ping.daily.map((d) => (
                                    <div
                                        key={d.date}
                                        title={`${d.date}: ${tr('{n} мс', { n: d.ping ?? '—' })}, ${d.loss ?? 0}%, ${d.players}`}
                                        className={cn(
                                            'flex-1 rounded-t',
                                            (d.loss ?? 0) > 5
                                                ? 'bg-rose-400/70'
                                                : 'bg-indigo-400/70',
                                        )}
                                        style={{
                                            height: `${d.ping ? Math.max(4, (d.ping / maxPing) * 100) : 2}%`,
                                        }}
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}
            {card && (
                <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-white">
                        {tr('Картка для сайту й Discord')}
                    </h3>
                    <p className="text-xs text-white/50">
                        {tr(
                            'Онлайн, аптайм і черга. JSON — для Discord-бота, віджет — для сайту сервера.',
                        )}
                    </p>
                    <code className="block rounded-lg bg-black/30 px-3 py-2 text-xs break-all text-white/80">
                        {card.json}
                    </code>
                    <code className="block rounded-lg bg-black/30 px-3 py-2 text-xs break-all text-white/80">
                        {`<iframe src="${card.embed}" width="420" height="96" style="border:0" loading="lazy"></iframe>`}
                    </code>
                </div>
            )}
        </div>
    );
}
