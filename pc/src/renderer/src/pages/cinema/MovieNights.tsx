import { CalendarClock, Check, Popcorn, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Cover, Input, Loading, Modal, useAction, useSite } from '@/components/kit';
import { api } from '@/lib/api';
import { useNav } from '@/lib/nav';

type Card = { id: number; name?: string; username?: string };
type MovieCard = { id: number; title: string; poster: string | null; year?: number | null };
type Night = {
    id: number;
    title: string;
    starts_at: string;
    status: string;
    is_host: boolean;
    options: { movie: MovieCard; votes: number; mine: boolean }[];
    guests: (Card & { voted: boolean })[];
    voted: number;
    winner: MovieCard | null;
    party_url: string | null;
};

const when = (iso: string): string => new Date(iso).toLocaleString('uk-UA', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Кіновечір: друзі голосують за фільм, у призначений час — спільний перегляд переможця. */
export function MovieNights({ onClose }: { onClose: () => void }) {
    const nav = useNav();
    const page = useSite<{ nights: Night[]; friends: Card[] }>('/cinema/nights');
    const { run, busy } = useAction();
    const [creating, setCreating] = useState(false);
    return (
        <Modal title="Кіновечір" onClose={onClose} wide>
            {!page.data && <Loading id="cinema.MovieNights" like="listPanels" error={page.error} />}
            {page.data && (
                <div className="space-y-4">
                    {creating ? (
                        <CreateNight friends={page.data.friends} onDone={() => (setCreating(false), void page.reload())} onCancel={() => setCreating(false)} />
                    ) : (
                        <Button tone="primary" onClick={() => setCreating(true)}>
                            <Popcorn size={14} /> Новий кіновечір
                        </Button>
                    )}
                    {page.data.nights.length === 0 && !creating && <p className="py-6 text-center text-sm text-white/65">Кіновечорів поки немає.</p>}
                    {page.data.nights.map((n) => (
                        <div key={n.id} className="space-y-2 rounded-xl p-3 ring-1 ring-white/10">
                            <div className="flex items-start gap-2">
                                <div className="min-w-0 flex-1">
                                    <p className="font-semibold">{n.title}</p>
                                    <p className="flex items-center gap-1 text-xs text-white/65">
                                        <CalendarClock size={12} /> {when(n.starts_at)} · Проголосували {n.voted} з {n.guests.length}
                                    </p>
                                </div>
                                {n.party_url ? (
                                    <Button tone="primary" small onClick={() => (onClose(), nav.go(n.party_url!))}>
                                        До перегляду
                                    </Button>
                                ) : (
                                    n.is_host && (
                                        <>
                                            <Button small disabled={busy} onClick={() => void run('POST', `/cinema/nights/${n.id}/start`, undefined, undefined, page.reload)}>
                                                Почати зараз
                                            </Button>
                                            <Button small tone="ghost" disabled={busy} onClick={() => void run('DELETE', `/cinema/nights/${n.id}`, undefined, undefined, page.reload)}>
                                                <X size={13} />
                                            </Button>
                                        </>
                                    )
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                {n.options.map((o) => (
                                    <button
                                        key={o.movie.id}
                                        type="button"
                                        disabled={n.status !== 'voting' || busy}
                                        onClick={() => void run('POST', `/cinema/nights/${n.id}/vote`, { movie_id: o.movie.id }, undefined, page.reload)}
                                        className={`flex items-center gap-2 rounded-lg p-1.5 text-left ring-1 ${o.mine || n.winner?.id === o.movie.id ? 'bg-gc-accent/15 ring-gc-accent/50' : 'ring-white/10 hover:bg-white/5'}`}
                                    >
                                        <Cover src={o.movie.poster} className="h-14 w-10 shrink-0 rounded-md" />
                                        <span className="min-w-0 flex-1 truncate text-sm">{o.movie.title}</span>
                                        <span className="text-xs text-white/65">{o.votes}</span>
                                        {o.mine && <Check size={14} className="text-gc-accent" />}
                                    </button>
                                ))}
                            </div>
                            <p className="text-xs text-white/65">{n.guests.map((g) => `${g.name ?? g.username}${g.voted ? ' ✓' : ''}`).join(', ')}</p>
                        </div>
                    ))}
                </div>
            )}
        </Modal>
    );
}

function CreateNight({ friends, onDone, onCancel }: { friends: Card[]; onDone: () => void; onCancel: () => void }) {
    const { run, busy } = useAction();
    const [title, setTitle] = useState('Кіновечір');
    const [startsAt, setStartsAt] = useState('');
    const [query, setQuery] = useState('');
    const [found, setFound] = useState<MovieCard[]>([]);
    const [movies, setMovies] = useState<MovieCard[]>([]);
    const [guests, setGuests] = useState<number[]>([]);
    useEffect(() => {
        if (query.trim().length < 2) return setFound([]);
        const timer = window.setTimeout(() => {
            void api<{ movies: MovieCard[] }>('GET', `/api/v1/site/cinema/search?q=${encodeURIComponent(query.trim())}`).then(
                (r) => setFound(r.movies.slice(0, 6)),
                () => undefined,
            );
        }, 300);
        return () => window.clearTimeout(timer);
    }, [query]);
    return (
        <div className="space-y-3 rounded-xl p-3 ring-1 ring-white/10">
            <div className="grid grid-cols-2 gap-2">
                <Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Назва" />
                <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-1.5">
                {movies.map((m) => (
                    <button
                        key={m.id}
                        type="button"
                        onClick={() => setMovies((l) => l.filter((x) => x.id !== m.id))}
                        className="rounded-full bg-gc-accent/15 px-3 py-1 text-xs ring-1 ring-gc-accent/40"
                    >
                        {m.title} ✕
                    </button>
                ))}
            </div>
            {movies.length < 5 && (
                <div>
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Знайти фільм (до 5)" />
                    {found
                        .filter((f) => !movies.some((m) => m.id === f.id))
                        .map((f) => (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => (setMovies((l) => [...l, f]), setQuery(''))}
                                className="block w-full rounded-lg px-2 py-1 text-left text-sm hover:bg-white/5"
                            >
                                {f.title}
                                {f.year ? ` · ${f.year}` : ''}
                            </button>
                        ))}
                </div>
            )}
            <p className="text-xs text-white/65">Кого кличемо</p>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {friends.length === 0 && <span className="text-sm text-white/65">Спершу додайте друзів.</span>}
                {friends.map((f) => {
                    const on = guests.includes(f.id);
                    return (
                        <button
                            key={f.id}
                            type="button"
                            onClick={() => setGuests((l) => (on ? l.filter((x) => x !== f.id) : [...l, f.id]))}
                            className={`rounded-full px-3 py-1 text-xs ring-1 ${on ? 'bg-gc-accent/15 ring-gc-accent/40' : 'text-white/65 ring-white/10'}`}
                        >
                            {f.name ?? f.username}
                        </button>
                    );
                })}
            </div>
            <div className="flex justify-end gap-2">
                <Button tone="ghost" onClick={onCancel}>
                    Скасувати
                </Button>
                <Button
                    tone="primary"
                    disabled={busy || !startsAt || movies.length === 0 || guests.length === 0}
                    onClick={() => void run('POST', '/cinema/nights', { title, starts_at: new Date(startsAt).toISOString(), movies: movies.map((m) => m.id), guests }, undefined, onDone)}
                >
                    Покликати друзів
                </Button>
            </div>
        </div>
    );
}
