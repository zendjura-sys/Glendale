import { Eye, EyeOff, Package, Share2, Swords } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, useSite, useToast } from '@/components/kit';
import { api } from '@/lib/api';

/** Статистика матчів (CS2 — Faceit, Dota 2 — OpenDota) і вітрина інвентарю CS2 — блоки сторінки людини, як на сайті. */

type Match = { id: string; win: boolean; map: string | null; score: string | null; kills: number; deaths: number; assists: number; kd: number; hero: string | null };
type Stats = { game: 'cs2' | 'dota'; nickname: string; level: number | null; elo: number | null; rank: string | null; matches_total: number; win_rate: number; kd: number | null; url: string; matches: Match[] };
type Matches = { cs2: Stats | null; dota: Stats | null; faceit: boolean };
type Item = { name: string; rarity: string | null; color: string | null; image: string | null; count: number; url: string; price: number | null };
type Inventory = { inventory: { items: Item[]; count: number; total: number | null } | null; hidden: boolean; own: boolean };

const LABEL = { cs2: 'CS2', dota: 'Dota 2' } as const;
const money = (v: number): string => `${Math.round(v).toLocaleString('uk-UA')} ₴`;

function Tile({ label, value }: { label: string; value: string | number }) {
    return (
        <div className="min-w-0 rounded-xl bg-white/5 px-2.5 py-2">
            <div className="truncate text-[11px] text-white/50">{label}</div>
            <div className="truncate text-sm font-semibold tabular-nums">{value}</div>
        </div>
    );
}

function GameBlock({ s, canShare }: { s: Stats; canShare: boolean }) {
    const toast = useToast();
    const share = (m: Match): void => {
        api('POST', '/api/v1/site/matches/share', { game: s.game, match_id: m.id })
            .then(() => toast('Матч опубліковано у стрічці.'))
            .catch((e: Error) => toast(e.message, 'error'));
    };
    return (
        <div className="space-y-2">
            <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{LABEL[s.game]}</span>
                <a href={s.url} target="_blank" rel="noreferrer" className="min-w-0 truncate text-xs text-white/50 hover:text-white">
                    {s.nickname}
                </a>
                {s.level ? <span className="ml-auto rounded-full bg-orange-500/20 px-2 py-0.5 text-xs font-bold text-orange-300">Рівень {s.level}</span> : s.rank ? <span className="ml-auto rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-300">{s.rank}</span> : null}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
                {s.elo ? <Tile label="ELO" value={s.elo} /> : <Tile label="Матчів" value={s.matches_total} />}
                <Tile label="Перемоги" value={`${s.win_rate}%`} />
                <Tile label={s.kd !== null ? 'K/D' : 'KDA'} value={s.kd ?? s.matches[0]?.kd ?? '—'} />
            </div>
            <ul className="space-y-1">
                {s.matches.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 text-sm">
                        <span className={m.win ? 'text-xs text-emerald-400' : 'text-xs text-rose-400'} title={m.win ? 'Перемога' : 'Поразка'}>
                            {m.win ? '▲' : '▼'}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-white/80">
                            {m.map ?? m.hero ?? 'Матч'}
                            {m.score && <span className="ml-1.5 text-white/40">{m.score}</span>}
                        </span>
                        <span className="text-xs text-white/60 tabular-nums">
                            {m.kills}/{m.deaths}/{m.assists}
                        </span>
                        {canShare && (
                            <button type="button" title="Поділитися матчем" aria-label="Поділитися матчем" onClick={() => share(m)} className="rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white">
                                <Share2 size={14} />
                            </button>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function Row({ label, me, them }: { label: string; me?: number | null; them?: number | null }) {
    if (me == null && them == null) return null;
    const a = me ?? 0;
    const b = them ?? 0;
    return (
        <div className="grid grid-cols-[1fr_auto_1fr] gap-2 text-sm tabular-nums">
            <span className={a > b ? 'text-right font-semibold text-emerald-400' : 'text-right text-white/80'}>{me ?? '—'}</span>
            <span className="text-xs text-white/40">{label}</span>
            <span className={b > a ? 'font-semibold text-emerald-400' : 'text-white/80'}>{them ?? '—'}</span>
        </div>
    );
}

export function MatchStatsCard({ username, mine }: { username: string; mine: boolean }) {
    const toast = useToast();
    const { data } = useSite<Matches>(`/u/${username}/matches`);
    const [cmp, setCmp] = useState<{ me: Matches; them: Matches } | null>(null);
    if (!data || (!data.cs2 && !data.dota)) return null;
    const compare = (): void => {
        api<{ me: Matches; them: Matches }>('GET', `/api/v1/site/u/${username}/matches/compare`)
            .then(setCmp)
            .catch((e: Error) => toast(e.message, 'error'));
    };
    return (
        <Card title="Статистика матчів">
            <div className="space-y-4">
                {data.cs2 && <GameBlock s={data.cs2} canShare={mine} />}
                {data.dota && <GameBlock s={data.dota} canShare={mine} />}
                {!mine &&
                    (cmp ? (
                        <div className="space-y-2 rounded-xl border border-white/10 p-3">
                            <div className="grid grid-cols-[1fr_auto_1fr] gap-2 text-xs text-white/50">
                                <span className="text-right">Я</span>
                                <span />
                                <span>@{username}</span>
                            </div>
                            {(['cs2', 'dota'] as const).map((g) =>
                                cmp.me[g] || cmp.them[g] ? (
                                    <div key={g} className="space-y-1">
                                        <div className="text-center text-xs font-semibold text-white/70">{LABEL[g]}</div>
                                        <Row label="ELO" me={cmp.me[g]?.elo} them={cmp.them[g]?.elo} />
                                        <Row label="Перемоги, %" me={cmp.me[g]?.win_rate} them={cmp.them[g]?.win_rate} />
                                        <Row label="K/D" me={cmp.me[g]?.kd} them={cmp.them[g]?.kd} />
                                    </div>
                                ) : null,
                            )}
                        </div>
                    ) : (
                        <Button onClick={compare}>
                            <Swords size={16} /> Порівняти зі мною
                        </Button>
                    ))}
            </div>
        </Card>
    );
}

export function Cs2InventoryCard({ username }: { username: string }) {
    const toast = useToast();
    const { data, reload } = useSite<Inventory>(`/u/${username}/inventory`);
    if (!data || (!data.inventory && !data.own)) return null;
    const toggle = (): void => {
        api<{ hidden: boolean }>('PUT', '/api/v1/site/settings/inventory', { hidden: !data.hidden })
            .then((r) => {
                toast(r.hidden ? 'Вітрину сховано від інших.' : 'Вітрину видно всім.');
                return reload();
            })
            .catch((e: Error) => toast(e.message, 'error'));
    };
    const inv = data.inventory;
    return (
        <Card
            title="Інвентар CS2"
            actions={
                data.own ? (
                    <button type="button" onClick={toggle} title={data.hidden ? 'Показувати вітрину' : 'Сховати вітрину'} aria-label={data.hidden ? 'Показувати вітрину' : 'Сховати вітрину'} className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white">
                        {data.hidden ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                ) : undefined
            }
        >
            {!inv ? (
                <p className="text-sm text-white/55">Інвентар порожній або закритий у Steam. Відкрийте його в налаштуваннях приватності Steam.</p>
            ) : (
                <div className="space-y-3">
                    <div className="flex items-baseline gap-2">
                        <span className="text-lg font-bold tabular-nums">{inv.total !== null ? money(inv.total) : '—'}</span>
                        <span className="text-xs text-white/50">{inv.count} предметів</span>
                        {data.hidden && <span className="ml-auto text-xs text-amber-300">Сховано від інших</span>}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                        {inv.items.map((it) => (
                            <a key={it.name} href={it.url} target="_blank" rel="noreferrer" title={[it.name, it.rarity].filter(Boolean).join(' · ')} className="relative flex min-w-0 flex-col items-center gap-1 rounded-xl bg-white/5 p-1.5 hover:bg-white/10" style={{ boxShadow: it.color ? `inset 0 -2px 0 ${it.color}` : undefined }}>
                                {it.image ? <img src={it.image} alt={it.name} loading="lazy" className="aspect-[4/3] w-full object-contain" /> : <Package size={22} className="my-3 text-white/40" />}
                                <span className="w-full truncate text-center text-[11px] text-white/80">{it.name}</span>
                                <span className="text-[11px] font-semibold tabular-nums">{it.price !== null ? money(it.price) : '—'}</span>
                                {it.count > 1 && <span className="absolute top-1 right-1 rounded bg-black/60 px-1 text-[10px]">×{it.count}</span>}
                            </a>
                        ))}
                    </div>
                </div>
            )}
        </Card>
    );
}
