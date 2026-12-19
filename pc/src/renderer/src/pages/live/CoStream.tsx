import { Grid2x2, Handshake, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';

/** Група 8C у ПК: спільний ефір 2–4 стримерів — керування ведучого, запрошення в Студії, сітка в глядача. */

export type CoMember = { user: User; identity: string; host: boolean; status: 'invited' | 'live' };
export type CoStreamState = { layout: 'grid' | 'focus'; focus: number | null; members: CoMember[]; live: number; max: number; mine: string | null };
export type RestreamItem = { key: string; name: string };
type Candidate = User & { streaming: boolean };

const base = (id: number): string => `/api/v1/site/livecast/${id}`;

export const PLATFORM_COLORS: Record<string, string> = { gamecon: '#8fa6ff', twitch: '#9146ff', youtube: '#ff3b30', kick: '#53fc18', facebook: '#1877f2', custom: '#a1a1aa' };

/** Де ще йде ефір (рестрім із ПК-студії). */
export function RestreamBadges({ items }: { items?: RestreamItem[] }): React.JSX.Element | null {
    if (!items?.length) return null;
    return (
        <span className="flex flex-wrap items-center gap-1 text-[11px] text-white/50">
            Також на
            {items.map((r) => (
                <span key={r.key} className="rounded-md px-1.5 py-0.5 font-semibold text-white ring-1 ring-white/10" style={{ background: `${PLATFORM_COLORS[r.key] ?? '#71717a'}33` }}>
                    {r.name}
                </span>
            ))}
        </span>
    );
}

/**
 * Розкладка відео спільного ефіру: сітка 2×2 або один у фокусі (решта — смужкою знизу).
 * Обгортки — по одній на стримера (identity «u{id}»); глядач може клацнути, щоб дивитися когось одного.
 */
export function applyCoLayout(container: HTMLElement, wrappers: Map<string, HTMLElement>, costream: CoStreamState | null | undefined, pick: string | null): void {
    const order = costream?.members.filter((m) => m.status === 'live').map((m) => m.identity) ?? [];
    const ids = [...wrappers.keys()].sort((a, b) => (order.indexOf(a) + 99 * Number(!order.includes(a))) - (order.indexOf(b) + 99 * Number(!order.includes(b))));
    const n = ids.length;
    const focus = pick ?? (costream?.layout === 'focus' ? `u${costream.focus ?? ''}` : null);
    const focused = focus && wrappers.has(focus) ? focus : null;
    if (n <= 1 || !focused) {
        container.className = n <= 1 ? 'h-full w-full' : `grid h-full w-full gap-1 ${n === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2'}`;
        ids.forEach((id, i) => {
            const w = wrappers.get(id)!;
            w.className = 'relative min-h-0 min-w-0 overflow-hidden bg-black';
            w.style.cssText = `order:${i}`;
        });
        return;
    }
    container.className = 'relative h-full w-full';
    let slot = 0;
    for (const id of ids) {
        const w = wrappers.get(id)!;
        if (id === focused) {
            w.className = 'absolute inset-0 overflow-hidden bg-black';
            w.style.cssText = '';
        } else {
            w.className = 'absolute bottom-3 z-10 aspect-video w-44 cursor-pointer overflow-hidden rounded-xl bg-black ring-2 ring-white/20';
            w.style.cssText = `left:${12 + slot * 188}px`;
            slot++;
        }
    }
}

/** Ведучий: покликати друзів, бачити учасників, ставити когось у фокус чи прибирати. */
export function CoStreamBox({ id, costream, onState }: { id: number; costream: CoStreamState; onState: (s: unknown) => void }): React.JSX.Element {
    const toast = useToast();
    const [friends, setFriends] = useState<Candidate[] | null>(null);
    const call = (method: string, path: string, body?: unknown): Promise<void> =>
        api(method, `${base(id)}${path}`, body).then(onState, (e: Error) => toast(e.message, 'error'));
    const full = costream.members.length >= costream.max;
    return (
        <>
            <div className="flex items-center gap-2 pt-1 text-xs font-semibold tracking-wide text-white/50 uppercase">
                <Handshake size={12} /> Спільний ефір · {costream.live}/{costream.max}
                <button
                    type="button"
                    title="Усі стримери сіткою"
                    onClick={() => void call('PATCH', '/costream/layout', { layout: 'grid' })}
                    className={`ml-auto flex items-center gap-1 normal-case ${costream.layout === 'grid' ? 'text-neon-cyan' : 'text-white/50 hover:text-white'}`}
                >
                    <Grid2x2 size={12} /> Сітка
                </button>
            </div>
            {costream.members.map((m) => (
                <div key={m.identity} className="flex items-center gap-2">
                    <Avatar user={m.user} size={22} />
                    <span className={`flex-1 truncate ${m.status === 'live' ? '' : 'text-white/45'}`}>
                        {m.user.name}
                        {m.host ? ' · ви' : m.status === 'invited' ? ' · чекаємо' : ''}
                    </span>
                    {m.status === 'live' && (
                        <button
                            type="button"
                            onClick={() => void call('PATCH', '/costream/layout', { layout: 'focus', focus: m.user.id })}
                            className={`rounded-md px-1.5 text-[11px] ring-1 ${costream.layout === 'focus' && costream.focus === m.user.id ? 'bg-neon-cyan/20 text-neon-cyan ring-neon-cyan/40' : 'text-white/60 ring-white/10 hover:text-white'}`}
                        >
                            У фокус
                        </button>
                    )}
                    {!m.host && (
                        <button type="button" aria-label="Прибрати зі спільного ефіру" onClick={() => void call('DELETE', `/costream/${m.user.id}`)} className="text-white/50 hover:text-white">
                            <X size={14} />
                        </button>
                    )}
                </div>
            ))}
            {full ? (
                <p className="text-xs text-white/40">У спільному ефірі вже {costream.max} стримери.</p>
            ) : friends === null ? (
                <Button
                    small
                    tone="ghost"
                    onClick={() =>
                        void api<{ friends: Candidate[] }>('GET', `${base(id)}/costream/friends`).then(
                            (r) => setFriends(r.friends),
                            (e: Error) => toast(e.message, 'error'),
                        )
                    }
                >
                    Покликати друга в ефір
                </Button>
            ) : friends.length === 0 ? (
                <p className="text-xs text-white/40">Немає друзів, яких можна покликати.</p>
            ) : (
                <div className="max-h-40 space-y-1 overflow-y-auto">
                    {friends.map((f) => (
                        <div key={f.id} className="flex items-center gap-2">
                            <Avatar user={f} size={22} />
                            <span className="flex-1 truncate">
                                {f.name}
                                {f.streaming ? <span className="text-rose-300"> · в ефірі</span> : null}
                            </span>
                            <Button
                                small
                                tone="primary"
                                onClick={() =>
                                    void call('POST', `/costream/invite/${f.id}`).then(() => setFriends((list) => list?.filter((x) => x.id !== f.id) ?? null))
                                }
                            >
                                Покликати
                            </Button>
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}

type Invite = { id: number; title: string; host: User; status: 'invited' | 'live' };

/** Студія: запрошення друзів у спільний ефір — прийняти й транслювати полотно студії в їхній ефір. */
export function CostreamInvites({ onJoin }: { onJoin: (id: number) => void }): React.JSX.Element | null {
    const [invites, setInvites] = useState<Invite[]>([]);
    useEffect(() => {
        let stop = false;
        const tick = async (): Promise<void> => {
            const r = await api<{ invites: Invite[] }>('GET', '/api/v1/site/livecast/costream/invites').catch(() => null);
            if (r && !stop) setInvites(r.invites);
        };
        void tick();
        const t = window.setInterval(tick, 15_000);
        return () => {
            stop = true;
            window.clearInterval(t);
        };
    }, []);
    if (invites.length === 0) return null;
    return (
        <div className="space-y-1 rounded-lg bg-neon-violet/10 p-2 ring-1 ring-neon-violet/30">
            {invites.map((i) => (
                <div key={i.id} className="flex items-center gap-2 text-xs">
                    <Avatar user={i.host} size={20} />
                    <span className="min-w-0 flex-1 truncate">
                        <b>{i.host.name}</b> кличе у спільний ефір
                    </span>
                    <button type="button" onClick={() => onJoin(i.id)} className="rounded-md bg-neon-cyan/20 px-2 py-0.5 font-semibold ring-1 ring-neon-cyan/40 hover:bg-neon-cyan/30">
                        Приєднатися зі Студії
                    </button>
                    <button
                        type="button"
                        aria-label="Відхилити"
                        onClick={() => void api('DELETE', `/api/v1/site/livecast/${i.id}/costream`).then(() => setInvites((l) => l.filter((x) => x.id !== i.id)), () => undefined)}
                        className="text-white/50 hover:text-white"
                    >
                        <X size={13} />
                    </button>
                </div>
            ))}
        </div>
    );
}
