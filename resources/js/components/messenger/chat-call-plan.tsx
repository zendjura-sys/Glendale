import {
    CalendarClock,
    CalendarDays,
    Check,
    Pencil,
    Phone,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { formatText } from '@/components/gc/inline-format';
import { UserAvatar } from '@/components/gc/user-avatar';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/lib/api';
import {
    localInput,
    planNextChange,
    planPhase,
    suggestedTime,
} from '@/lib/call-plan';
import type { CallPlan } from '@/lib/call-plan';
import { dayTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import { startCall, useVoice } from '@/lib/voice';
import type { ChatMessage } from '@/types/messenger';

type GroupEvent = { key: string; title: string; starts_at: string };

const failed = (e: unknown) =>
    toast.error(e instanceof Error ? e.message : tr('Не вдалося зберегти.'));

/** Новий запланований дзвінок або зміна наявного (message). */
export function CallPlanDialog({
    open,
    onOpenChange,
    conversationId,
    message,
    onSaved,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    conversationId: number;
    message?: ChatMessage;
    onSaved: (message: ChatMessage) => void;
}) {
    const [title, setTitle] = useState('');
    const [at, setAt] = useState('');
    const [events, setEvents] = useState<GroupEvent[]>([]);
    const [busy, setBusy] = useState(false);
    const startsAt = message?.call_plan?.starts_at;
    const topic = message?.body ?? '';

    useEffect(() => {
        if (!open) return;
        setTitle(topic);
        setAt(
            localInput(
                startsAt ? Date.parse(startsAt) : suggestedTime(Date.now()),
            ),
        );
        setEvents([]);
        if (startsAt) return;
        let alive = true;
        api<{ events: GroupEvent[] }>(
            'GET',
            `/messages/${conversationId}/call-plans/events`,
        )
            .then((d) => alive && setEvents(d.events))
            // Без списку подій дзвінок однаково можна запланувати.
            .catch(() => undefined);

        return () => {
            alive = false;
        };
    }, [open, conversationId, startsAt, topic]);

    const save = (data: Record<string, string>) => {
        if (busy) return;
        setBusy(true);
        api<{ message: ChatMessage }>(
            message ? 'PATCH' : 'POST',
            message
                ? `/messages/${conversationId}/messages/${message.id}/call-plan`
                : `/messages/${conversationId}/call-plans`,
            data,
        )
            .then((d) => {
                onSaved(d.message);
                onOpenChange(false);
            })
            .catch(failed)
            .finally(() => setBusy(false));
    };
    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (title.trim().length < 2 || !at) return;
        save({ title: title.trim(), at: new Date(at).toISOString() });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="gap-4 sm:max-w-md">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {message
                            ? tr('Змінити дзвінок')
                            : tr('Запланувати дзвінок')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/60">
                        {message
                            ? tr(
                                  'Якщо зміните час, учасники відповідатимуть заново.',
                              )
                            : tr(
                                  'Нагадаємо за 10 хвилин тим, хто буде. Усім одразу не дзвонимо.',
                              )}
                    </DialogDescription>
                </div>
                {events.length > 0 && (
                    <div className="space-y-1">
                        <p className="text-sm text-white/60">
                            {tr('Уже є подія? Прив’яжіть дзвінок до неї')}
                        </p>
                        {events.map((event) => (
                            <button
                                key={event.key}
                                type="button"
                                disabled={busy}
                                onClick={() => save({ event: event.key })}
                                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-1.5 text-left transition hover:bg-[var(--gc-l3)] disabled:opacity-60"
                            >
                                <CalendarDays className="size-[18px] shrink-0 text-white/60" />
                                <span className="min-w-0">
                                    <span className="block truncate text-sm text-white">
                                        {event.title}
                                    </span>
                                    <span className="block text-xs text-white/60">
                                        {dayTime(event.starts_at)}
                                    </span>
                                </span>
                            </button>
                        ))}
                    </div>
                )}
                <form onSubmit={submit} className="space-y-3">
                    <label className="block space-y-1.5 text-sm text-white/60">
                        <span>{tr('Тема')}</span>
                        <input
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            maxLength={120}
                            className="gc-field h-11 w-full text-white"
                        />
                    </label>
                    <label className="block space-y-1.5 text-sm text-white/60">
                        <span>{tr('Коли, за вашим годинником')}</span>
                        <input
                            type="datetime-local"
                            value={at}
                            onChange={(e) => setAt(e.target.value)}
                            className="gc-field h-11 w-full text-white"
                        />
                    </label>
                    <button
                        type="submit"
                        disabled={busy || title.trim().length < 2 || !at}
                        className="h-11 w-full rounded-xl bg-primary text-sm font-semibold text-white disabled:opacity-50"
                    >
                        {message ? tr('Зберегти') : tr('Запланувати')}
                    </button>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Час, який сам іде далі, щойно картка має змінитися. */
function useNow(plan: CallPlan): number {
    const [now, setNow] = useState(() => Date.now());
    const wait = planNextChange(plan, now);
    useEffect(() => {
        if (wait === null) return;
        // Таймер довший за добу браузер може заокруглити — перевіряємо частинами.
        const timer = window.setTimeout(
            () => setNow(Date.now()),
            Math.min(Math.max(wait, 1000), 3_600_000),
        );

        return () => window.clearTimeout(timer);
    }, [wait, now]);

    return now;
}

/** Картка запланованого дзвінка: тема, час, «Буду / Не зможу», у сам час — «Увійти». */
export function CallPlanCard({
    message,
    meId,
    canManage,
    onChange,
}: {
    message: ChatMessage;
    meId: number;
    canManage: boolean;
    onChange: (message: ChatMessage) => void;
}) {
    const plan = message.call_plan as CallPlan;
    const on = usePlugin('call_plans');
    const voice = useVoice();
    const phase = planPhase(plan, useNow(plan));
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const mine = plan.going_ids.includes(meId)
        ? true
        : plan.declined_ids.includes(meId)
          ? false
          : null;
    const live = on && (phase === 'soon' || phase === 'open');
    const inCall =
        voice.kind === 'call' &&
        voice.conversationId === message.conversation_id &&
        voice.status !== 'idle';
    const send = (
        method: 'POST' | 'DELETE',
        data?: Record<string, unknown>,
    ) => {
        if (busy) return;
        setBusy(true);
        api<{ message: ChatMessage }>(
            method,
            `/messages/${message.conversation_id}/messages/${message.id}/call-plan`,
            data,
        )
            .then((d) => onChange(d.message))
            .catch(failed)
            .finally(() => setBusy(false));
    };
    const answers = [
        { going: true, label: tr('Буду'), icon: Check },
        { going: false, label: tr('Не зможу'), icon: X },
    ];

    return (
        <div className="w-72 max-w-full text-white">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/60">
                <CalendarClock className="size-3.5" />
                {phase === 'cancelled'
                    ? tr('Дзвінок скасовано')
                    : phase === 'past'
                      ? tr('Дзвінок минув')
                      : tr('Запланований дзвінок')}
            </p>
            <p
                className={cn(
                    'mt-1 font-semibold break-words',
                    phase === 'cancelled' && 'text-white/60 line-through',
                )}
            >
                {formatText(message.body)}
            </p>
            <p className="mt-0.5 text-sm text-white/75">
                <time dateTime={plan.starts_at}>{dayTime(plan.starts_at)}</time>
                {plan.from_event && ` · ${tr('подія групи')}`}
            </p>

            {phase !== 'cancelled' && plan.going_ids.length > 0 && (
                <div className="mt-2 flex items-center gap-2 text-xs text-white/60">
                    <span className="flex -space-x-1.5">
                        {plan.going.map((user) => (
                            <UserAvatar key={user.id} user={user} size="xs" />
                        ))}
                    </span>
                    {tr('Будуть: {n}', { n: plan.going_ids.length })}
                </div>
            )}

            {live && phase === 'open' && (
                <button
                    type="button"
                    disabled={inCall}
                    onClick={() =>
                        void startCall(
                            {
                                id: message.conversation_id,
                                title: message.body ?? tr('Дзвінок'),
                            },
                            message.id,
                        )
                    }
                    className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-white disabled:opacity-60"
                >
                    <Phone className="size-4" />
                    {inCall ? tr('Ви в дзвінку') : tr('Увійти')}
                </button>
            )}
            {live && (
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {answers.map((answer) => (
                        <button
                            key={answer.label}
                            type="button"
                            disabled={busy}
                            aria-pressed={mine === answer.going}
                            onClick={() =>
                                send('POST', {
                                    going:
                                        mine === answer.going
                                            ? null
                                            : answer.going,
                                })
                            }
                            className={cn(
                                'flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] text-sm font-medium transition hover:bg-white/[0.14]',
                                mine === answer.going &&
                                    'bg-white/[0.18] font-semibold',
                            )}
                        >
                            {mine === answer.going && (
                                <answer.icon className="size-4" />
                            )}
                            {answer.label}
                        </button>
                    ))}
                </div>
            )}
            {live && canManage && (
                <div className="mt-1 flex justify-end gap-1 text-xs font-medium text-white/70">
                    {!plan.from_event && (
                        <button
                            type="button"
                            onClick={() => setEditing(true)}
                            className="flex h-9 items-center gap-1 rounded-lg px-2 hover:bg-white/[0.08] hover:text-white"
                        >
                            <Pencil className="size-3.5" />
                            {tr('Змінити')}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => send('DELETE')}
                        className="flex h-9 items-center gap-1 rounded-lg px-2 hover:bg-white/[0.08] hover:text-white"
                    >
                        <X className="size-3.5" />
                        {tr('Скасувати дзвінок')}
                    </button>
                </div>
            )}
            {editing && (
                <CallPlanDialog
                    open
                    onOpenChange={setEditing}
                    conversationId={message.conversation_id}
                    message={message}
                    onSaved={onChange}
                />
            )}
        </div>
    );
}
