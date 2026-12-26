import { CalendarClock, CalendarDays, Check, Pencil, Phone, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Button, Field, Input, Modal, useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api } from '@/lib/api';
import { type CallPlan, localInput, planNextChange, planPhase, suggestedTime } from '@/lib/call-plan';

type Planned = { id: number; body: string | null; call_plan?: CallPlan | null };
type GroupEvent = { key: string; title: string; starts_at: string };

const site = (path: string): string => `/api/v1/site${path}`;
const planTime = (iso: string): string => new Date(iso).toLocaleString('uk-UA', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Новий запланований дзвінок або зміна наявного (message). */
export function CallPlanDialog({ conversationId, message, onClose, onSaved }: { conversationId: number; message?: Planned; onClose: () => void; onSaved: () => void }) {
    const toast = useToast();
    const startsAt = message?.call_plan?.starts_at;
    const [title, setTitle] = useState(message?.body ?? '');
    const [at, setAt] = useState(() => localInput(startsAt ? Date.parse(startsAt) : suggestedTime(Date.now())));
    const [events, setEvents] = useState<GroupEvent[]>([]);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (startsAt) return;
        // Без списку подій дзвінок однаково можна запланувати.
        void api<{ events: GroupEvent[] }>('GET', site(`/messages/${conversationId}/call-plans/events`)).then((r) => setEvents(r.events), () => undefined);
    }, [conversationId, startsAt]);
    const save = async (data: Record<string, string>): Promise<void> => {
        if (busy) return;
        setBusy(true);
        try {
            await (message ? api('PATCH', site(`/messages/${conversationId}/messages/${message.id}/call-plan`), data) : api('POST', site(`/messages/${conversationId}/call-plans`), data));
            onSaved();
            onClose();
        } catch (e) {
            toast((e as Error).message, 'error');
        } finally {
            setBusy(false);
        }
    };
    const submit = (e: FormEvent): void => {
        e.preventDefault();
        if (title.trim().length >= 2 && at) void save({ title: title.trim(), at: new Date(at).toISOString() });
    };
    return (
        <Modal title={message ? 'Змінити дзвінок' : 'Запланувати дзвінок'} onClose={onClose}>
            <p className="mb-4 text-sm text-white/70">{message ? 'Якщо зміните час, учасники відповідатимуть заново.' : 'Нагадаємо за 10 хвилин тим, хто буде. Усім одразу не дзвонимо.'}</p>
            {events.length > 0 && (
                <div className="mb-4">
                    <p className="mb-1 text-xs text-white/70">Уже є подія? Прив’яжіть дзвінок до неї</p>
                    {events.map((event) => (
                        <button key={event.key} type="button" disabled={busy} onClick={() => void save({ event: event.key })} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left hover:bg-white/[0.06]">
                            <CalendarDays size={18} className="shrink-0 text-white/65" />
                            <span className="min-w-0">
                                <span className="block truncate text-sm">{event.title}</span>
                                <span className="block text-xs text-white/65">{planTime(event.starts_at)}</span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
            <form onSubmit={submit} className="space-y-3">
                <Field label="Тема">
                    <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} autoFocus />
                </Field>
                <Field label="Коли, за вашим годинником">
                    <Input type="datetime-local" className="[color-scheme:dark]" value={at} onChange={(e) => setAt(e.target.value)} />
                </Field>
                <Button type="submit" tone="primary" disabled={busy || title.trim().length < 2 || !at}>
                    {message ? 'Зберегти' : 'Запланувати'}
                </Button>
            </form>
        </Modal>
    );
}

/** Картка запланованого дзвінка: тема, час, «Буду / Не зможу», у сам час — «Увійти». */
export function CallPlanCard({ conversationId, message, me, canManage, inCall, onEnter, onChange, onEdit }: { conversationId: number; message: Planned; me: number; canManage: boolean; inCall: boolean; onEnter: () => void; onChange: () => void; onEdit: () => void }) {
    const toast = useToast();
    const plan = message.call_plan as CallPlan;
    const [now, setNow] = useState(() => Date.now());
    const [busy, setBusy] = useState(false);
    const wait = planNextChange(plan, now);
    useEffect(() => {
        if (wait === null) return;
        const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(wait, 1000), 3_600_000));
        return () => window.clearTimeout(timer);
    }, [wait, now]);
    const phase = planPhase(plan, now);
    const live = phase === 'soon' || phase === 'open';
    const mine = plan.going_ids.includes(me) ? true : plan.declined_ids.includes(me) ? false : null;
    const send = (method: 'POST' | 'DELETE', data?: Record<string, unknown>): void => {
        setBusy(true);
        void api(method, site(`/messages/${conversationId}/messages/${message.id}/call-plan`), data)
            .then(onChange, (e: Error) => toast(e.message, 'error'))
            .finally(() => setBusy(false));
    };
    return (
        <div className="w-72 max-w-full">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/70">
                <CalendarClock size={14} />
                {phase === 'cancelled' ? 'Дзвінок скасовано' : phase === 'past' ? 'Дзвінок минув' : 'Запланований дзвінок'}
            </p>
            <p className={`mt-1 font-semibold break-words ${phase === 'cancelled' ? 'text-white/65 line-through' : ''}`}>{message.body}</p>
            <p className="text-sm text-white/80">
                {planTime(plan.starts_at)}
                {plan.from_event && ' · подія групи'}
            </p>
            {phase !== 'cancelled' && plan.going_ids.length > 0 && (
                <div className="mt-2 flex items-center gap-2 text-xs text-white/70">
                    <span className="flex -space-x-1.5">
                        {plan.going.map((user) => (
                            <Avatar key={user.id} user={user} size={22} />
                        ))}
                    </span>
                    Будуть: {plan.going_ids.length}
                </div>
            )}
            {phase === 'open' && (
                <button type="button" disabled={inCall} onClick={onEnter} className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#2f5df0] text-sm font-semibold text-[#fff] disabled:opacity-60">
                    <Phone size={16} /> {inCall ? 'Ви в дзвінку' : 'Увійти'}
                </button>
            )}
            {live && (
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {[
                        { going: true, label: 'Буду', Icon: Check },
                        { going: false, label: 'Не зможу', Icon: X },
                    ].map(({ going, label, Icon }) => (
                        <button key={label} type="button" disabled={busy} aria-pressed={mine === going} onClick={() => send('POST', { going: mine === going ? null : going })} className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm hover:bg-white/[0.14] ${mine === going ? 'bg-white/[0.18] font-semibold' : 'bg-white/[0.08] font-medium'}`}>
                            {mine === going && <Icon size={16} />}
                            {label}
                        </button>
                    ))}
                </div>
            )}
            {live && canManage && (
                <div className="mt-1 flex justify-end gap-1 text-xs font-medium text-white/75">
                    {!plan.from_event && (
                        <button type="button" onClick={onEdit} className="flex h-9 items-center gap-1 rounded-lg px-2 hover:bg-white/[0.08] hover:text-white">
                            <Pencil size={14} /> Змінити
                        </button>
                    )}
                    <button type="button" disabled={busy} onClick={() => send('DELETE')} className="flex h-9 items-center gap-1 rounded-lg px-2 hover:bg-white/[0.08] hover:text-white">
                        <X size={14} /> Скасувати дзвінок
                    </button>
                </div>
            )}
        </div>
    );
}
