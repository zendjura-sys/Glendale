import { Link } from '@inertiajs/react';
import { Check, Map as MapIcon, Megaphone, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { useRealtime, useResync } from '@/hooks/use-realtime';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { rallyMinutes } from '@/lib/rally';
import type { Rally, RallyState } from '@/lib/rally';
import { cn } from '@/lib/utils';

type Ask = { slug: string; mark?: { id: number; title: string } };
const OPEN = 'gc:rally';

/** Відкрити вікно «Терміновий збір» будь-звідки: меню чату, шапка сім’ї, мітка на мапі. */
export const askRally = (detail: Ask) =>
    window.dispatchEvent(new CustomEvent<Ask>(OPEN, { detail }));

const failed = (e: unknown) =>
    toast.error(e instanceof Error ? e.message : tr('Не вдалося зберегти.'));

/** Хвилини, що самі збігають, поки збір триває. */
function useMinutes(until: string | null, onEnd: () => void): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!until) return;
        const timer = window.setInterval(() => {
            const at = Date.now();
            setNow(at);
            if (rallyMinutes(until, at) === 0) onEnd();
        }, 10_000);

        return () => window.clearInterval(timer);
    }, [until, onEnd]);

    return until ? rallyMinutes(until, now) : 0;
}

/** Смужка збору над розділами сім’ї, мапою й чатом. Немає збору — нічого не займає. */
export function RallyBar({
    familyId,
    slug,
    className,
}: {
    familyId: number;
    slug: string;
    className?: string;
}) {
    const base = `/f/${slug}/rally`;
    const [state, setState] = useState<RallyState | null>(null);
    const [ask, setAsk] = useState<Ask | null>(null);
    const [busy, setBusy] = useState(false);
    const load = useCallback(() => {
        // Збір — доповнення до сторінки: без нього вона працює так само.
        api<RallyState>('GET', base)
            .then(setState)
            .catch(() => undefined);
    }, [base]);
    useEffect(load, [load]);
    useRealtime(`family.${familyId}`, {
        'family.updated': (e: { section?: string }) => {
            if (e.section === 'rally') load();
        },
    });
    useResync(load);
    useEffect(() => {
        const open = (e: Event) => {
            const detail = (e as CustomEvent<Ask>).detail;
            if (detail.slug !== slug) return;
            load();
            setAsk(detail);
        };
        window.addEventListener(OPEN, open);

        return () => window.removeEventListener(OPEN, open);
    }, [slug, load]);

    const rally = state?.rally ?? null;
    const minutes = useMinutes(rally?.expires_at ?? null, load);
    const post = (path: string, body: Record<string, unknown> = {}) => {
        if (busy) return;
        setBusy(true);
        api<RallyState>('POST', `${base}/${path}`, body)
            .then(setState)
            .catch((e) => {
                failed(e);
                load();
            })
            .finally(() => setBusy(false));
    };

    return (
        <>
            {rally && minutes > 0 && (
                <RallyCard
                    rally={rally}
                    minutes={minutes}
                    busy={busy}
                    onReply={(going) => post(`${rally.id}/reply`, { going })}
                    onClose={() => post(`${rally.id}/close`)}
                    className={className}
                />
            )}
            {ask && state && (
                <RallyDialog
                    base={base}
                    state={state}
                    mark={ask.mark}
                    onClose={() => setAsk(null)}
                    onCalled={(next) => {
                        setState(next);
                        setAsk(null);
                    }}
                />
            )}
        </>
    );
}

export function RallyCard({
    rally,
    minutes,
    busy,
    onReply,
    onClose,
    className,
}: {
    rally: Rally;
    minutes: number;
    busy: boolean;
    onReply: (going: boolean) => void;
    onClose: () => void;
    className?: string;
}) {
    const names = rally.going.map((m) => m.name).join(', ');

    return (
        <section
            role="status"
            aria-label={tr('Терміновий збір')}
            className={cn(
                'gc-solid flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl p-3 sm:p-3.5',
                className,
            )}
        >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#2f5df0] text-[#fff]">
                <Megaphone className="size-5" />
            </span>
            <div className="min-w-0 flex-1 basis-52">
                <p className="text-xs text-[var(--gc-text-2)]">
                    {tr('Терміновий збір · {name} · ще {n} хв', {
                        name: rally.author,
                        n: minutes,
                    })}
                </p>
                <p className="text-[15px] font-semibold break-words text-[var(--gc-text)]">
                    {rally.place}
                </p>
                {rally.note && (
                    <p className="text-sm break-words text-[var(--gc-text)]">
                        {rally.note}
                    </p>
                )}
            </div>
            <div className="flex min-w-0 items-center gap-2" title={names}>
                <span className="flex -space-x-2" aria-hidden>
                    {rally.going.slice(0, 4).map((m) => (
                        <UserAvatar
                            key={m.id}
                            user={m}
                            size="xs"
                            showOnline={false}
                        />
                    ))}
                </span>
                <span className="text-sm whitespace-nowrap text-[var(--gc-text-2)]">
                    {rally.going.length === 0
                        ? tr('Поки ніхто не їде')
                        : tr('Їдуть: {n}', { n: rally.going.length })}
                    <span className="sr-only"> {names}</span>
                </span>
            </div>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                {!rally.own && (
                    <>
                        <button
                            type="button"
                            disabled={busy}
                            aria-pressed={rally.my === 'going'}
                            onClick={() => onReply(true)}
                            className={cn(
                                rally.my === 'cant'
                                    ? 'gc-ghost-btn'
                                    : 'gc-primary-btn',
                                'h-10 flex-1 justify-center px-4 sm:flex-none',
                            )}
                        >
                            {rally.my === 'going' && (
                                <Check className="size-4" />
                            )}
                            {rally.my === 'going' ? tr('Ви їдете') : tr('Їду')}
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            aria-pressed={rally.my === 'cant'}
                            onClick={() => onReply(false)}
                            className="gc-ghost-btn h-10 flex-1 justify-center px-4 sm:flex-none"
                        >
                            {tr('Не можу')}
                        </button>
                    </>
                )}
                {rally.on_map && (
                    <Link
                        href={rally.href}
                        className="gc-ghost-btn h-10 px-3.5"
                    >
                        <MapIcon className="size-4" />
                        <span className="max-sm:sr-only">{tr('На мапі')}</span>
                    </Link>
                )}
                {rally.can_close && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onClose}
                        className="gc-ghost-btn h-10 px-3.5"
                    >
                        <X className="size-4" />
                        <span className="max-sm:sr-only">
                            {tr('Завершити')}
                        </span>
                    </button>
                )}
            </div>
        </section>
    );
}

function RallyDialog({
    base,
    state,
    mark,
    onClose,
    onCalled,
}: {
    base: string;
    state: RallyState;
    mark?: { id: number; title: string };
    onClose: () => void;
    onCalled: (state: RallyState) => void;
}) {
    const [place, setPlace] = useState(mark?.title ?? '');
    const [markId, setMarkId] = useState<number | null>(mark?.id ?? null);
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [now] = useState(() => Date.now());
    const wait = state.wait_until ? rallyMinutes(state.wait_until, now) : 0;
    const blocked = state.rally
        ? tr('Збір уже триває — натисніть «Їду».')
        : !state.can_call
          ? tr('Ваш ранг не може кликати на збір.')
          : wait > 0
            ? tr('Щойно був збір. Новий — за {n} хв.', { n: wait })
            : null;

    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (busy || blocked || !place.trim()) return;
        setBusy(true);
        api<RallyState>('POST', base, {
            place: place.trim(),
            note: note.trim() || null,
            mark: markId,
        })
            .then((next) => {
                toast.success(
                    next.called
                        ? tr('Покликали: {n}', {
                              n: next.called,
                          })
                        : tr(
                              'Зараз ніхто не грає й не в голосовій. Збір видно в сім’ї та її чаті.',
                          ),
                );
                onCalled(next);
            })
            .catch(failed)
            .finally(() => setBusy(false));
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="gap-4 sm:max-w-md">
                <div>
                    <DialogTitle className="font-display text-lg font-semibold text-white">
                        {tr('Терміновий збір')}
                    </DialogTitle>
                    <DialogDescription className="mt-1 text-sm text-white/60">
                        {tr(
                            'Сповіщення отримають лише ті, хто зараз у грі чи в голосовій. Збір закриється сам за 15 хвилин.',
                        )}
                    </DialogDescription>
                </div>
                {blocked ? (
                    <p className="text-sm text-[var(--gc-text)]" role="alert">
                        {blocked}
                    </p>
                ) : (
                    <form onSubmit={submit} className="space-y-3">
                        <label className="block space-y-1.5 text-sm text-white/60">
                            <span>{tr('Куди їхати')}</span>
                            <input
                                value={place}
                                autoFocus
                                onChange={(e) => {
                                    setPlace(e.target.value);
                                    setMarkId(null);
                                }}
                                maxLength={60}
                                placeholder={tr('Наприклад: банк на Легіоні')}
                                className="gc-field h-11 w-full text-white"
                            />
                        </label>
                        {state.places.length > 0 && (
                            <div
                                className="flex flex-wrap gap-1.5"
                                role="group"
                                aria-label={tr('Місця з мапи')}
                            >
                                {state.places.map((p) => (
                                    <button
                                        key={p.id}
                                        type="button"
                                        aria-pressed={markId === p.id}
                                        onClick={() => {
                                            setPlace(p.title);
                                            setMarkId(p.id);
                                        }}
                                        className={cn(
                                            'gc-solid-2 h-9 max-w-full truncate rounded-xl px-3 text-xs font-medium text-[var(--gc-text)]',
                                            markId === p.id && 'gc-on',
                                        )}
                                    >
                                        {p.title}
                                    </button>
                                ))}
                            </div>
                        )}
                        <label className="block space-y-1.5 text-sm text-white/60">
                            <span>{tr('Що сталося (необов’язково)')}</span>
                            <input
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                maxLength={160}
                                className="gc-field h-11 w-full text-white"
                            />
                        </label>
                        <button
                            type="submit"
                            disabled={busy || !place.trim()}
                            className="gc-primary-btn h-11 w-full justify-center disabled:opacity-50"
                        >
                            <Megaphone className="size-4" />
                            {tr('Покликати')}
                        </button>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
