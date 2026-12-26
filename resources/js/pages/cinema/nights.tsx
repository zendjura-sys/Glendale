import { Head, Link } from '@inertiajs/react';
import {
    CalendarClock,
    Check,
    Clapperboard,
    Popcorn,
    Search,
    Users,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CinemaNav } from '@/components/cinema/cinema-nav';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Card = {
    id: number;
    name?: string;
    username?: string;
    avatar_url?: string | null;
};
type MovieCard = {
    id: number;
    slug: string;
    title: string;
    poster: string | null;
    year?: number | null;
};
type Night = {
    id: number;
    title: string;
    starts_at: string;
    status: 'voting' | 'started' | 'cancelled';
    is_host: boolean;
    host: Card | null;
    options: { movie: MovieCard; votes: number; mine: boolean }[];
    guests: (Card & { voted: boolean })[];
    voted: number;
    winner: MovieCard | null;
    party_url: string | null;
};

const when = (iso: string) =>
    new Date(iso).toLocaleString('uk-UA', {
        weekday: 'short',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
    });

/** Кіновечір: друзі голосують за фільм, у призначений час — спільний перегляд переможця. */
export default function MovieNights({
    nights: initial,
    friends,
    focus,
}: {
    nights: Night[];
    friends: Card[];
    focus: number | null;
}) {
    const [nights, setNights] = useState(initial);
    const [creating, setCreating] = useState(initial.length === 0);
    const replace = (night: Night) =>
        setNights((list) => list.map((n) => (n.id === night.id ? night : n)));

    const act = async (
        method: 'POST' | 'DELETE',
        url: string,
        body?: Record<string, unknown>,
    ) => {
        try {
            const r = await api<{ message: string; night?: Night }>(
                method,
                url,
                body,
            );
            toast.success(tr(r.message));

            return r.night;
        } catch (e) {
            toast.error((e as Error).message);

            return undefined;
        }
    };

    return (
        <>
            <Head title={tr('Кіновечір')} />
            <div className="mx-auto max-w-3xl space-y-3.5">
                <CinemaNav active="nights" />
                <section className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-3.5">
                    <div className="min-w-0 flex-1">
                        <h1 className="flex items-center gap-2 font-display text-xl font-bold text-white sm:text-2xl">
                            <Popcorn className="size-6 text-amber-300" />
                            {tr('Кіновечір')}
                        </h1>
                        <p className="text-sm text-white/60">
                            {tr(
                                'Запропонуйте кілька фільмів, покличте друзів — вони проголосують, а в призначений час переможець відкриється спільним переглядом із синхронною паузою й голосом.',
                            )}
                        </p>
                    </div>
                    {!creating && (
                        <button
                            type="button"
                            onClick={() => setCreating(true)}
                            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white"
                        >
                            {tr('Новий кіновечір')}
                        </button>
                    )}
                </section>
                {creating && (
                    <CreateNight
                        friends={friends}
                        onCancel={() => setCreating(false)}
                        onCreated={(night) => {
                            setNights((list) => [night, ...list]);
                            setCreating(false);
                        }}
                    />
                )}
                {nights.length === 0 && !creating && (
                    <section className="gc-solid rounded-2xl p-6 text-center text-sm text-white/60">
                        {tr('Кіновечорів поки немає.')}
                    </section>
                )}
                {nights.map((night) => (
                    <article
                        key={night.id}
                        className={cn(
                            'gc-solid space-y-3 rounded-2xl p-3.5',
                            focus === night.id && 'ring-1 ring-primary/50',
                        )}
                    >
                        <header className="flex flex-wrap items-start gap-2">
                            <div className="min-w-0 flex-1">
                                <h2 className="font-display text-lg font-bold text-white">
                                    {night.title}
                                </h2>
                                <p className="flex items-center gap-1.5 text-sm text-white/55">
                                    <CalendarClock className="size-4" />
                                    {when(night.starts_at)}
                                    <span className="text-white/30">·</span>
                                    <Users className="size-4" />
                                    {tr('Проголосували {n} з {all}', {
                                        n: night.voted,
                                        all: night.guests.length,
                                    })}
                                </p>
                            </div>
                            {night.status === 'started' && night.party_url ? (
                                <Link
                                    href={night.party_url}
                                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white"
                                >
                                    {tr('До перегляду')}
                                </Link>
                            ) : (
                                night.is_host && (
                                    <div className="flex gap-1.5">
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                const n = await act(
                                                    'POST',
                                                    `/cinema/nights/${night.id}/start`,
                                                );
                                                if (n) replace(n);
                                            }}
                                            className="rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white"
                                        >
                                            {tr('Почати зараз')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                await act(
                                                    'DELETE',
                                                    `/cinema/nights/${night.id}`,
                                                );
                                                setNights((list) =>
                                                    list.filter(
                                                        (n) =>
                                                            n.id !== night.id,
                                                    ),
                                                );
                                            }}
                                            aria-label={tr(
                                                'Скасувати кіновечір',
                                            )}
                                            className="grid size-8 place-items-center rounded-xl text-white/60 hover:bg-white/[0.06]"
                                        >
                                            <X className="size-4" />
                                        </button>
                                    </div>
                                )
                            )}
                        </header>
                        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {night.options.map((o) => {
                                const won = night.winner?.id === o.movie.id;

                                return (
                                    <li key={o.movie.id}>
                                        <button
                                            type="button"
                                            disabled={night.status !== 'voting'}
                                            onClick={async () => {
                                                const n = await act(
                                                    'POST',
                                                    `/cinema/nights/${night.id}/vote`,
                                                    { movie_id: o.movie.id },
                                                );
                                                if (n) replace(n);
                                            }}
                                            className={cn(
                                                'flex w-full items-center gap-2 rounded-xl p-2 text-left ring-1 transition',
                                                o.mine || won
                                                    ? 'bg-primary/15 ring-primary/50'
                                                    : 'ring-white/10 hover:bg-white/[0.05]',
                                            )}
                                        >
                                            {o.movie.poster ? (
                                                <img
                                                    src={o.movie.poster}
                                                    alt=""
                                                    className="h-16 w-11 shrink-0 rounded-lg object-cover"
                                                />
                                            ) : (
                                                <Clapperboard className="size-6 text-white/40" />
                                            )}
                                            <span className="min-w-0 flex-1">
                                                <span className="line-clamp-2 text-sm font-semibold text-white">
                                                    {o.movie.title}
                                                </span>
                                                <span className="text-xs text-white/55">
                                                    {tr('Голосів: {n}', {
                                                        n: o.votes,
                                                    })}
                                                </span>
                                            </span>
                                            {o.mine && (
                                                <Check className="size-4 shrink-0 text-primary" />
                                            )}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                        <p className="text-xs text-white/45">
                            {night.guests
                                .map(
                                    (g) =>
                                        `${g.name ?? g.username}${g.voted ? ' ✓' : ''}`,
                                )
                                .join(', ')}
                        </p>
                    </article>
                ))}
            </div>
        </>
    );
}

function CreateNight({
    friends,
    onCancel,
    onCreated,
}: {
    friends: Card[];
    onCancel: () => void;
    onCreated: (night: Night) => void;
}) {
    const [title, setTitle] = useState(tr('Кіновечір'));
    const [startsAt, setStartsAt] = useState('');
    const [query, setQuery] = useState('');
    const [found, setFound] = useState<MovieCard[]>([]);
    const [movies, setMovies] = useState<MovieCard[]>([]);
    const [guests, setGuests] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (query.trim().length < 2) {
            setFound([]);

            return;
        }
        const timer = window.setTimeout(() => {
            api<{ movies: MovieCard[] }>(
                'GET',
                `/cinema/search?q=${encodeURIComponent(query.trim())}`,
            )
                .then((r) => setFound(r.movies.slice(0, 8)))
                .catch(() => undefined);
        }, 300);

        return () => window.clearTimeout(timer);
    }, [query]);

    const submit = async () => {
        setBusy(true);
        try {
            const r = await api<{ message: string; night: Night }>(
                'POST',
                '/cinema/nights',
                {
                    title,
                    starts_at: new Date(startsAt).toISOString(),
                    movies: movies.map((m) => m.id),
                    guests,
                },
            );
            toast.success(tr(r.message));
            onCreated(r.night);
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="gc-solid space-y-3 rounded-2xl p-3.5">
            <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-white/55">
                    <span>{tr('Назва')}</span>
                    <input
                        value={title}
                        maxLength={80}
                        onChange={(e) => setTitle(e.target.value)}
                        className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                    />
                </label>
                <label className="space-y-1 text-xs text-white/55">
                    <span>{tr('Коли дивимося')}</span>
                    <input
                        type="datetime-local"
                        value={startsAt}
                        onChange={(e) => setStartsAt(e.target.value)}
                        className="input-glass h-10 w-full rounded-xl px-3 text-sm text-white"
                    />
                </label>
            </div>
            <div className="space-y-1.5">
                <p className="text-xs text-white/55">
                    {tr('Фільми на вибір (до 5)')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                    {movies.map((m) => (
                        <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                                setMovies((list) =>
                                    list.filter((x) => x.id !== m.id),
                                )
                            }
                            className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-3 py-1 text-xs text-white ring-1 ring-primary/40"
                        >
                            {m.title} <X className="size-3" />
                        </button>
                    ))}
                </div>
                {movies.length < 5 && (
                    <div className="relative">
                        <Search className="absolute top-3 left-3 size-4 text-white/40" />
                        <input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={tr('Знайти фільм')}
                            aria-label={tr('Знайти фільм')}
                            className="input-glass h-10 w-full rounded-xl pr-3 pl-9 text-sm text-white"
                        />
                        {found.length > 0 && (
                            <ul className="mt-1 space-y-0.5 rounded-xl bg-black/40 p-1">
                                {found
                                    .filter(
                                        (f) =>
                                            !movies.some((m) => m.id === f.id),
                                    )
                                    .map((f) => (
                                        <li key={f.id}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setMovies((list) => [
                                                        ...list,
                                                        f,
                                                    ]);
                                                    setQuery('');
                                                }}
                                                className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-white/80 hover:bg-white/[0.06]"
                                            >
                                                {f.title}
                                                {f.year ? ` · ${f.year}` : ''}
                                            </button>
                                        </li>
                                    ))}
                            </ul>
                        )}
                    </div>
                )}
            </div>
            <div className="space-y-1.5">
                <p className="text-xs text-white/55">{tr('Кого кличемо')}</p>
                {friends.length === 0 ? (
                    <p className="text-sm text-white/50">
                        {tr('Спершу додайте друзів.')}
                    </p>
                ) : (
                    <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                        {friends.map((f) => {
                            const on = guests.includes(f.id);

                            return (
                                <button
                                    key={f.id}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() =>
                                        setGuests((list) =>
                                            on
                                                ? list.filter((x) => x !== f.id)
                                                : [...list, f.id],
                                        )
                                    }
                                    className={cn(
                                        'rounded-full px-3 py-1 text-xs ring-1',
                                        on
                                            ? 'bg-primary/15 text-white ring-primary/40'
                                            : 'text-white/65 ring-white/10 hover:bg-white/[0.05]',
                                    )}
                                >
                                    {f.name ?? f.username}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
            <div className="flex justify-end gap-2">
                <button
                    type="button"
                    onClick={onCancel}
                    className="rounded-xl px-4 py-2 text-sm text-white/70 hover:bg-white/[0.06]"
                >
                    {tr('Скасувати')}
                </button>
                <button
                    type="button"
                    disabled={
                        busy ||
                        !startsAt ||
                        movies.length === 0 ||
                        guests.length === 0
                    }
                    onClick={() => void submit()}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                >
                    {tr('Покликати друзів')}
                </button>
            </div>
        </section>
    );
}
