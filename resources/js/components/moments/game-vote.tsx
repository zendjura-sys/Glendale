import { Link } from '@inertiajs/react';
import { Trophy, Vote } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/gc/widget';
import { MomentCard } from '@/components/moments/moment-card';
import type { MomentCardData } from '@/components/moments/moment-card';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type GameVoteData = {
    game: { id: number; slug: string; name: string };
    week: string;
    ends_at: string;
    mine: number | null;
    candidates: (MomentCardData & { votes: number })[];
    winner: { week: string; votes: number; moment: MomentCardData } | null;
};

type GameOption = { slug: string; name: string; moments: number };

/** «Кліп тижня» в грі: один голос на гру за тиждень; переможцю — бейдж і місце в лобі в усіх. */
export function GameVote({
    initial,
    onPickGame,
}: {
    initial: GameVoteData | null;
    onPickGame: (slug: string) => void;
}) {
    const [board, setBoard] = useState(initial);
    const [games, setGames] = useState<GameOption[] | null>(null);

    useEffect(() => setBoard(initial), [initial]);
    useEffect(() => {
        if (initial) return;
        api<{ games: GameOption[] }>('GET', '/moments/votes')
            .then((r) => setGames(r.games))
            .catch(() => setGames([]));
    }, [initial]);

    const vote = (m: MomentCardData) => {
        if (!board) return;
        const request =
            board.mine === m.id
                ? api<GameVoteData>('DELETE', `/moments/votes/${board.game.id}`)
                : api<GameVoteData>('POST', `/moments/${m.id}/vote`);
        request
            .then(setBoard)
            .catch((e: unknown) =>
                toast.error(
                    e instanceof ApiError
                        ? e.message
                        : tr('Щось пішло не так. Спробуйте ще раз.'),
                ),
            );
    };

    if (!board) {
        return (
            <section className="gc-solid space-y-3 rounded-2xl p-4">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                    <Vote className="size-5 text-primary" />
                    {tr('Кліп тижня в іграх')}
                </h2>
                <p className="text-sm text-white/55">
                    {tr(
                        'Оберіть гру й віддайте голос найкращому «Моменту» тижня. Щопонеділка переможець кожної гри отримує бейдж і місце в лобі в усіх.',
                    )}
                </p>
                {games === null ? null : games.length === 0 ? (
                    <EmptyState
                        icon={Vote}
                        title={tr('Цього тижня ще немає кліпів з іграми')}
                        text={tr(
                            'Додайте «Момент» і вкажіть гру — він потрапить у голосування.',
                        )}
                    />
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {games.map((g) => (
                            <button
                                key={g.slug}
                                type="button"
                                onClick={() => onPickGame(g.slug)}
                                className="gc-solid-2 rounded-control px-3 py-1.5 text-sm text-white/80 hover:text-white"
                            >
                                {g.name}{' '}
                                <span className="text-white/40 tabular-nums">
                                    · {g.moments}
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </section>
        );
    }

    const ends = new Date(board.ends_at).toLocaleString('uk-UA', {
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
    });

    return (
        <section className="space-y-3">
            <div className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-4">
                <Vote className="size-5 text-primary" />
                <div className="min-w-0 flex-1">
                    <h2 className="font-display text-lg font-bold text-white">
                        {tr('Кліп тижня: {game}', { game: board.game.name })}
                    </h2>
                    <p className="text-xs text-white/50">
                        {tr('Один голос на гру. Підсумок — {when}.', {
                            when: ends,
                        })}
                    </p>
                </div>
                {board.winner && (
                    <span className="inline-flex items-center gap-1.5 rounded-control bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-300">
                        <Trophy className="size-3.5" />
                        {tr('Минулого тижня: «{title}» · {n} голосів', {
                            title: board.winner.moment.title,
                            n: board.winner.votes,
                        })}
                    </span>
                )}
            </div>
            {board.candidates.length === 0 ? (
                <EmptyState
                    icon={Vote}
                    title={tr('За цю гру поки немає кліпів тижня')}
                    text={tr(
                        'Додайте свій «Момент» — і голосування почнеться.',
                    )}
                />
            ) : (
                <div
                    className={cn(
                        'gc-compact-grid sm:!grid-cols-2 xl:!grid-cols-3',
                    )}
                >
                    {board.candidates.map((m) => (
                        <MomentCard
                            key={`${m.id}-${m.votes}`}
                            moment={m}
                            voted={board.mine === m.id}
                            onVote={() => vote(m)}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}

export type LobbyClip = {
    id: number;
    title: string;
    thumbnail: string | null;
    votes: number;
    game: { slug: string; name: string };
    user: { name: string };
    href: string;
};

/** Живий блок лобі для всіх: переможці «Кліпу тижня» в іграх. */
export function LobbyClipGames({ items }: { items: LobbyClip[] }) {
    return (
        <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-white">
                <Trophy className="size-4 text-amber-300" />
                {tr('Кліп тижня в іграх')}
            </p>
            <ul className="grid grid-cols-2 gap-2">
                {items.map((c) => (
                    <li key={c.id}>
                        <Link href={c.href} className="group block">
                            <span className="relative block aspect-video overflow-hidden rounded-xl bg-white/[0.05]">
                                {c.thumbnail && (
                                    <img
                                        src={c.thumbnail}
                                        alt=""
                                        loading="lazy"
                                        className="size-full object-cover transition group-hover:opacity-90"
                                    />
                                )}
                                <span className="absolute top-1.5 left-1.5 max-w-[85%] truncate rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                    {c.game.name}
                                </span>
                            </span>
                            <span className="mt-1 block truncate text-xs font-medium text-white">
                                {c.title}
                            </span>
                            <span className="block truncate text-[11px] text-white/45">
                                {c.user.name} ·{' '}
                                {tr('{n} голосів', { n: c.votes })}
                            </span>
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
}
