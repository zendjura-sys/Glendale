import { CalendarCheck, CalendarClock, CalendarPlus, Check, Minus, Phone, Plus, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Button, Field, Input, Modal, useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api } from '@/lib/api';
import { localInput } from '@/lib/call-plan';
import { answerOf, bestOption, dayAfter, firstTimes, isPast, nextPast, type TimeAnswer, type TimePoll } from '@/lib/time-poll';

const site = (path: string): string => `/api/v1/site${path}`;
const when = (iso: string): string => new Date(iso).toLocaleString('uk-UA', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const MAX = 8;
const ANSWERS: { key: TimeAnswer; label: string; Icon: typeof Check }[] = [
    { key: 'yes', label: 'Можу', Icon: Check },
    { key: 'maybe', label: 'Якщо треба', Icon: Minus },
    { key: 'no', label: 'Ні', Icon: X },
];

/** «Коли всім зручно»: тема й 2–8 варіантів часу. */
export function TimePollDialog({ conversationId, onClose, onSaved }: { conversationId: number; onClose: () => void; onSaved: () => void }) {
    const toast = useToast();
    const [title, setTitle] = useState('');
    const [times, setTimes] = useState(() => firstTimes(Date.now()).map(localInput));
    const [busy, setBusy] = useState(false);
    const filled = [...new Set(times.filter(Boolean))];
    const ready = title.trim().length >= 3 && filled.length >= 2;
    const submit = async (e: FormEvent): Promise<void> => {
        e.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        try {
            await api('POST', site(`/messages/${conversationId}/time-polls`), { title: title.trim(), times: filled.map((time) => new Date(time).toISOString()) });
            onSaved();
            onClose();
        } catch (error) {
            toast((error as Error).message, 'error');
        } finally {
            setBusy(false);
        }
    };
    const add = (): void => {
        const last = Date.parse(times[times.length - 1] ?? '');
        setTimes([...times, localInput(dayAfter(Number.isNaN(last) ? Date.now() : last))]);
    };
    return (
        <Modal title="Коли всім зручно" onClose={onClose}>
            <p className="mb-4 text-sm text-ink/70">Час — за вашим годинником. Кожен у групі побачить свій.</p>
            <form onSubmit={(e) => void submit(e)} className="space-y-3">
                <Field label="Про що домовляємось">
                    <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <div className="space-y-2">
                    {times.map((time, i) => (
                        <div key={i} className="flex gap-2">
                            <div className="min-w-0 flex-1">
                                <Input type="datetime-local" aria-label={`Варіант ${i + 1}`} value={time} onChange={(e) => setTimes(times.map((x, k) => (k === i ? e.target.value : x)))} />
                            </div>
                            {times.length > 2 && (
                                <button type="button" aria-label="Прибрати варіант" onClick={() => setTimes(times.filter((_, k) => k !== i))} className="grid w-10 shrink-0 place-items-center rounded-xl text-ink/65 hover:bg-ink/[0.08] hover:text-ink">
                                    <X size={16} />
                                </button>
                            )}
                        </div>
                    ))}
                    {times.length < MAX && (
                        <button type="button" onClick={add} className="flex h-9 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-ink/80 hover:bg-ink/[0.08]">
                            <Plus size={16} /> Додати час
                        </button>
                    )}
                </div>
                <Button type="submit" disabled={busy || !ready}>
                    Запитати групу
                </Button>
            </form>
        </Modal>
    );
}

/** Картка: варіанти часу з відповідями; автор робить із найкращого дзвінок чи подію. */
export function TimePollCard({ conversationId, message, me, canClose, onChange }: { conversationId: number; message: { id: number; body: string | null; user: { id: number } | null; time_poll?: TimePoll | null }; me: number; canClose: boolean; onChange: () => void }) {
    const poll = message.time_poll as TimePoll;
    const toast = useToast();
    const [now, setNow] = useState(() => Date.now());
    const [busy, setBusy] = useState(false);
    const wait = poll.closed ? null : nextPast(poll, now);
    useEffect(() => {
        if (wait === null) return;
        const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(wait, 1000), 3_600_000));
        return () => clearTimeout(timer);
    }, [wait, now]);
    const best = poll.closed ? null : bestOption(poll, now);
    const over = poll.options.every((option) => isPast(option, now));
    const live = !poll.closed && !over;
    const people = new Map(poll.people.map((user) => [user.id, user]));
    const send = (method: 'POST' | 'DELETE', tail = '', data?: Record<string, unknown>): void => {
        if (busy) return;
        setBusy(true);
        void api(method, site(`/messages/${conversationId}/messages/${message.id}/time-poll${tail}`), data)
            .then(onChange, (e: Error) => toast(e.message, 'error'))
            .finally(() => setBusy(false));
    };
    return (
        <div className="w-80 max-w-full">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink/70">
                <CalendarClock size={14} />
                {poll.closed ? (poll.outcome === 'call' ? 'Час обрано, дзвінок заплановано' : poll.outcome === 'event' ? 'Час обрано, подію створено' : 'Опитування закрито') : over ? 'Усі варіанти минули' : 'Коли всім зручно'}
            </p>
            <p className="mt-1 font-semibold break-words">{message.body}</p>
            <ul className="mt-2 space-y-1.5">
                {poll.options.map((option) => {
                    const mine = answerOf(option, me);
                    const past = isPast(option, now);
                    const marked = option.id === (poll.closed ? poll.chosen_id : best?.id);
                    return (
                        <li key={option.id} className={`flex min-h-12 items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-3 ${marked ? 'bg-ink/[0.14]' : 'bg-ink/[0.06]'} ${!marked && (past || poll.closed) ? 'opacity-60' : ''}`}>
                            <span className="min-w-0 flex-1">
                                <span className={`block text-sm ${marked ? 'font-semibold' : ''}`}>{when(option.starts_at)}</span>
                                <span className="block text-xs text-ink/70">
                                    {marked && !poll.closed && <b className="text-ink">Найкраще · </b>}
                                    можуть: {option.yes.length}
                                    {option.maybe.length > 0 && ` · якщо треба: ${option.maybe.length}`}
                                </span>
                                {option.yes.length > 0 && (
                                    <span className="mt-1 flex -space-x-1.5">
                                        {option.yes.slice(0, 5).map((id) => {
                                            const user = people.get(id);
                                            return user && <Avatar key={id} user={user} size={20} />;
                                        })}
                                    </span>
                                )}
                            </span>
                            {live && !past && (
                                <span className="flex shrink-0 gap-1">
                                    {ANSWERS.map(({ key, label, Icon }) => (
                                        <button key={key} type="button" disabled={busy} title={label} aria-label={`${label}: ${when(option.starts_at)}`} aria-pressed={mine === key} onClick={() => send('POST', '', { option: option.id, answer: mine === key ? null : key })} className={`grid h-9 w-9 place-items-center rounded-lg ${mine === key ? 'bg-ink text-gc-pop' : 'text-ink/70 hover:bg-ink/[0.12] hover:text-ink'}`}>
                                            <Icon size={16} />
                                        </button>
                                    ))}
                                </span>
                            )}
                            {poll.closed && marked && <CalendarCheck size={16} className="mr-2 shrink-0" />}
                        </li>
                    );
                })}
            </ul>
            {live && message.user?.id === me && best && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                    {([['event', 'Створити подію', CalendarPlus], ['call', 'Запланувати дзвінок', Phone]] as const).map(
                        ([kind, label, Icon]) =>
                            poll.can[kind] && (
                                <button key={kind} type="button" disabled={busy} onClick={() => send('POST', '/decide', { option: best.id, as: kind })} className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-ink/[0.1] px-3 text-sm font-medium whitespace-nowrap hover:bg-ink/[0.16]">
                                    <Icon size={16} /> {label}
                                </button>
                            ),
                    )}
                </div>
            )}
            {live && canClose && (
                <div className="mt-1 flex justify-end">
                    <button type="button" disabled={busy} onClick={() => send('DELETE')} className="flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-ink/75 hover:bg-ink/[0.08] hover:text-ink">
                        <X size={14} /> Закрити опитування
                    </button>
                </div>
            )}
        </div>
    );
}
