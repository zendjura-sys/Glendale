import {
    Bell,
    BellRing,
    Eraser,
    Pencil,
    Plus,
    RotateCw,
    Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { formatText } from '@/components/gc/inline-format';
import { api } from '@/lib/api';
import { localInput } from '@/lib/call-plan';
import { dayTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { countdown, kindLabel, repeatLabel } from '@/lib/server-schedule';
import type { ScheduleItem, ServerScheduleData } from '@/lib/server-schedule';
import { cn } from '@/lib/utils';

type Card = { schedule: ServerScheduleData };

/** Годинник іде щосекунди лише тоді, коли до початку менше години. */
function useNow(items: ScheduleItem[]) {
    const [now, setNow] = useState(() => Date.now());
    const first = items[0]?.next_at;
    const soon =
        first !== undefined && new Date(first).getTime() - now < 3_660_000;
    useEffect(() => {
        if (first === undefined) return;
        const timer = setInterval(
            () => setNow(Date.now()),
            soon ? 1000 : 30_000,
        );
        return () => clearInterval(timer);
    }, [first, soon]);
    return now;
}

function Row({ item, now }: { item: ScheduleItem; now: number }) {
    const Icon = item.kind === 'wipe' ? Eraser : RotateCw;
    const left = countdown(item.next_at, now);
    return (
        <>
            <span
                className={cn(
                    'grid size-10 shrink-0 place-items-center rounded-xl',
                    item.kind === 'wipe'
                        ? 'bg-amber-500/15 text-amber-300'
                        : 'bg-sky-500/15 text-sky-300',
                )}
            >
                <Icon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 basis-40">
                <p className="text-sm font-semibold text-white">
                    {kindLabel(item.kind)}
                    <span className="ml-1.5 font-normal text-white/60">
                        {repeatLabel(item.repeats)}
                    </span>
                </p>
                <p className="text-[13px] text-white/60">
                    {dayTime(item.next_at)}
                </p>
                {item.note && (
                    <p className="mt-0.5 text-[13px] break-words text-white/75">
                        {formatText(item.note)}
                    </p>
                )}
            </div>
            <p className="font-display text-lg font-semibold text-white tabular-nums">
                {left ?? tr('Саме зараз')}
            </p>
        </>
    );
}

/** Рестарти й вайпи на сторінці сервера: відлік і згода на нагадування про вайп. */
export function ServerSchedule({
    slug,
    data,
}: {
    slug: string;
    data: ServerScheduleData;
}) {
    const [card, setCard] = useState(data);
    const [busy, setBusy] = useState(false);
    useEffect(() => setCard(data), [data]);
    const now = useNow(card.items);
    if (card.items.length === 0) return null;
    const wipe = card.items.some((i) => i.kind === 'wipe');
    const toggle = () => {
        setBusy(true);
        const on = !card.alerts;
        api<Card>('POST', `/servers/${slug}/schedule/alerts`, { on })
            .then((d) => {
                setCard(d.schedule);
                toast.success(
                    on
                        ? tr('Нагадаємо за 30 хвилин. Сервер — у збережених.')
                        : tr('Нагадувати не будемо.'),
                );
            })
            .catch((e: Error) => toast.error(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <section className="gc-solid rounded-2xl p-3.5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="flex-1 font-display text-lg font-semibold text-white">
                    {tr('Рестарти й вайпи')}
                </h2>
                {wipe && (
                    <button
                        type="button"
                        aria-pressed={card.alerts}
                        disabled={busy}
                        onClick={toggle}
                        className={cn(
                            'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium disabled:opacity-60',
                            card.alerts
                                ? 'bg-(--gc-text) text-(--gc-l1)'
                                : 'bg-[var(--gc-l3)] text-white hover:brightness-110',
                        )}
                    >
                        {card.alerts ? (
                            <BellRing className="size-4" />
                        ) : (
                            <Bell className="size-4" />
                        )}
                        {card.alerts
                            ? tr('Нагадаємо про вайп')
                            : tr('Нагадати про вайп')}
                    </button>
                )}
            </div>
            <ul className="space-y-3">
                {card.items.map((item) => (
                    <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1"
                    >
                        <Row item={item} now={now} />
                    </li>
                ))}
            </ul>
        </section>
    );
}

const field = 'gc-field h-11 w-full text-white';

type Draft = {
    id: number | null;
    kind: ScheduleItem['kind'];
    repeats: ScheduleItem['repeats'];
    at: string;
    note: string;
};

const blank = (): Draft => {
    const at = new Date(Date.now() + 86_400_000);
    at.setMinutes(0, 0, 0);
    return {
        id: null,
        kind: 'restart',
        repeats: 'once',
        at: localInput(at.getTime()),
        note: '',
    };
};

function Choice<T extends string>({
    label,
    value,
    options,
    onChange,
}: {
    label: string;
    value: T;
    options: { id: T; label: string }[];
    onChange: (value: T) => void;
}) {
    return (
        <fieldset className="space-y-1.5">
            <legend className="text-sm text-white/60">{label}</legend>
            <div className="flex flex-wrap gap-1.5">
                {options.map((o) => (
                    <button
                        key={o.id}
                        type="button"
                        aria-pressed={value === o.id}
                        onClick={() => onChange(o.id)}
                        className={cn(
                            'h-10 rounded-xl px-3.5 text-sm font-medium',
                            value === o.id
                                ? 'bg-(--gc-text) text-(--gc-l1)'
                                : 'bg-[var(--gc-l3)] text-white/75 hover:text-white',
                        )}
                    >
                        {o.label}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

/** Кабінет власника: скласти, перенести або скасувати рестарт чи вайп. */
export function ServerScheduleEditor({
    slug,
    data,
}: {
    slug: string;
    data: ServerScheduleData;
}) {
    const [card, setCard] = useState(data);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [busy, setBusy] = useState(false);
    const now = useNow(card.items);
    if (!card.verified)
        return (
            <p className="gc-solid rounded-2xl p-4 text-sm text-white/70">
                {tr(
                    'Розклад рестартів і вайпів відкриється, коли ви підтвердите сервер на його сторінці.',
                )}
            </p>
        );

    const run = (request: Promise<Card>, ok: string) => {
        setBusy(true);
        request
            .then((d) => {
                setCard(d.schedule);
                setDraft(null);
                toast.success(ok);
            })
            .catch((e: Error) => toast.error(e.message))
            .finally(() => setBusy(false));
    };
    const save = (e: FormEvent) => {
        e.preventDefault();
        if (!draft || !draft.at || busy) return;
        const body = {
            kind: draft.kind,
            repeats: draft.repeats,
            at: new Date(draft.at).toISOString(),
            note: draft.note.trim() || null,
        };
        run(
            draft.id === null
                ? api<Card>('POST', `/servers/${slug}/schedule`, body)
                : api<Card>(
                      'PUT',
                      `/servers/${slug}/schedule/${draft.id}`,
                      body,
                  ),
            draft.id === null ? tr('Додано в розклад.') : tr('Збережено.'),
        );
    };

    return (
        <section className="gc-solid space-y-4 rounded-2xl p-4">
            <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1 basis-60">
                    <h2 className="text-sm font-semibold text-white">
                        {tr('Рестарти й вайпи')}
                    </h2>
                    <p className="mt-0.5 text-[13px] text-white/60">
                        {tr(
                            'Гравці бачать відлік на сторінці сервера. Про вайп нагадаємо за 30 хвилин тим, хто сам попросив; про рестарт не сповіщаємо.',
                        )}
                    </p>
                </div>
                {!draft && (
                    <button
                        type="button"
                        onClick={() => setDraft(blank())}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-white"
                    >
                        <Plus className="size-4" />
                        {tr('Запланувати')}
                    </button>
                )}
            </div>
            {draft && (
                <form
                    onSubmit={save}
                    className="space-y-3 rounded-xl bg-[var(--gc-l2)] p-3.5"
                >
                    <Choice
                        label={tr('Що буде')}
                        value={draft.kind}
                        options={[
                            { id: 'restart', label: tr('Рестарт') },
                            { id: 'wipe', label: tr('Вайп') },
                        ]}
                        onChange={(kind) =>
                            setDraft({
                                ...draft,
                                kind,
                                repeats:
                                    kind === 'wipe' && draft.repeats === 'daily'
                                        ? 'weekly'
                                        : draft.repeats,
                            })
                        }
                    />
                    <Choice
                        label={tr('Як часто')}
                        value={draft.repeats}
                        options={(draft.kind === 'wipe'
                            ? (['once', 'weekly'] as const)
                            : (['once', 'daily', 'weekly'] as const)
                        ).map((id) => ({ id, label: repeatLabel(id) }))}
                        onChange={(repeats) => setDraft({ ...draft, repeats })}
                    />
                    <label className="block space-y-1.5 text-sm text-white/60">
                        <span>
                            {draft.repeats === 'once'
                                ? tr('Коли')
                                : tr('Коли вперше')}
                        </span>
                        <input
                            type="datetime-local"
                            required
                            value={draft.at}
                            onChange={(e) =>
                                setDraft({ ...draft, at: e.target.value })
                            }
                            className={field}
                        />
                    </label>
                    <label className="block space-y-1.5 text-sm text-white/60">
                        <span>
                            {tr('Пояснення для гравців (не обов’язково)')}
                        </span>
                        <input
                            value={draft.note}
                            maxLength={140}
                            onChange={(e) =>
                                setDraft({ ...draft, note: e.target.value })
                            }
                            className={field}
                        />
                    </label>
                    <div className="flex flex-wrap gap-2">
                        <button
                            type="submit"
                            disabled={busy || !draft.at}
                            className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50"
                        >
                            {tr('Зберегти')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setDraft(null)}
                            className="h-10 rounded-xl px-4 text-sm text-white/70 hover:text-white"
                        >
                            {tr('Скасувати')}
                        </button>
                    </div>
                </form>
            )}
            {card.items.length === 0 && !draft && (
                <p className="text-sm text-white/60">
                    {tr('Поки нічого не заплановано.')}
                </p>
            )}
            <ul className="space-y-3">
                {card.items.map((item) => (
                    <li
                        key={item.id}
                        className="flex flex-wrap items-center gap-x-3 gap-y-1"
                    >
                        <Row item={item} now={now} />
                        <div className="ml-auto flex">
                            <button
                                type="button"
                                aria-label={tr('Перенести')}
                                onClick={() =>
                                    setDraft({
                                        id: item.id,
                                        kind: item.kind,
                                        repeats: item.repeats,
                                        at: localInput(
                                            Date.parse(item.next_at),
                                        ),
                                        note: item.note ?? '',
                                    })
                                }
                                className="grid size-11 place-items-center rounded-xl text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                            >
                                <Pencil className="size-4" />
                            </button>
                            <button
                                type="button"
                                aria-label={tr('Прибрати з розкладу')}
                                disabled={busy}
                                onClick={() =>
                                    run(
                                        api<Card>(
                                            'DELETE',
                                            `/servers/${slug}/schedule/${item.id}`,
                                        ),
                                        tr('Прибрано з розкладу.'),
                                    )
                                }
                                className="grid size-11 place-items-center rounded-xl text-white/60 hover:bg-[var(--gc-l3)] hover:text-white"
                            >
                                <Trash2 className="size-4" />
                            </button>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    );
}
