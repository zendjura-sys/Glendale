import { Link } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { UserAvatar } from './user-avatar';

type Person = {
    id: number;
    username: string;
    name: string;
    avatar_url: string | null;
    reaction: string;
    friend: boolean;
};
type Page = {
    groups: { key: string; count: number }[];
    people: Person[];
    next: number | null;
};

const HOVER_MS = 450;
const same = (key: string) => key;

/** Хто поставив реакцію: вкладки за емоціями, друзі вгорі, по 50 людей. */
export function ReactorsDialog({
    url,
    glyph = same,
    onClose,
}: {
    url: string;
    /** Як показати ключ реакції («fire» → 🔥). */
    glyph?: (key: string) => string;
    onClose: () => void;
}) {
    const [only, setOnly] = useState<string | null>(null);
    const [groups, setGroups] = useState<Page['groups']>([]);
    const [people, setPeople] = useState<Person[]>([]);
    const [next, setNext] = useState<number | null>(1);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const asked = useRef(0);

    const load = (reaction: string | null, page: number) => {
        const mine = ++asked.current;
        setBusy(true);
        setError(null);
        const query = new URLSearchParams({ page: String(page) });
        if (reaction !== null) query.set('reaction', reaction);
        api<Page>('GET', `${url}?${query}`)
            .then((data) => {
                if (mine !== asked.current) return;
                if (reaction === null && page === 1) setGroups(data.groups);
                setPeople((now) =>
                    page === 1 ? data.people : [...now, ...data.people],
                );
                setNext(data.next);
            })
            .catch((e: Error) => mine === asked.current && setError(e.message))
            .finally(() => mine === asked.current && setBusy(false));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => load(null, 1), [url]);

    const choose = (key: string | null) => {
        setOnly(key);
        setPeople([]);
        load(key, 1);
    };
    const total = groups.reduce((sum, g) => sum + g.count, 0);

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[min(640px,85dvh)] flex-col gap-3 sm:max-w-md">
                <DialogTitle className="font-display text-lg font-semibold text-white">
                    {tr('Хто поставив реакцію')}
                </DialogTitle>
                {groups.length > 1 && (
                    <div
                        role="group"
                        aria-label={tr('Реакції')}
                        className="flex shrink-0 flex-wrap gap-1.5"
                    >
                        {[{ key: null, count: total }, ...groups].map((g) => (
                            <button
                                key={g.key ?? 'all'}
                                type="button"
                                aria-pressed={only === g.key}
                                onClick={() => choose(g.key)}
                                className={cn(
                                    'inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm tabular-nums transition',
                                    only === g.key
                                        ? 'bg-[#2f5df0] text-[#fff]'
                                        : 'bg-[var(--gc-l2)] text-[var(--gc-text)] hover:bg-[var(--gc-l3)]',
                                )}
                            >
                                {g.key === null ? tr('Усі') : glyph(g.key)}{' '}
                                {g.count}
                            </button>
                        ))}
                    </div>
                )}
                <ul
                    className="-mx-2 min-h-24 overflow-y-auto pt-2"
                    aria-busy={busy}
                >
                    {people.map((person) => (
                        <li key={person.id}>
                            <Link
                                href={`/u/${person.username}`}
                                className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-[var(--gc-l2)]"
                            >
                                <UserAvatar
                                    user={person}
                                    size="sm"
                                    showOnline={false}
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-[var(--gc-text)]">
                                        {person.name}
                                    </span>
                                    <span className="block truncate text-xs text-[var(--gc-text-2)]">
                                        {person.friend
                                            ? tr('Друг')
                                            : `@${person.username}`}
                                    </span>
                                </span>
                                <span className="text-lg">
                                    {glyph(person.reaction)}
                                </span>
                            </Link>
                        </li>
                    ))}
                    {busy && people.length === 0 && (
                        <li className="px-2 py-3 text-sm text-[var(--gc-text-2)]">
                            {tr('Завантажуємо…')}
                        </li>
                    )}
                    {error !== null && (
                        <li className="px-2 py-3 text-sm text-red-400">
                            {error}
                        </li>
                    )}
                    {!busy && error === null && people.length === 0 && (
                        <li className="px-2 py-3 text-sm text-[var(--gc-text-2)]">
                            {tr('Реакцій ще немає.')}
                        </li>
                    )}
                    {next !== null && people.length > 0 && (
                        <li className="p-2">
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => load(only, next)}
                                className="gc-ghost-btn h-10 w-full justify-center"
                            >
                                {tr('Показати ще')}
                            </button>
                        </li>
                    )}
                </ul>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Підказка з іменами під час наведення миші: «Марко, Олена та ще 3». На дотик не реагує — там довге натискання.
 * Список просимо один раз на число реакцій, щойно миша затрималась.
 */
export function useReactorHint(url: string, reaction: string | null) {
    const [hint, setHint] = useState<string | null>(null);
    const timer = useRef<number | null>(null);
    const leave = () => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = null;
        setHint(null);
    };
    useEffect(
        () => () => {
            if (timer.current) window.clearTimeout(timer.current);
        },
        [],
    );

    return {
        hint,
        hover: {
            onPointerEnter: (event: React.PointerEvent) => {
                if (event.pointerType !== 'mouse') return;
                timer.current = window.setTimeout(() => {
                    const mine = timer.current;
                    const query =
                        reaction === null
                            ? ''
                            : `?${new URLSearchParams({ reaction })}`;
                    api<Page>('GET', url + query)
                        .then((data) => {
                            if (timer.current !== mine) return;
                            const total = data.groups.reduce(
                                (sum, g) =>
                                    reaction === null || g.key === reaction
                                        ? sum + g.count
                                        : sum,
                                0,
                            );
                            const names = data.people
                                .slice(0, 5)
                                .map((p) => p.name)
                                .join(', ');
                            const more = total - Math.min(total, 5);
                            setHint(
                                names === ''
                                    ? null
                                    : more > 0
                                      ? tr('{names} та ще {n}', {
                                            names,
                                            n: more,
                                        })
                                      : names,
                            );
                        })
                        .catch(() => undefined);
                }, HOVER_MS);
            },
            onPointerLeave: leave,
        },
    };
}

export function ReactorHint({
    text,
    right = false,
}: {
    text: string | null;
    right?: boolean;
}) {
    return text === null ? null : (
        <span
            role="tooltip"
            className={cn(
                'pointer-events-none absolute bottom-full z-30 mb-1.5 w-max max-w-64 rounded-xl bg-[#17181b] px-3 py-2 text-xs leading-snug text-[#fff]',
                right ? 'right-0' : 'left-0',
            )}
        >
            {text}
        </span>
    );
}

/** Реакція під повідомленням: дотик — поставити чи зняти, довге натискання або права кнопка — хто поставив. */
export function ReactionChip({
    url,
    emoji,
    count,
    mine,
    alignRight,
    onToggle,
    onWho,
}: {
    url: string | null;
    emoji: string;
    count: number;
    mine: boolean;
    alignRight: boolean;
    onToggle?: () => void;
    onWho: () => void;
}) {
    const { hint, hover } = useReactorHint(url ?? '', emoji);
    const timer = useRef<number | null>(null);
    const held = useRef(false);
    const stop = () => {
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = null;
    };
    useEffect(() => stop, []);

    return (
        <span className="relative" {...(url === null ? {} : hover)}>
            <ReactorHint text={hint} right={alignRight} />
            <button
                type="button"
                aria-disabled={!onToggle}
                onPointerDown={() => {
                    held.current = false;
                    if (url === null) return;
                    timer.current = window.setTimeout(() => {
                        held.current = true;
                        onWho();
                        navigator.vibrate?.(10);
                    }, HOVER_MS);
                }}
                onPointerUp={stop}
                onPointerLeave={stop}
                onPointerCancel={stop}
                onContextMenu={(event) => {
                    if (url === null) return;
                    event.preventDefault();
                    stop();
                    if (!held.current) onWho();
                }}
                onClick={() => {
                    if (!held.current) onToggle?.();
                }}
                aria-pressed={mine}
                className={cn(
                    'inline-flex h-7 touch-manipulation items-center gap-1 rounded-full px-2.5 text-sm transition select-none [-webkit-touch-callout:none]',
                    mine
                        ? 'bg-(--gc-own) font-semibold text-(--gc-accent)'
                        : 'bg-(--gc-l2) hover:bg-(--gc-l3)',
                )}
            >
                <span>{emoji}</span>
                {count > 1 && (
                    <span className="text-xs text-white/75 tabular-nums">
                        {count}
                    </span>
                )}
            </button>
        </span>
    );
}
