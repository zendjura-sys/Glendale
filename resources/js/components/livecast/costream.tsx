import {
    Check,
    Grid2x2,
    Handshake,
    Loader2,
    LogOut,
    Maximize2,
    Radio,
    UserPlus,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/gc/user-avatar';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { VoiceVideoTile } from '@/lib/voice';
import type { UserCard } from '@/types';

/** Група 8C: спільний ефір 2–4 стримерів (сітка чи фокус, спільний чат) і позначки рестріму. */

export type CoMember = {
    user: UserCard | null;
    identity: string;
    host: boolean;
    status: 'invited' | 'live';
};

export type CoStreamState = {
    layout: 'grid' | 'focus';
    focus: number | null;
    members: CoMember[];
    live: number;
    max: number;
    mine: 'invited' | 'live' | null;
};

type RestreamItem = { key: string; name: string };

const fail = (e: unknown) =>
    toast.error(
        e instanceof ApiError ? e.message : tr('Не вдалося. Спробуйте ще раз.'),
    );

function Mount({ tile }: { tile: VoiceVideoTile }) {
    const host = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const node = host.current;
        if (!node) return;
        node.replaceChildren(tile.el);
        void tile.el.play().catch(() => undefined);

        return () => {
            if (tile.el.parentElement === node) node.removeChild(tile.el);
        };
    }, [tile.el, tile.id]);

    return (
        <div
            ref={host}
            className="absolute inset-0 [&>video]:h-full [&>video]:w-full [&>video]:object-contain"
        />
    );
}

/** Одне відео на стримера: екран, якщо він його показує, інакше камера / полотно студії. */
export function tilesByStreamer(videos: VoiceVideoTile[]): VoiceVideoTile[] {
    const by = new Map<string, VoiceVideoTile>();
    for (const v of videos) {
        const had = by.get(v.identity);
        if (!had || (v.screen && !had.screen)) by.set(v.identity, v);
    }

    return [...by.values()];
}

/**
 * Сцена спільного ефіру: сітка 2×2 або один у фокусі зі смужкою решти.
 * Кліком по смужці глядач сам перемикає, кого дивитися великим.
 */
export function CoStage({
    videos,
    costream,
}: {
    videos: VoiceVideoTile[];
    costream: CoStreamState;
}) {
    const tiles = tilesByStreamer(videos);
    const order = costream.members.map((m) => m.identity);
    tiles.sort((a, b) => order.indexOf(a.identity) - order.indexOf(b.identity));
    const [mine, setMine] = useState<string | null>(null);
    const nameOf = (t: VoiceVideoTile) =>
        costream.members.find((m) => m.identity === t.identity)?.user?.name ??
        t.name;
    const focusId =
        mine ??
        (costream.layout === 'focus' && costream.focus
            ? `u${costream.focus}`
            : null);
    const focus = focusId
        ? (tiles.find((t) => t.identity === focusId) ?? tiles[0])
        : null;

    if (focus) {
        const rest = tiles.filter((t) => t !== focus);

        return (
            <div className="absolute inset-0 flex flex-col">
                <div className="relative min-h-0 flex-1">
                    <Mount tile={focus} />
                    <Label name={nameOf(focus)} />
                </div>
                {rest.length > 0 && (
                    <div className="flex h-[22%] gap-1 p-1">
                        {rest.map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setMine(t.identity)}
                                aria-label={tr('Дивитися {name}', {
                                    name: nameOf(t),
                                })}
                                className="relative aspect-video h-full overflow-hidden rounded-lg ring-1 ring-white/15 hover:ring-white/40"
                            >
                                <Mount tile={t} />
                                <Label name={nameOf(t)} small />
                            </button>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    return (
        <div
            className={cn(
                'absolute inset-0 grid gap-1 p-1',
                tiles.length > 2 ? 'grid-cols-2 grid-rows-2' : 'grid-cols-2',
            )}
        >
            {tiles.map((t) => (
                <button
                    key={t.id}
                    type="button"
                    onClick={() => setMine(t.identity)}
                    aria-label={tr('Дивитися {name}', { name: nameOf(t) })}
                    className="relative overflow-hidden rounded-lg bg-black"
                >
                    <Mount tile={t} />
                    <Label name={nameOf(t)} />
                </button>
            ))}
        </div>
    );
}

function Label({ name, small }: { name: string; small?: boolean }) {
    return (
        <span
            className={cn(
                'absolute bottom-1.5 left-1.5 rounded-md bg-black/60 font-semibold text-white backdrop-blur',
                small ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-xs',
            )}
        >
            {name}
        </span>
    );
}

/** «Також на Twitch · YouTube» — куди ще йде рестрім із ПК-студії. */
export function RestreamBadges({ items }: { items: RestreamItem[] }) {
    if (!items.length) return null;

    return (
        <span className="inline-flex flex-wrap items-center gap-1 text-xs text-white/55">
            {tr('Також на')}
            {items.map((r) => (
                <span
                    key={r.key}
                    className="rounded-md bg-white/[0.08] px-1.5 py-0.5 font-semibold text-white/75"
                >
                    {r.name}
                </span>
            ))}
        </span>
    );
}

/**
 * Панель спільного ефіру: ведучий кличе друзів і обирає розкладку; запрошений приймає;
 * співведучий бачить підказку, звідки вийти в ефір, і може піти.
 */
export function CoStreamPanel({
    streamId,
    costream,
    isHost,
    onState,
}: {
    streamId: number;
    costream: CoStreamState;
    isHost: boolean;
    onState: (s: unknown) => void;
}) {
    const [busy, setBusy] = useState(false);
    const [friends, setFriends] = useState<
        (UserCard & { streaming?: boolean })[] | null
    >(null);
    const call = async (
        method: 'POST' | 'PATCH' | 'DELETE',
        path: string,
        body?: Record<string, unknown>,
    ) => {
        setBusy(true);
        try {
            onState(
                await api(
                    method,
                    `/livecast/${streamId}/costream${path}`,
                    body,
                ),
            );
        } catch (e) {
            fail(e);
        } finally {
            setBusy(false);
        }
    };
    const openInvite = async () => {
        try {
            setFriends(
                (
                    await api<{
                        friends: (UserCard & { streaming?: boolean })[];
                    }>('GET', `/livecast/${streamId}/costream/friends`)
                ).friends,
            );
        } catch (e) {
            fail(e);
        }
    };
    const live = costream.members.filter((m) => m.status === 'live');
    const full = costream.members.length >= costream.max;

    if (!isHost && costream.mine === null && live.length < 2) return null;

    return (
        <div className="space-y-2 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
            <div className="flex items-center gap-2">
                <Handshake className="size-4 text-sky-300" />
                <p className="flex-1 text-sm font-semibold text-white">
                    {tr('Спільний ефір')}
                    <span className="ml-1.5 text-xs font-normal text-white/45">
                        {live.length} / {costream.max}
                    </span>
                </p>
                {isHost && live.length > 1 && (
                    <div className="flex gap-1">
                        <button
                            type="button"
                            disabled={busy}
                            aria-pressed={costream.layout === 'grid'}
                            onClick={() =>
                                void call('PATCH', '/layout', {
                                    layout: 'grid',
                                })
                            }
                            className={cn(
                                'inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs',
                                costream.layout === 'grid'
                                    ? 'bg-white/15 text-white'
                                    : 'text-white/60 hover:bg-white/[0.06]',
                            )}
                        >
                            <Grid2x2 className="size-3.5" />
                            {tr('Сітка')}
                        </button>
                    </div>
                )}
            </div>

            <div className="flex flex-wrap gap-2">
                {costream.members.map((m) => (
                    <div
                        key={m.identity}
                        className={cn(
                            'inline-flex items-center gap-2 rounded-xl bg-white/[0.05] py-1 pr-1.5 pl-1 text-sm',
                            m.status === 'invited' && 'opacity-60',
                        )}
                    >
                        {m.user && <UserAvatar user={m.user} size="sm" />}
                        <span className="text-white/85">{m.user?.name}</span>
                        {m.host && (
                            <span className="text-[10px] text-white/45">
                                {tr('ведучий')}
                            </span>
                        )}
                        {m.status === 'invited' && (
                            <span className="text-[10px] text-white/45">
                                {tr('запрошено')}
                            </span>
                        )}
                        {isHost && m.status === 'live' && live.length > 1 && (
                            <button
                                type="button"
                                disabled={busy}
                                aria-label={tr('У фокус')}
                                title={tr('У фокус')}
                                onClick={() =>
                                    void call('PATCH', '/layout', {
                                        layout: 'focus',
                                        focus: Number(m.identity.slice(1)),
                                    })
                                }
                                className={cn(
                                    'grid size-6 place-items-center rounded-md hover:bg-white/10',
                                    costream.layout === 'focus' &&
                                        costream.focus ===
                                            Number(m.identity.slice(1))
                                        ? 'text-sky-300'
                                        : 'text-white/50',
                                )}
                            >
                                <Maximize2 className="size-3.5" />
                            </button>
                        )}
                        {isHost && !m.host && (
                            <button
                                type="button"
                                disabled={busy}
                                aria-label={tr('Прибрати з ефіру')}
                                onClick={() =>
                                    void call(
                                        'DELETE',
                                        `/${m.identity.slice(1)}`,
                                    )
                                }
                                className="grid size-6 place-items-center rounded-md text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                <X className="size-3.5" />
                            </button>
                        )}
                    </div>
                ))}
            </div>

            {costream.mine === 'invited' && (
                <div className="flex flex-wrap items-center gap-2">
                    <p className="flex-1 text-sm text-white/70">
                        {tr('Вас кличуть у спільний ефір.')}
                    </p>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void call('POST', '/accept')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-sm font-semibold text-white"
                    >
                        <Check className="size-4" />
                        {tr('Приєднатися')}
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void call('DELETE', '')}
                        className="inline-flex h-9 items-center rounded-xl bg-white/[0.08] px-3 text-sm text-white"
                    >
                        {tr('Відхилити')}
                    </button>
                </div>
            )}
            {costream.mine === 'live' && (
                <div className="flex flex-wrap items-center gap-2">
                    <p className="flex flex-1 items-center gap-1.5 text-sm text-white/70">
                        <Radio className="size-4 text-rose-300" />
                        {tr(
                            'Ви співведучий: вийдіть в ефір із застосунку GameCon чи ПК-студії — глядачі побачать вас поруч.',
                        )}
                    </p>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void call('DELETE', '')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.08] px-3 text-sm text-white"
                    >
                        <LogOut className="size-4" />
                        {tr('Вийти зі спільного ефіру')}
                    </button>
                </div>
            )}

            {isHost && !full && (
                <div className="space-y-2">
                    {friends === null ? (
                        <button
                            type="button"
                            onClick={() => void openInvite()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.08] px-3 text-sm font-semibold text-white hover:bg-white/[0.12]"
                        >
                            <UserPlus className="size-4" />
                            {tr('Покликати стримера')}
                        </button>
                    ) : friends.length === 0 ? (
                        <p className="text-xs text-white/45">
                            {tr(
                                'У спільний ефір можна покликати друзів — їх поки немає.',
                            )}
                        </p>
                    ) : (
                        <div className="flex flex-wrap gap-1.5">
                            {friends.slice(0, 12).map((f) => (
                                <button
                                    key={f.id}
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                        void call(
                                            'POST',
                                            `/invite/${f.id}`,
                                        ).then(() =>
                                            setFriends(
                                                (list) =>
                                                    list?.filter(
                                                        (x) => x.id !== f.id,
                                                    ) ?? null,
                                            ),
                                        )
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] py-1 pr-2.5 pl-1 text-sm text-white hover:bg-white/[0.1]"
                                >
                                    {busy ? (
                                        <Loader2 className="size-4 animate-spin" />
                                    ) : (
                                        <UserAvatar user={f} size="sm" />
                                    )}
                                    {f.name}
                                    {f.streaming && (
                                        <span className="rounded bg-rose-500 px-1 text-[9px] font-bold">
                                            LIVE
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
