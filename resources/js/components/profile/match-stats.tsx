import { thumb } from '@/lib/thumb';
import { Crosshair, Eye, EyeOff, Share2, Swords, Package } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { RowSkeleton } from '@/components/gc/skeletons';
import { Widget } from '@/components/gc/widget';
import { asViewer, useProfilePreview } from '@/lib/profile-preview';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';

type GameMatch = {
    id: string;
    win: boolean;
    map: string | null;
    score: string | null;
    kills: number;
    deaths: number;
    assists: number;
    kd: number;
    hero: string | null;
    at: string | null;
};

type GameStats = {
    game: 'cs2' | 'dota';
    nickname: string;
    level: number | null;
    elo: number | null;
    rank: string | null;
    matches_total: number;
    win_rate: number;
    kd: number | null;
    url: string;
    matches: GameMatch[];
};

type MatchesResponse = {
    cs2: GameStats | null;
    dota: GameStats | null;
    faceit: boolean;
};

type InventoryItem = {
    name: string;
    type: string | null;
    rarity: string | null;
    color: string | null;
    image: string | null;
    count: number;
    url: string;
    price: number | null;
};

type Inventory = {
    items: InventoryItem[];
    count: number;
    total: number | null;
    priced: number;
    currency: string;
};

const GAME_LABEL: Record<GameStats['game'], string> = {
    cs2: 'CS2',
    dota: 'Dota 2',
};

function money(value: number): string {
    return `${value.toLocaleString('uk-UA', { maximumFractionDigits: 0 })} ₴`;
}

/** Своя статистика (для лобі) — null, поки не завантажено або нема чого показати. */
export function useMatchStats(username: string | null) {
    const [data, setData] = useState<MatchesResponse | null>(null);
    const preview = useProfilePreview();
    useEffect(() => {
        if (!username) return;
        let alive = true;
        api<MatchesResponse>('GET', asViewer(`/u/${username}/matches`, preview))
            .then((d) => alive && setData(d))
            .catch(
                () =>
                    alive && setData({ cs2: null, dota: null, faceit: false }),
            );

        return () => {
            alive = false;
        };
    }, [username, preview]);

    return data;
}

export function useInventory(username: string | null) {
    const [data, setData] = useState<{
        inventory: Inventory | null;
        hidden: boolean;
        own: boolean;
    } | null>(null);
    const preview = useProfilePreview();
    useEffect(() => {
        if (!username) return;
        let alive = true;
        api<{ inventory: Inventory | null; hidden: boolean; own: boolean }>(
            'GET',
            asViewer(`/u/${username}/inventory`, preview),
        )
            .then((d) => alive && setData(d))
            .catch(
                () =>
                    alive &&
                    setData({ inventory: null, hidden: false, own: false }),
            );

        return () => {
            alive = false;
        };
    }, [username, preview]);

    return [data, setData] as const;
}

function Stat({ label, value }: { label: string; value: string | number }) {
    return (
        <div className="gc-solid-2 min-w-0 rounded-xl px-2.5 py-2">
            <div className="truncate text-[11px] text-white/50">{label}</div>
            <div className="truncate text-sm font-semibold text-white tabular-nums">
                {value}
            </div>
        </div>
    );
}

function MatchRow({
    game,
    match,
    canShare,
}: {
    game: GameStats['game'];
    match: GameMatch;
    canShare: boolean;
}) {
    const [busy, setBusy] = useState(false);
    const share = () => {
        setBusy(true);
        api<{ url: string }>('POST', '/matches/share', {
            game,
            match_id: match.id,
        })
            .then(() => toast.success(tr('Матч опубліковано у стрічці')))
            .catch((e: Error) => toast.error(e.message))
            .finally(() => setBusy(false));
    };

    return (
        <li className="flex items-center gap-2 text-sm">
            <span
                className={
                    match.win
                        ? 'w-5 shrink-0 text-center text-xs font-bold text-emerald-400'
                        : 'w-5 shrink-0 text-center text-xs font-bold text-rose-400'
                }
                title={match.win ? tr('Перемога') : tr('Поразка')}
            >
                {match.win ? '▲' : '▼'}
            </span>
            <span className="min-w-0 flex-1 truncate text-white/80">
                {match.map ?? match.hero ?? tr('Матч')}
                {match.score ? (
                    <span className="ml-1.5 text-white/40">{match.score}</span>
                ) : null}
            </span>
            <span className="shrink-0 text-xs text-white/60 tabular-nums">
                {match.kills}/{match.deaths}/{match.assists}
            </span>
            {canShare && (
                <button
                    type="button"
                    disabled={busy}
                    onClick={share}
                    aria-label={tr('Поділитися матчем')}
                    title={tr('Поділитися матчем')}
                    className="shrink-0 rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white disabled:opacity-40"
                >
                    <Share2 className="size-3.5" />
                </button>
            )}
        </li>
    );
}

/** Картка однієї гри: рівень/ранг, головні цифри й останні матчі. */
function GameStatsCard({
    stats,
    canShare,
    limit = 5,
}: {
    stats: GameStats;
    canShare: boolean;
    limit?: number;
}) {
    return (
        <div className="space-y-2.5">
            <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-white">
                    {GAME_LABEL[stats.game]}
                </span>
                <a
                    href={stats.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 truncate text-xs text-white/50 hover:text-white"
                >
                    {stats.nickname}
                </a>
                {stats.level ? (
                    <span className="ml-auto shrink-0 rounded-full bg-orange-500/20 px-2 py-0.5 text-xs font-bold text-orange-300">
                        {tr('Рівень {level}', { level: stats.level })}
                    </span>
                ) : stats.rank ? (
                    <span className="ml-auto shrink-0 rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-300">
                        {stats.rank}
                    </span>
                ) : null}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
                {stats.elo ? (
                    <Stat label="ELO" value={stats.elo} />
                ) : (
                    <Stat label={tr('Матчів')} value={stats.matches_total} />
                )}
                <Stat label={tr('Перемоги')} value={`${stats.win_rate}%`} />
                {stats.kd !== null ? (
                    <Stat label="K/D" value={stats.kd} />
                ) : (
                    <Stat
                        label="KDA"
                        value={stats.matches[0] ? stats.matches[0].kd : '—'}
                    />
                )}
            </div>
            {stats.matches.length > 0 && (
                <ul className="space-y-1.5">
                    {stats.matches.slice(0, limit).map((m) => (
                        <MatchRow
                            key={m.id}
                            game={stats.game}
                            match={m}
                            canShare={canShare}
                        />
                    ))}
                </ul>
            )}
        </div>
    );
}

function CompareRow({
    label,
    me,
    them,
}: {
    label: string;
    me: number | null | undefined;
    them: number | null | undefined;
}) {
    if (me == null && them == null) return null;
    const better = (me ?? 0) > (them ?? 0);
    const worse = (me ?? 0) < (them ?? 0);

    return (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm tabular-nums">
            <span
                className={
                    better
                        ? 'text-right font-semibold text-emerald-400'
                        : 'text-right text-white/80'
                }
            >
                {me ?? '—'}
            </span>
            <span className="text-xs text-white/40">{label}</span>
            <span
                className={
                    worse ? 'font-semibold text-emerald-400' : 'text-white/80'
                }
            >
                {them ?? '—'}
            </span>
        </div>
    );
}

function Compare({ username }: { username: string }) {
    const [data, setData] = useState<{
        me: MatchesResponse;
        them: MatchesResponse;
    } | null>(null);
    const [open, setOpen] = useState(false);
    const load = () => {
        setOpen(true);
        api<{ me: MatchesResponse; them: MatchesResponse }>(
            'GET',
            `/u/${username}/matches/compare`,
        )
            .then(setData)
            .catch((e: Error) => {
                setOpen(false);
                toast.error(e.message);
            });
    };

    if (!open) {
        return (
            <button
                type="button"
                onClick={load}
                className="gc-solid-2 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-white hover:brightness-110"
            >
                <Swords className="size-4" />
                {tr('Порівняти зі мною')}
            </button>
        );
    }
    if (!data) return <RowSkeleton avatar="none" />;

    return (
        <div className="space-y-3 rounded-xl border border-white/10 p-3">
            <div className="grid grid-cols-[1fr_auto_1fr] gap-2 text-xs text-white/50">
                <span className="text-right">{tr('Я')}</span>
                <span />
                <span>@{username}</span>
            </div>
            {(['cs2', 'dota'] as const).map((game) => {
                const me = data.me[game];
                const them = data.them[game];
                if (!me && !them) return null;

                return (
                    <div key={game} className="space-y-1">
                        <div className="text-center text-xs font-semibold text-white/70">
                            {GAME_LABEL[game]}
                        </div>
                        <CompareRow label="ELO" me={me?.elo} them={them?.elo} />
                        <CompareRow
                            label={tr('Перемоги, %')}
                            me={me?.win_rate}
                            them={them?.win_rate}
                        />
                        <CompareRow label="K/D" me={me?.kd} them={them?.kd} />
                        <CompareRow
                            label={tr('Матчів')}
                            me={me?.matches_total}
                            them={them?.matches_total}
                        />
                    </div>
                );
            })}
        </div>
    );
}

/** Блок профілю «Статистика матчів»: CS2 (Faceit) і Dota 2 (OpenDota). */
export function MatchStatsBlock({
    username,
    isSelf,
    canCompare,
}: {
    username: string;
    isSelf: boolean;
    canCompare: boolean;
}) {
    const data = useMatchStats(username);
    if (data && !data.cs2 && !data.dota) return null;

    return (
        <Widget title={tr('Статистика матчів')} icon={Crosshair}>
            <div className="space-y-4 px-1">
                {data === null ? (
                    <>
                        <RowSkeleton avatar="none" />
                        <RowSkeleton avatar="none" />
                    </>
                ) : (
                    <>
                        {data.cs2 && (
                            <GameStatsCard stats={data.cs2} canShare={isSelf} />
                        )}
                        {data.dota && (
                            <GameStatsCard
                                stats={data.dota}
                                canShare={isSelf}
                            />
                        )}
                        {!isSelf && canCompare && (
                            <Compare username={username} />
                        )}
                    </>
                )}
            </div>
        </Widget>
    );
}

function InventoryGrid({
    items,
    limit,
}: {
    items: InventoryItem[];
    limit?: number;
}) {
    return (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {items.slice(0, limit).map((item) => (
                <a
                    key={item.name}
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    title={[item.name, item.rarity].filter(Boolean).join(' · ')}
                    className="gc-solid-2 relative flex min-w-0 flex-col items-center gap-1 rounded-xl p-1.5 hover:brightness-110"
                    style={{
                        boxShadow: item.color
                            ? `inset 0 -2px 0 ${item.color}`
                            : undefined,
                    }}
                >
                    {item.image ? (
                        <img
                            src={thumb(item.image, 640)}
                            alt={item.name}
                            loading="lazy"
                            className="aspect-[4/3] w-full object-contain"
                        />
                    ) : (
                        <Package className="my-3 size-6 text-white/40" />
                    )}
                    <span className="w-full truncate text-center text-[11px] text-white/80">
                        {item.name}
                    </span>
                    <span className="text-[11px] font-semibold text-white tabular-nums">
                        {item.price !== null ? money(item.price) : '—'}
                    </span>
                    {item.count > 1 && (
                        <span className="absolute top-1 right-1 rounded bg-black/60 px-1 text-[10px] text-white">
                            ×{item.count}
                        </span>
                    )}
                </a>
            ))}
        </div>
    );
}

/** Блок профілю «Інвентар CS2»: найдорожчі скіни й загальна вартість; власник може сховати. */
export function Cs2InventoryBlock({ username }: { username: string }) {
    const [data, setData] = useInventory(username);
    if (data && !data.inventory && !data.own) return null;

    const toggle = () => {
        if (!data) return;
        api<{ hidden: boolean }>('PUT', '/settings/inventory', {
            hidden: !data.hidden,
        })
            .then((r) => {
                setData({ ...data, hidden: r.hidden });
                toast.success(
                    r.hidden
                        ? tr('Вітрину сховано від інших')
                        : tr('Вітрину видно всім'),
                );
            })
            .catch((e: Error) => toast.error(e.message));
    };

    return (
        <Widget
            title={tr('Інвентар CS2')}
            icon={Package}
            action={
                data?.own ? (
                    <button
                        type="button"
                        onClick={toggle}
                        aria-label={
                            data.hidden
                                ? tr('Показувати вітрину')
                                : tr('Сховати вітрину')
                        }
                        title={
                            data.hidden
                                ? tr('Показувати вітрину')
                                : tr('Сховати вітрину')
                        }
                        className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white"
                    >
                        {data.hidden ? (
                            <EyeOff className="size-4" />
                        ) : (
                            <Eye className="size-4" />
                        )}
                    </button>
                ) : undefined
            }
        >
            <div className="space-y-3 px-1">
                {data === null ? (
                    <RowSkeleton avatar="none" />
                ) : !data.inventory ? (
                    <p className="text-sm text-white/60">
                        {tr(
                            'Інвентар порожній або закритий у Steam. Відкрийте його в налаштуваннях приватності Steam.',
                        )}
                    </p>
                ) : (
                    <>
                        <div className="flex items-baseline gap-2">
                            <span className="text-lg font-bold text-white tabular-nums">
                                {data.inventory.total !== null
                                    ? money(data.inventory.total)
                                    : '—'}
                            </span>
                            <span className="text-xs text-white/50">
                                {tr('{count} предметів', {
                                    count: data.inventory.count,
                                })}
                            </span>
                            {data.hidden && (
                                <span className="ml-auto text-xs text-amber-300">
                                    {tr('Сховано від інших')}
                                </span>
                            )}
                        </div>
                        <InventoryGrid items={data.inventory.items} />
                        <p className="text-[11px] text-white/40">
                            {tr(
                                'Ціни Steam Market; рідкісні предмети оцінюються поступово.',
                            )}
                        </p>
                    </>
                )}
            </div>
        </Widget>
    );
}

/** Живий блок лобі: мій останній матч. */
export function LobbyMatches({ data }: { data: MatchesResponse }) {
    const stats = data.cs2 ?? data.dota;
    if (!stats) return null;

    return (
        <div className="space-y-2 p-1">
            <GameStatsCard stats={stats} canShare limit={2} />
        </div>
    );
}

/** Живий блок лобі: вартість мого інвентарю й найдорожчі предмети. */
export function LobbyInventory({ inventory }: { inventory: Inventory }) {
    return (
        <div className="space-y-2 p-1">
            <div className="flex items-baseline gap-2">
                <span className="text-sm font-semibold text-white">
                    {tr('Інвентар CS2')}
                </span>
                <span className="ml-auto text-sm font-bold text-white tabular-nums">
                    {inventory.total !== null ? money(inventory.total) : '—'}
                </span>
            </div>
            <InventoryGrid items={inventory.items} limit={3} />
        </div>
    );
}
