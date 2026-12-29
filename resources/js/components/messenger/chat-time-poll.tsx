import {
    CalendarCheck,
    CalendarClock,
    CalendarPlus,
    Check,
    Minus,
    Phone,
    Plus,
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
import { localInput } from '@/lib/call-plan';
import { dayTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { usePlugin } from '@/lib/plugins';
import {
    answerOf,
    bestOption,
    dayAfter,
    firstTimes,
    isPast,
    nextPast,
} from '@/lib/time-poll';
import type { TimeAnswer, TimePoll, TimePollOption } from '@/lib/time-poll';
import { cn } from '@/lib/utils';
import type { ChatMessage } from '@/types/messenger';

const failed = (e: Error) => toast.error(e.message);
const MAX = 8;

/** «Коли всім зручно»: тема й 2–8 варіантів часу. */
export function TimePollDialog({
    open,
    onOpenChange,
    conversationId,
    onCreated,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    conversationId: number;
    onCreated: (message: ChatMessage) => void;
}) {
    const [title, setTitle] = useState('');
    const [times, setTimes] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!open) return;
        setTitle('');
        setTimes(firstTimes(Date.now()).map(localInput));
    }, [open]);

    const filled = [...new Set(times.filter(Boolean))];
    const ready = title.trim().length >= 3 && filled.length >= 2;
    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        api<{ message: ChatMessage }>(
            'POST',
            `/messages/${conversationId}/time-polls`,
            {
                title: title.trim(),
                times: filled.map((time) => new Date(time).toISOString()),
            },
        )
            .then((d) => {
                onCreated(d.message);
                onOpenChange(false);
            })
            .catch(failed)
            .finally(() => setBusy(false));
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-md">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {tr('Коли всім зручно')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/60">
                        {tr(
                            'Час — за вашим годинником. Кожен у групі побачить свій.',
                        )}
                    </DialogDescription>
                </div>
                <form onSubmit={submit} className="space-y-3">
                    <label className="block space-y-1.5 text-sm text-white/60">
                        <span>{tr('Про що домовляємось')}</span>
                        <input
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            maxLength={120}
                            className="gc-field h-11 w-full text-white"
                        />
                    </label>
                    <div className="space-y-2">
                        {times.map((time, i) => (
                            <div key={i} className="flex gap-2">
                                <input
                                    type="datetime-local"
                                    value={time}
                                    aria-label={tr('Варіант {n}', { n: i + 1 })}
                                    onChange={(e) =>
                                        setTimes(
                                            times.map((x, k) =>
                                                k === i ? e.target.value : x,
                                            ),
                                        )
                                    }
                                    className="gc-field h-11 min-w-0 flex-1 text-white"
                                />
                                {times.length > 2 && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setTimes(
                                                times.filter((_, k) => k !== i),
                                            )
                                        }
                                        aria-label={tr('Прибрати варіант')}
                                        className="grid size-11 shrink-0 place-items-center rounded-xl text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                                    >
                                        <X className="size-4" />
                                    </button>
                                )}
                            </div>
                        ))}
                        {times.length < MAX && (
                            <button
                                type="button"
                                onClick={() => {
                                    const last = Date.parse(
                                        times[times.length - 1] ?? '',
                                    );
                                    setTimes([
                                        ...times,
                                        localInput(
                                            dayAfter(
                                                Number.isNaN(last)
                                                    ? Date.now()
                                                    : last,
                                            ),
                                        ),
                                    ]);
                                }}
                                className="inline-flex h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-primary hover:bg-[var(--gc-l3)]"
                            >
                                <Plus className="size-4" />
                                {tr('Додати час')}
                            </button>
                        )}
                    </div>
                    <button
                        type="submit"
                        disabled={busy || !ready}
                        className="h-11 w-full rounded-xl bg-primary text-sm font-semibold text-white disabled:opacity-50"
                    >
                        {tr('Запитати групу')}
                    </button>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** Час іде сам: варіант, що минув, гасне без перезавантаження. */
function useNow(poll: TimePoll): number {
    const [now, setNow] = useState(() => Date.now());
    const wait = poll.closed ? null : nextPast(poll, now);
    useEffect(() => {
        if (wait === null) return;
        const timer = window.setTimeout(
            () => setNow(Date.now()),
            Math.min(Math.max(wait, 1000), 3_600_000),
        );

        return () => window.clearTimeout(timer);
    }, [wait, now]);

    return now;
}

/** Картка: варіанти часу з відповідями, найкращий виділено; автор робить із нього дзвінок чи подію. */
export function TimePollCard({
    message,
    meId,
    canClose,
    onChange,
}: {
    message: ChatMessage;
    meId: number;
    canClose: boolean;
    onChange: (message: ChatMessage) => void;
}) {
    const poll = message.time_poll as TimePoll;
    const on = usePlugin('time_polls');
    const now = useNow(poll);
    const [busy, setBusy] = useState(false);
    const best = poll.closed ? null : bestOption(poll, now);
    const over = poll.options.every((option) => isPast(option, now));
    const live = on && !poll.closed && !over;
    const people = new Map(poll.people.map((user) => [user.id, user]));
    const send = (
        method: 'POST' | 'DELETE',
        tail = '',
        data?: Record<string, unknown>,
    ) => {
        if (busy) return;
        setBusy(true);
        api<{ message: ChatMessage }>(
            method,
            `/messages/${message.conversation_id}/messages/${message.id}/time-poll${tail}`,
            data,
        )
            .then((d) => onChange(d.message))
            .catch(failed)
            .finally(() => setBusy(false));
    };
    const answers: { key: TimeAnswer; label: string; icon: typeof Check }[] = [
        { key: 'yes', label: tr('Можу'), icon: Check },
        { key: 'maybe', label: tr('Якщо треба'), icon: Minus },
        { key: 'no', label: tr('Ні'), icon: X },
    ];
    const counts = (option: TimePollOption) =>
        [
            tr('можуть: {n}', { n: option.yes.length }),
            option.maybe.length > 0 &&
                tr('якщо треба: {n}', { n: option.maybe.length }),
        ]
            .filter(Boolean)
            .join(' · ');

    return (
        <div className="w-80 max-w-full text-white" data-time-poll>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/60">
                <CalendarClock className="size-3.5" />
                {poll.closed
                    ? poll.outcome === 'call'
                        ? tr('Час обрано, дзвінок заплановано')
                        : poll.outcome === 'event'
                          ? tr('Час обрано, подію створено')
                          : tr('Опитування закрито')
                    : over
                      ? tr('Усі варіанти минули')
                      : tr('Коли всім зручно')}
            </p>
            <p className="mt-1 font-semibold break-words">
                {formatText(message.body)}
            </p>
            {live && (
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-white/60">
                    {answers.map((answer) => (
                        <span
                            key={answer.key}
                            className="inline-flex items-center gap-1"
                        >
                            <answer.icon className="size-3" />
                            {answer.label}
                        </span>
                    ))}
                </p>
            )}
            <ul className="mt-2 space-y-1.5">
                {poll.options.map((option) => {
                    const mine = answerOf(option, meId);
                    const past = isPast(option, now);
                    const marked =
                        option.id === (poll.closed ? poll.chosen_id : best?.id);

                    return (
                        <li
                            key={option.id}
                            className={cn(
                                'flex min-h-12 flex-wrap items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-3',
                                marked ? 'bg-white/[0.16]' : 'bg-white/[0.06]',
                                !marked &&
                                    (past || poll.closed) &&
                                    'opacity-60',
                            )}
                        >
                            <span className="min-w-0 flex-1 basis-36">
                                <time
                                    dateTime={option.starts_at}
                                    className={cn(
                                        'block text-sm',
                                        marked && 'font-semibold',
                                    )}
                                >
                                    {dayTime(option.starts_at)}
                                </time>
                                <span className="block text-xs text-white/60">
                                    {marked && !poll.closed && (
                                        <b className="font-semibold text-white">
                                            {tr('Найкраще')} ·{' '}
                                        </b>
                                    )}
                                    {counts(option)}
                                </span>
                                {option.yes.length > 0 && (
                                    <span className="mt-1 flex -space-x-1.5">
                                        {option.yes.slice(0, 5).map((id) => {
                                            const user = people.get(id);

                                            return (
                                                user && (
                                                    <UserAvatar
                                                        key={id}
                                                        user={user}
                                                        size="xs"
                                                    />
                                                )
                                            );
                                        })}
                                    </span>
                                )}
                            </span>
                            {live && !past && (
                                <span className="ml-auto flex shrink-0 gap-1">
                                    {answers.map((answer) => (
                                        <button
                                            key={answer.key}
                                            type="button"
                                            disabled={busy}
                                            aria-pressed={mine === answer.key}
                                            aria-label={`${answer.label}: ${dayTime(option.starts_at)}`}
                                            title={answer.label}
                                            onClick={() =>
                                                send('POST', '', {
                                                    option: option.id,
                                                    answer:
                                                        mine === answer.key
                                                            ? null
                                                            : answer.key,
                                                })
                                            }
                                            className={cn(
                                                'grid size-9 place-items-center rounded-lg transition pointer-coarse:size-11',
                                                mine === answer.key
                                                    ? 'bg-(--gc-text) text-(--gc-l1)'
                                                    : 'text-white/70 hover:bg-white/[0.12] hover:text-white',
                                            )}
                                        >
                                            <answer.icon className="size-4" />
                                        </button>
                                    ))}
                                </span>
                            )}
                            {poll.closed && marked && (
                                <CalendarCheck className="mr-2 size-4 shrink-0" />
                            )}
                        </li>
                    );
                })}
            </ul>
            {live && message.user?.id === meId && best && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                    {(
                        [
                            ['event', tr('Створити подію'), CalendarPlus],
                            ['call', tr('Запланувати дзвінок'), Phone],
                        ] as const
                    ).map(
                        ([kind, label, Icon]) =>
                            poll.can[kind] && (
                                <button
                                    key={kind}
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                        send('POST', '/decide', {
                                            option: best.id,
                                            as: kind,
                                        })
                                    }
                                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.1] px-3 text-sm font-medium whitespace-nowrap transition hover:bg-white/[0.16]"
                                >
                                    <Icon className="size-4" />
                                    {label}
                                </button>
                            ),
                    )}
                </div>
            )}
            {live && canClose && (
                <div className="mt-1 flex justify-end">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => send('DELETE')}
                        className="flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-white/70 hover:bg-white/[0.08] hover:text-white"
                    >
                        <X className="size-3.5" />
                        {tr('Закрити опитування')}
                    </button>
                </div>
            )}
        </div>
    );
}
