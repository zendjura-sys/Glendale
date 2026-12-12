import { CalendarClock, Copy, Mic, Rocket, Target, Trash2, Trophy, UserPlus, Vote, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, useToast, when } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { useNav } from '@/lib/nav';
import { CoStreamBox, type CoStreamState } from './CoStream';
import { CoverButton, type Highlight, Highlights, MediaKitButton } from './StreamerMedia';

/** LiveCast, група 8 у ПК: цілі (+ віджет для OBS/Студії), «Ставка ефіру», гості, рейд, підсумок і розклад. */

export type Goal = { kind: string; label: string; target: number; value: number; done: boolean };
export type Poll = { id: number; question: string; options: { label: string; votes: number }[]; total: number; mine: number | null; open: boolean; winner: string | null };
export type Guests = { queue: { user: User; note: string | null }[]; on_air: { user: User }[]; mine: string | null };
export type Extras = {
    goals?: Goal[];
    goal_kinds?: Record<string, string>;
    poll?: Poll | null;
    guests?: Guests | null;
    raid?: { id: number; title: string; host: User | null } | null;
    features?: { raid: boolean; poll: boolean; guests: boolean; schedule: boolean; costream?: boolean; restream?: boolean };
    costream?: CoStreamState | null;
};

const base = (id: number): string => `/api/v1/site/livecast/${id}`;
const field = 'min-w-0 rounded-lg bg-white/5 px-2 py-1.5 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-neon-cyan/50';

export function GoalBars({ goals }: { goals: Goal[] }): React.JSX.Element | null {
    if (!goals.length) return null;
    return (
        <div className="grid gap-2 sm:grid-cols-3">
            {goals.map((g) => (
                <div key={g.kind} className="rounded-xl bg-white/[0.04] px-3 py-2 ring-1 ring-white/10">
                    <div className="flex justify-between text-xs font-semibold">
                        <span className="text-white/80">{g.label}</span>
                        <span className={g.done ? 'text-emerald-300' : 'text-white/60'}>
                            {g.value} / {g.target}
                        </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                            className={`h-full rounded-full ${g.done ? 'bg-emerald-400' : 'bg-neon-cyan'}`}
                            style={{ width: `${Math.min(100, Math.round((g.value / Math.max(1, g.target)) * 100))}%` }}
                        />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function PollBox({ id, poll, host, onState }: { id: number; poll: Poll; host: boolean; onState: (s: unknown) => void }): React.JSX.Element {
    const toast = useToast();
    const call = (method: 'POST' | 'DELETE', path: string, body?: unknown): void =>
        void api(method, `${base(id)}${path}`, body)
            .then(onState)
            .catch((e: Error) => toast(e.message, 'error'));
    return (
        <div className="space-y-1.5 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
            <p className="flex items-center gap-2 text-sm font-semibold">
                <Vote size={14} className="text-neon-cyan" />
                <span className="flex-1 truncate">{poll.question}</span>
                <span className="text-xs text-white/45">{poll.open ? `${poll.total} голосів` : 'Завершено'}</span>
            </p>
            {poll.options.map((o, i) => {
                const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
                return (
                    <button
                        key={i}
                        type="button"
                        disabled={!poll.open || poll.mine !== null || host}
                        onClick={() => call('POST', '/poll/vote', { option: i })}
                        className={`relative h-8 w-full overflow-hidden rounded-lg bg-white/[0.05] px-2 text-left text-sm enabled:hover:bg-white/10 ${poll.mine === i ? 'ring-1 ring-neon-cyan' : ''}`}
                    >
                        <span className="absolute inset-y-0 left-0 bg-neon-cyan/20" style={{ width: `${pct}%` }} />
                        <span className="relative flex items-center gap-1.5">
                            {!poll.open && poll.winner === o.label && <Trophy size={12} className="text-emerald-300" />}
                            <span className="flex-1 truncate">{o.label}</span>
                            <span className="text-white/60">{pct}%</span>
                        </span>
                    </button>
                );
            })}
            {host && poll.open && (
                <Button small tone="ghost" onClick={() => call('DELETE', '/poll')}>
                    Підбити підсумок зараз
                </Button>
            )}
        </div>
    );
}

/** Глядач у ПК: цілі, «Ставка», проситися в ефір, банер рейду. */
export function ViewerExtras({ id, state, onState }: { id: number; state: Extras & { broadcast: { status: string } }; onState: (s: unknown) => void }): React.JSX.Element {
    const toast = useToast();
    const nav = useNav();
    const live = state.broadcast.status === 'live';
    const mine = state.guests?.mine;
    const guest = (method: 'POST' | 'DELETE'): void =>
        void api(method, `${base(id)}/guests`, method === 'POST' ? { camera: false } : undefined)
            .then(onState)
            .catch((e: Error) => toast(e.message, 'error'));
    return (
        <div className="space-y-2">
            <GoalBars goals={state.goals ?? []} />
            {live && state.poll && <PollBox id={id} poll={state.poll} host={false} onState={onState} />}
            {live && state.features?.guests && state.guests && (
                <div className="flex items-center gap-2 text-sm">
                    <Mic size={14} className="text-neon-cyan" />
                    {state.guests.on_air.length > 0 && <span className="text-white/60">В ефірі: {state.guests.on_air.map((g) => g.user.name).join(', ')}</span>}
                    <span className="ml-auto" />
                    {mine === 'on_air' ? (
                        <Button small tone="ghost" onClick={() => guest('DELETE')}>
                            Вийти з ефіру
                        </Button>
                    ) : mine === 'waiting' ? (
                        <Button small tone="ghost" onClick={() => guest('DELETE')}>
                            У черзі · скасувати
                        </Button>
                    ) : (
                        <Button small tone="ghost" onClick={() => guest('POST')}>
                            <UserPlus size={14} /> Проситися в ефір
                        </Button>
                    )}
                </div>
            )}
            {state.raid && (
                <button
                    type="button"
                    onClick={() => nav.go(`/livecast/${state.raid?.id}`)}
                    className="flex w-full items-center gap-2 rounded-xl bg-neon-violet/15 p-3 text-left text-sm ring-1 ring-neon-violet/40"
                >
                    <Rocket size={16} /> Рейд! Ефір продовжується у {state.raid.host?.name ?? state.raid.title} — перейти
                </button>
            )}
        </div>
    );
}

/** Ведучий у Студії: цілі з віджетом, «Ставка ефіру», черга гостей, рейд. */
export function HostExtras({ id, onRaid }: { id: number; onRaid: (target: number) => void }): React.JSX.Element {
    const toast = useToast();
    const [state, setState] = useState<Extras | null>(null);
    const [goals, setGoals] = useState<{ kind: string; target: number }[] | null>(null);
    const [question, setQuestion] = useState('');
    const [options, setOptions] = useState('');
    const [targets, setTargets] = useState<{ id: number; title: string; host: User | null; friend: boolean }[] | null>(null);
    const widget = `https://gamecon.online/embed/livecast/${id}/goals`;

    useEffect(() => {
        let stop = false;
        const tick = async (): Promise<void> => {
            const s = await api<Extras>('GET', `${base(id)}/state`).catch(() => null);
            if (s && !stop) setState(s);
        };
        void tick();
        const t = window.setInterval(tick, 4000);
        return () => {
            stop = true;
            window.clearInterval(t);
        };
    }, [id]);

    const call = (method: 'POST' | 'DELETE' | 'PUT', path: string, body?: unknown): Promise<void> =>
        api<Extras>(method, `${base(id)}${path}`, body)
            .then(setState)
            .catch((e: Error) => toast(e.message, 'error'));

    if (!state) return <div />;
    const kinds = state.goal_kinds ?? {};
    const rows = goals ?? (state.goals ?? []).map((g) => ({ kind: g.kind, target: g.target }));

    return (
        <div className="space-y-2 overflow-y-auto rounded-2xl bg-obsidian p-3 text-sm ring-1 ring-white/10">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-white/50 uppercase">
                <Target size={12} /> Цілі ефіру
                <button
                    type="button"
                    title="Додайте в OBS чи Студію як браузерне джерело"
                    onClick={() => {
                        void navigator.clipboard.writeText(widget);
                        toast('Посилання на віджет скопійовано');
                    }}
                    className="ml-auto flex items-center gap-1 normal-case text-neon-cyan"
                >
                    <Copy size={12} /> Віджет
                </button>
            </div>
            <GoalBars goals={state.goals ?? []} />
            {rows.map((r, i) => (
                <div key={i} className="flex gap-1.5">
                    <select className={`${field} flex-1`} value={r.kind} onChange={(e) => setGoals(rows.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))}>
                        {Object.entries(kinds).map(([k, label]) => (
                            <option key={k} value={k}>
                                {label}
                            </option>
                        ))}
                    </select>
                    <input
                        className={`${field} w-20`}
                        type="number"
                        min={1}
                        value={r.target}
                        onChange={(e) => setGoals(rows.map((x, j) => (j === i ? { ...x, target: Number(e.target.value) } : x)))}
                    />
                    <button type="button" aria-label="Прибрати" onClick={() => setGoals(rows.filter((_, j) => j !== i))} className="text-white/50 hover:text-white">
                        <X size={14} />
                    </button>
                </div>
            ))}
            <div className="flex gap-1.5">
                {rows.length < 3 && (
                    <Button small tone="ghost" onClick={() => setGoals([...rows, { kind: Object.keys(kinds).find((k) => !rows.some((r) => r.kind === k)) ?? 'likes', target: 50 }])}>
                        + Ціль
                    </Button>
                )}
                {goals && (
                    <Button small tone="primary" onClick={() => void call('PUT', '/goals', { goals }).then(() => setGoals(null))}>
                        Зберегти цілі
                    </Button>
                )}
            </div>

            {state.features?.poll && (
                <>
                    <div className="flex items-center gap-2 pt-1 text-xs font-semibold tracking-wide text-white/50 uppercase">
                        <Vote size={12} /> «Ставка ефіру»
                    </div>
                    {state.poll ? (
                        <PollBox id={id} poll={state.poll} host onState={(s) => setState(s as Extras)} />
                    ) : (
                        <form
                            className="space-y-1.5"
                            onSubmit={(e) => {
                                e.preventDefault();
                                const list = options
                                    .split(/[\n,]/)
                                    .map((o) => o.trim())
                                    .filter(Boolean)
                                    .slice(0, 5);
                                if (list.length < 2) return toast('Потрібно 2–5 варіантів', 'error');
                                void call('POST', '/poll', { question, options: list, minutes: 3 }).then(() => {
                                    setQuestion('');
                                    setOptions('');
                                });
                            }}
                        >
                            <input className={`${field} w-full`} placeholder="У що граю далі?" value={question} maxLength={120} onChange={(e) => setQuestion(e.target.value)} />
                            <input className={`${field} w-full`} placeholder="Варіанти через кому" value={options} onChange={(e) => setOptions(e.target.value)} />
                            <Button small tone="primary" type="submit">
                                Запустити на 3 хв
                            </Button>
                        </form>
                    )}
                </>
            )}

            {state.features?.guests && state.guests && (
                <>
                    <div className="flex items-center gap-2 pt-1 text-xs font-semibold tracking-wide text-white/50 uppercase">
                        <Mic size={12} /> Гості в ефірі
                    </div>
                    {state.guests.on_air.map((g) => (
                        <div key={g.user.id} className="flex items-center gap-2">
                            <Avatar user={g.user} size={22} />
                            <span className="flex-1 truncate text-emerald-200">{g.user.name}</span>
                            <button type="button" aria-label="Прибрати з ефіру" onClick={() => void call('DELETE', `/guests/${g.user.id}`)} className="text-white/50 hover:text-white">
                                <X size={14} />
                            </button>
                        </div>
                    ))}
                    {state.guests.queue.length === 0 && <p className="text-xs text-white/40">Поки ніхто не проситься в ефір.</p>}
                    {state.guests.queue.map((g) => (
                        <div key={g.user.id} className="flex items-center gap-2">
                            <Avatar user={g.user} size={22} />
                            <span className="flex-1 truncate">{g.user.name}</span>
                            <Button small tone="primary" onClick={() => void call('POST', `/guests/${g.user.id}`)}>
                                Покликати
                            </Button>
                        </div>
                    ))}
                </>
            )}

            {state.features?.costream && state.costream && <CoStreamBox id={id} costream={state.costream} onState={(s) => setState(s as Extras)} />}

            {state.features?.raid && (
                <>
                    <div className="flex items-center gap-2 pt-1 text-xs font-semibold tracking-wide text-white/50 uppercase">
                        <Rocket size={12} /> Рейд
                    </div>
                    {targets === null ? (
                        <Button
                            small
                            tone="ghost"
                            onClick={() =>
                                void api<{ targets: NonNullable<typeof targets> }>('GET', `${base(id)}/raid-targets`).then(
                                    (r) => setTargets(r.targets),
                                    (e: Error) => toast(e.message, 'error'),
                                )
                            }
                        >
                            Обрати, кого рейдити
                        </Button>
                    ) : targets.length === 0 ? (
                        <p className="text-xs text-white/40">Зараз більше ніхто не в ефірі.</p>
                    ) : (
                        targets.map((t) => (
                            <div key={t.id} className="flex items-center gap-2">
                                {t.host && <Avatar user={t.host} size={22} />}
                                <span className="flex-1 truncate">
                                    {t.title} · {t.host?.name}
                                    {t.friend ? ' · друг' : ''}
                                </span>
                                <Button
                                    small
                                    tone="primary"
                                    onClick={() =>
                                        void api('POST', `${base(id)}/raid`, { target: t.id }).then(
                                            () => onRaid(t.id),
                                            (e: Error) => toast(e.message, 'error'),
                                        )
                                    }
                                >
                                    Рейдити
                                </Button>
                            </div>
                        ))
                    )}
                </>
            )}
        </div>
    );
}

type Summary = { duration_minutes: number; peak_viewers: number; likes: number; chat: number; gifts: number; subscribers: number; goals: Goal[]; highlights?: Highlight[] | null; cover?: string | null };

/** Після ефіру: підсумок і «Поділитися в стрічці». */
export function StreamSummary({ id, onClose }: { id: number; onClose: () => void }): React.JSX.Element | null {
    const toast = useToast();
    const [s, setS] = useState<Summary | null>(null);
    const [posted, setPosted] = useState(false);
    useEffect(() => {
        void api<{ summary: Summary }>('GET', `${base(id)}/summary`).then(
            (r) => setS(r.summary),
            () => undefined,
        );
    }, [id]);
    if (!s) return null;
    const stats: [string, number][] = [
        ['хвилин', s.duration_minutes],
        ['глядачів на піку', s.peak_viewers],
        ['вподобань', s.likes],
        ['повідомлень', s.chat],
        ['подарунків', s.gifts],
        ['нових підписників', s.subscribers],
    ];
    return (
        <div className="space-y-3 rounded-2xl bg-obsidian p-4 ring-1 ring-white/10">
            <div className="flex items-center">
                <p className="flex-1 font-semibold">Підсумок ефіру</p>
                <button type="button" aria-label="Закрити" onClick={onClose} className="text-white/50 hover:text-white">
                    <X size={16} />
                </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
                {stats.map(([label, n]) => (
                    <div key={label} className="rounded-xl bg-white/[0.04] px-3 py-2">
                        <p className="text-lg font-bold">{n}</p>
                        <p className="text-xs text-white/50">{label}</p>
                    </div>
                ))}
            </div>
            <GoalBars goals={s.goals} />
            {s.highlights && <Highlights id={id} initial={s.highlights} />}
            {s.cover && <img src={s.cover} alt="" className="aspect-video w-full rounded-xl object-cover" />}
            <div className="flex flex-wrap gap-2">
                <CoverButton target="livecast" id={id} onDone={(url) => setS({ ...s, cover: url })} />
                <MediaKitButton />
            </div>
            <Button
                tone="primary"
                disabled={posted}
                onClick={() =>
                    void api('POST', `${base(id)}/summary/publish`).then(
                        () => setPosted(true),
                        (e: Error) => toast(e.message, 'error'),
                    )
                }
            >
                {posted ? 'Опубліковано в стрічці' : 'Поділитися в стрічці'}
            </Button>
        </div>
    );
}

type Item = { id: number; title: string; starts_at: string; announced: boolean; host: User };

/** Розклад ефірів: найближчі в усіх + свій, з автоанонсом за годину. */
export function ScheduleCard(): React.JSX.Element {
    const toast = useToast();
    const [data, setData] = useState<{ mine: Item[]; upcoming: Item[] } | null>(null);
    const [title, setTitle] = useState('');
    const [at, setAt] = useState('');
    useEffect(() => {
        void api<{ mine: Item[]; upcoming: Item[] }>('GET', '/api/v1/site/livecast/schedule').then(setData, () => setData(null));
    }, []);
    if (!data) return <></>;
    const call = (method: 'POST' | 'DELETE', path: string, body?: unknown): void =>
        void api<{ mine: Item[]; upcoming: Item[] }>(method, `/api/v1/site/livecast/schedule${path}`, body).then(setData, (e: Error) => toast(e.message, 'error'));
    const mineIds = new Set(data.mine.map((m) => m.id));
    return (
        <Card title="Розклад ефірів">
            <div className="space-y-2 text-sm">
                {[...data.mine, ...data.upcoming.filter((u) => !mineIds.has(u.id))].map((s) => (
                    <div key={s.id} className="flex items-center gap-2">
                        <Avatar user={s.host} size={24} />
                        <span className="min-w-0 flex-1 truncate">
                            {s.title} <span className="text-white/45">· {when(s.starts_at)}</span>
                        </span>
                        {mineIds.has(s.id) && (
                            <button type="button" aria-label="Скасувати" onClick={() => call('DELETE', `/${s.id}`)} className="text-white/50 hover:text-white">
                                <Trash2 size={14} />
                            </button>
                        )}
                    </div>
                ))}
                <form
                    className="space-y-1.5 pt-1"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (!title.trim() || !at) return;
                        call('POST', '', { title, starts_at: new Date(at).toISOString() });
                        setTitle('');
                        setAt('');
                    }}
                >
                    <input className={`${field} w-full`} placeholder="Назва ефіру" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
                    <input className={`${field} w-full`} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
                    <Button small tone="primary" type="submit">
                        <CalendarClock size={14} /> Запланувати
                    </Button>
                    <p className="text-xs text-white/40">За годину до старту — анонс у стрічці, Discord і Telegram, друзям — сповіщення.</p>
                </form>
            </div>
        </Card>
    );
}
