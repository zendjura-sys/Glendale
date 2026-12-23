import { thumb } from '@/lib/thumb';
import { Link, router, useForm } from '@inertiajs/react';
import { Clapperboard, Crown, Mic, Plus, Radio, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { EntryCard } from '@/components/tournaments/tournament-ui';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

/** Режим глядача турніру: ефір коментатора, матчі наживо, «Моменти» турніру й MVP від глядачів. */

export type Broadcast = {
    commentator: UserCard | null;
    livecast_id: number | null;
    stream_url: string | null;
    player: string | null;
} | null;

export type TournamentMoment = {
    id: number;
    title: string;
    url: string;
    player: string | null;
    video: string | null;
    thumbnail: string | null;
    provider: string;
    likes: number;
    user: UserCard;
    created_at: string;
};

export type Mvp = {
    open: boolean;
    mine: number | null;
    total: number;
    leaders: { entry_id: number; votes: number }[];
    mvp_id: number | null;
} | null;

type LiveMatch = {
    id: number;
    a: EntryCard | null;
    b: EntryCard | null;
    live_score?: string | null;
};

const field =
    'input-glass h-10 w-full min-w-0 rounded-control px-3 text-sm text-white placeholder:text-white/30 focus:outline-none';

/** Поки турнір триває — тихо оновлювати сітку, рахунки й моменти кожні 20 секунд. */
export function useLiveRefresh(active: boolean) {
    useEffect(() => {
        if (!active) return;
        const timer = window.setInterval(() => {
            if (document.visibilityState !== 'visible') return;
            router.reload({
                only: [
                    'rounds',
                    'lower',
                    'final',
                    'groups',
                    'standings',
                    'winner',
                    'broadcast',
                    'moments',
                ],
            });
        }, 20_000);

        return () => window.clearInterval(timer);
    }, [active]);
}

/** Ефір: плеєр трансляції й коментатор (з посиланням на його LiveCast, коли він у ефірі). */
export function BroadcastPanel({
    broadcast,
    live,
}: {
    broadcast: Broadcast;
    live: LiveMatch[];
}) {
    if (!broadcast && live.length === 0) return null;

    return (
        <section className="gc-solid space-y-3 rounded-xl p-4 sm:p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white">
                <Radio className="size-5 text-red-400" />
                {tr('Наживо')}
            </h2>
            {broadcast?.player && (
                <div className="aspect-video overflow-hidden rounded-xl bg-black">
                    <iframe
                        src={broadcast.player}
                        title={tr('Трансляція турніру')}
                        allow="autoplay; fullscreen; picture-in-picture"
                        allowFullScreen
                        className="size-full"
                    />
                </div>
            )}
            {broadcast?.commentator && (
                <div className="gc-solid-2 flex flex-wrap items-center gap-3 rounded-xl px-3 py-2.5">
                    <Mic className="size-4 text-white/55" />
                    <span className="text-sm text-white/65">
                        {tr('Коментатор')}
                    </span>
                    <Link
                        href={`/${broadcast.commentator.username}`}
                        className="text-sm font-semibold text-white hover:underline"
                    >
                        {broadcast.commentator.name}
                    </Link>
                    {broadcast.livecast_id && (
                        <Link
                            href={`/livecast/${broadcast.livecast_id}`}
                            className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-control bg-red-500/90 px-3 text-xs font-semibold text-white hover:bg-red-500"
                        >
                            <span className="size-1.5 animate-pulse rounded-full bg-white motion-reduce:animate-none" />
                            {tr('Слухати ефір')}
                        </Link>
                    )}
                </div>
            )}
            {broadcast?.stream_url && !broadcast.player && (
                <a
                    href={broadcast.stream_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline"
                >
                    {tr('Відкрити трансляцію')}
                </a>
            )}
            {live.length > 0 && (
                <ul className="grid gap-2 sm:grid-cols-2">
                    {live.map((m) => (
                        <li
                            key={m.id}
                            className="gc-solid-2 flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm"
                        >
                            <span className="rounded-chip bg-red-500/90 px-1.5 text-[10px] font-bold text-white">
                                LIVE
                            </span>
                            <span className="min-w-0 flex-1 truncate text-white">
                                {m.a?.name ?? '—'}
                            </span>
                            <span className="font-display font-semibold text-white tabular-nums">
                                {m.live_score ?? 'vs'}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-right text-white">
                                {m.b?.name ?? '—'}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** Організатор: хто коментує й де трансляція. */
export function BroadcastEditor({
    tournamentId,
    broadcast,
}: {
    tournamentId: number;
    broadcast: Broadcast;
}) {
    const [open, setOpen] = useState(false);
    const form = useForm({
        commentator: broadcast?.commentator?.username ?? '',
        stream_url: broadcast?.stream_url ?? '',
    });
    const error = Object.values(form.errors)[0];

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-sm text-white/75 hover:text-white"
            >
                <Settings2 className="size-4" />
                {tr('Ефір турніру')}
            </button>
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="glass-strong rounded-dialog text-white sm:max-w-md">
                    <DialogTitle className="font-display text-lg">
                        {tr('Ефір турніру')}
                    </DialogTitle>
                    <form
                        className="grid gap-3"
                        onSubmit={(e) => {
                            e.preventDefault();
                            form.post(
                                `/tournaments/${tournamentId}/broadcast`,
                                {
                                    preserveScroll: true,
                                    onSuccess: () => setOpen(false),
                                },
                            );
                        }}
                    >
                        <label className="text-xs text-white/55">
                            {tr('Коментатор — нік на GameCon')}
                            <input
                                value={form.data.commentator}
                                maxLength={40}
                                onChange={(e) =>
                                    form.setData('commentator', e.target.value)
                                }
                                placeholder="@nickname"
                                className={cn(field, 'mt-1')}
                            />
                        </label>
                        <label className="text-xs text-white/55">
                            {tr('Трансляція: канал Twitch або YouTube')}
                            <input
                                value={form.data.stream_url}
                                maxLength={500}
                                onChange={(e) =>
                                    form.setData('stream_url', e.target.value)
                                }
                                placeholder="https://twitch.tv/…"
                                className={cn(field, 'mt-1')}
                            />
                        </label>
                        <p className="text-xs text-white/45">
                            {tr(
                                'Коли коментатор у ефірі LiveCast, глядачі побачать кнопку «Слухати ефір». Рахунок матчу наживо — у вікні матчу.',
                            )}
                        </p>
                        {error && (
                            <p className="text-xs text-red-400">{error}</p>
                        )}
                        <div className="flex justify-end">
                            <button
                                type="submit"
                                disabled={form.processing}
                                className="btn-glow rounded-control px-5 py-2.5 text-sm font-semibold disabled:opacity-50"
                            >
                                {tr('Зберегти')}
                            </button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

/** Організатор у вікні матчу: «наживо» й поточний рахунок для глядачів. */
export function LiveControls({
    tournamentId,
    match,
    score,
    live,
}: {
    tournamentId: number;
    match: { id: number };
    score: string;
    live: boolean;
}) {
    const send = (on: boolean) =>
        router.post(
            `/tournaments/${tournamentId}/matches/${match.id}/live`,
            { live: on, score: score.trim() || null },
            { preserveScroll: true },
        );

    return (
        <div className="flex flex-wrap gap-2">
            <button
                type="button"
                onClick={() => send(true)}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-control bg-red-500/90 px-3 text-sm font-semibold text-white hover:bg-red-500"
            >
                <Radio className="size-4" />
                {live ? tr('Оновити рахунок наживо') : tr('Почати наживо')}
            </button>
            {live && (
                <button
                    type="button"
                    onClick={() => send(false)}
                    className="gc-solid-2 inline-flex h-9 items-center rounded-control px-3 text-sm text-white/70 hover:text-white"
                >
                    {tr('Зняти з ефіру')}
                </button>
            )}
        </div>
    );
}

/** «Моменти» турніру: кліпи глядачів і гравців одразу в стрічці турніру. */
export function TournamentMoments({
    tournamentId,
    moments,
    canAdd,
}: {
    tournamentId: number;
    moments: TournamentMoment[];
    canAdd: boolean;
}) {
    const [watch, setWatch] = useState<TournamentMoment | null>(null);
    const [adding, setAdding] = useState(false);
    const form = useForm({ url: '', title: '' });
    if (moments.length === 0 && !canAdd) return null;

    return (
        <section className="gc-solid rounded-xl p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
                <h2 className="flex flex-1 items-center gap-2 font-display text-lg font-semibold text-white">
                    <Clapperboard className="size-5 text-white/60" />
                    {tr('Моменти турніру')}
                </h2>
                {canAdd && !adding && (
                    <button
                        type="button"
                        onClick={() => setAdding(true)}
                        className="gc-solid-2 inline-flex h-9 items-center gap-1.5 rounded-control px-3 text-sm text-white/75 hover:text-white"
                    >
                        <Plus className="size-4" />
                        {tr('Додати кліп')}
                    </button>
                )}
            </div>
            {adding && (
                <form
                    className="mb-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
                    onSubmit={(e) => {
                        e.preventDefault();
                        form.post(`/tournaments/${tournamentId}/moments`, {
                            preserveScroll: true,
                            onSuccess: () => {
                                form.reset();
                                setAdding(false);
                            },
                        });
                    }}
                >
                    <input
                        value={form.data.url}
                        required
                        maxLength={500}
                        onChange={(e) => form.setData('url', e.target.value)}
                        placeholder={tr(
                            'Посилання на кліп YouTube, Twitch чи Medal',
                        )}
                        className={field}
                    />
                    <input
                        value={form.data.title}
                        maxLength={140}
                        onChange={(e) => form.setData('title', e.target.value)}
                        placeholder={tr('Що сталося (необов’язково)')}
                        className={field}
                    />
                    <button
                        type="submit"
                        disabled={form.processing}
                        className="btn-glow h-10 rounded-control px-4 text-sm font-semibold disabled:opacity-50"
                    >
                        {tr('Додати')}
                    </button>
                    {Object.values(form.errors)[0] && (
                        <p className="text-xs text-red-400 sm:col-span-3">
                            {Object.values(form.errors)[0]}
                        </p>
                    )}
                </form>
            )}
            {moments.length === 0 ? (
                <p className="text-sm text-white/50">
                    {tr(
                        'Тут з’являться найкращі моменти матчів — додайте перший кліп.',
                    )}
                </p>
            ) : (
                <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {moments.map((m) => (
                        <li key={m.id}>
                            <button
                                type="button"
                                onClick={() =>
                                    m.player || m.video
                                        ? setWatch(m)
                                        : window.open(
                                              m.url,
                                              '_blank',
                                              'noopener',
                                          )
                                }
                                className="group block w-full text-left"
                            >
                                <span className="gc-solid-2 block aspect-video overflow-hidden rounded-xl">
                                    {m.thumbnail ? (
                                        <img
                                            src={thumb(m.thumbnail, 640)}
                                            alt=""
                                            loading="lazy"
                                            className="size-full object-cover transition group-hover:scale-[1.03] motion-reduce:transition-none"
                                        />
                                    ) : (
                                        <span className="grid size-full place-items-center text-white/40">
                                            <Clapperboard className="size-6" />
                                        </span>
                                    )}
                                </span>
                                <span className="mt-1.5 line-clamp-2 block text-sm font-medium text-white">
                                    {m.title}
                                </span>
                                <span className="block truncate text-xs text-white/45">
                                    {m.user.name} · {m.provider}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <Dialog
                open={watch !== null}
                onOpenChange={(o) => !o && setWatch(null)}
            >
                <DialogContent className="glass-strong rounded-dialog text-white sm:max-w-3xl">
                    <DialogTitle className="font-display text-lg">
                        {watch?.title}
                    </DialogTitle>
                    {watch?.video ? (
                        <video
                            src={watch.video}
                            controls
                            autoPlay
                            className="aspect-video w-full rounded-xl bg-black"
                        />
                    ) : (
                        watch?.player && (
                            <iframe
                                src={watch.player}
                                title={watch.title}
                                allow="autoplay; fullscreen"
                                allowFullScreen
                                className="aspect-video w-full rounded-xl bg-black"
                            />
                        )
                    )}
                </DialogContent>
            </Dialog>
        </section>
    );
}

/** MVP турніру: глядачі голосують тиждень після завершення; потім — звання. */
export function MvpVote({
    tournamentId,
    mvp,
    entries,
    myEntry,
    canVote,
}: {
    tournamentId: number;
    mvp: NonNullable<Mvp>;
    entries: EntryCard[];
    myEntry: number | null;
    canVote: boolean;
}) {
    const byId = new Map(entries.map((e) => [e.id, e]));
    const votes = new Map(mvp.leaders.map((l) => [l.entry_id, l.votes]));
    const winner = mvp.mvp_id ? byId.get(mvp.mvp_id) : null;
    const list = mvp.open
        ? [...entries].sort(
              (x, y) => (votes.get(y.id) ?? 0) - (votes.get(x.id) ?? 0),
          )
        : mvp.leaders
              .map((l) => byId.get(l.entry_id))
              .filter((e): e is EntryCard => e !== undefined);

    return (
        <section className="gc-solid rounded-xl p-4 sm:p-5">
            <h2 className="mb-1 flex items-center gap-2 font-display text-lg font-semibold text-white">
                <Crown className="size-5 text-amber-300" />
                {tr('MVP турніру')}
            </h2>
            <p className="mb-3 text-xs text-white/50">
                {mvp.open
                    ? tr(
                          'Хто зіграв найкраще? Голосування триває тиждень після фіналу. Голосів: {n}',
                          { n: mvp.total },
                      )
                    : winner
                      ? tr('Голосування завершено. Голосів: {n}', {
                            n: mvp.total,
                        })
                      : tr('Голосування завершено без голосів.')}
            </p>
            {winner && (
                <Link
                    href={`/tournaments/${tournamentId}/players/${winner.id}`}
                    className="mb-3 flex items-center gap-3 rounded-xl bg-amber-400/10 px-3 py-2.5 ring-1 ring-amber-300/30"
                >
                    <Crown className="size-5 text-amber-300" />
                    <span className="font-display text-lg font-bold text-white">
                        {winner.name}
                    </span>
                    <span className="ml-auto text-xs text-white/55 tabular-nums">
                        {tr('{n} голосів', { n: votes.get(winner.id) ?? 0 })}
                    </span>
                </Link>
            )}
            <ul className="grid gap-1.5 sm:grid-cols-2">
                {list.slice(0, mvp.open ? 16 : 5).map((e) => {
                    const mine = mvp.mine === e.id;
                    const count = votes.get(e.id) ?? 0;
                    const pct = mvp.total
                        ? Math.round((count / mvp.total) * 100)
                        : 0;
                    return (
                        <li
                            key={e.id}
                            className="gc-solid-2 relative flex items-center gap-2 overflow-hidden rounded-control px-3 py-2"
                        >
                            <span
                                aria-hidden
                                className="absolute inset-y-0 left-0 bg-primary/10"
                                style={{ width: `${pct}%` }}
                            />
                            <Link
                                href={`/tournaments/${tournamentId}/players/${e.id}`}
                                className="relative min-w-0 flex-1 truncate text-sm text-white hover:underline"
                            >
                                {e.name}
                            </Link>
                            <span className="relative text-xs text-white/55 tabular-nums">
                                {count}
                            </span>
                            {mvp.open && canVote && e.id !== myEntry && (
                                <button
                                    type="button"
                                    aria-pressed={mine}
                                    onClick={() =>
                                        router.post(
                                            `/tournaments/${tournamentId}/mvp`,
                                            { entry_id: e.id },
                                            { preserveScroll: true },
                                        )
                                    }
                                    className={cn(
                                        'relative h-7 rounded-control px-2.5 text-xs font-semibold',
                                        mine
                                            ? 'bg-primary text-white'
                                            : 'bg-white/10 text-white/75 hover:bg-white/15',
                                    )}
                                >
                                    {mine ? tr('Мій MVP') : tr('Голос')}
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
