import { CalendarClock, Check, Swords, Users, Zap } from 'lucide-react';
import { useState } from 'react';
import { Button, Select, useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, useLive, type User } from '@/lib/api';
import { useNav } from '@/lib/nav';

type Game = { slug: string; name: string };
type PlayNow = { searching: boolean; game: Game | null; waiting: number; party: { id: number; href: string; title: string } | null; sizes: number[] };
type Friend = User & { playing?: { label?: string } | null };
export type PartyStartState = {
    games: Game[];
    friends: Friend[];
    play_now: PlayNow | null;
    mine: { id: number; title: string; count: number; slots: number; mine: boolean }[];
};

/** «Зібрати паті»: гра, друзі в мережі й одна кнопка — покликати їх або знайти гравців. */
export function PartyStart({ start, onLater }: { start: PartyStartState; onLater: () => void }) {
    const [state, setState] = useState(start.play_now);
    const live = useLive<PlayNow>(state?.searching ? '/api/v1/site/party/play-now' : null, 4000);
    const [game, setGame] = useState(start.games[0]?.slug ?? '');
    const [size, setSize] = useState(2);
    const [picked, setPicked] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    const toast = useToast();
    const nav = useNav();
    const s = state?.searching && live.data ? live.data : state;
    const run = async (work: () => Promise<void>): Promise<void> => {
        setBusy(true);
        try {
            await work();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setBusy(false);
    };
    const go = (): Promise<void> =>
        run(async () => {
            if (picked.length === 0) {
                setState(await api<PlayNow>('POST', '/api/v1/site/party/play-now', { game, size }));
                return;
            }
            const r = await api<{ href: string; invited: number }>('POST', '/api/v1/site/party/start', { game: game || null, friends: picked });
            toast(r.invited > 0 ? `Запрошення надіслано: ${r.invited}` : 'Цих друзів ви вже кликали.');
            nav.go(r.href);
        });
    const stop = (): Promise<void> => run(async () => setState(await api<PlayNow>('DELETE', '/api/v1/site/party/play-now')));
    const row = 'flex items-center gap-3 rounded-xl bg-white/[0.05] px-3 py-2';
    return (
        <section className="mb-5 rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/[0.07]">
            <h2 className="text-base font-semibold">З ким граємо?</h2>
            <p className="mt-0.5 text-sm text-white/65">Оберіть гру й друзів. Без друзів — знайдемо гравців за хвилину.</p>
            <div className="mt-3 space-y-2">
                {s?.party && (
                    <div className={row}>
                        <p className="min-w-0 flex-1 truncate text-sm font-semibold">Паті зібрана! {s.party.title}</p>
                        <Button small disabled={busy} onClick={() => void stop()}>
                            Шукати ще
                        </Button>
                        <Button small tone="primary" onClick={() => nav.go(s.party!.href)}>
                            <Users size={14} /> До паті
                        </Button>
                    </div>
                )}
                {start.mine
                    .filter((p) => p.id !== s?.party?.id)
                    .map((p) => (
                        <div key={p.id} className={row}>
                            <p className="min-w-0 flex-1 truncate text-sm">
                                <span className="font-semibold">{p.title}</span>{' '}
                                <span className="text-white/65">
                                    · {p.mine ? 'ваше паті' : 'ви в цьому паті'} · {p.count}/{p.slots}
                                </span>
                            </p>
                            <Button small onClick={() => nav.go(`/party/${p.id}`)}>
                                Відкрити
                            </Button>
                        </div>
                    ))}
            </div>
            <p className="mt-4 mb-2 text-sm font-semibold">Друзі в мережі</p>
            {start.friends.length === 0 && <p className="text-sm text-white/65">Зараз нікого немає. Знайдемо інших гравців.</p>}
            <div className="flex flex-wrap gap-2">
                {start.friends.map((f) => {
                    const on = picked.includes(f.id);
                    return (
                        <button
                            key={f.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setPicked(on ? picked.filter((id) => id !== f.id) : [...picked, f.id].slice(0, 19))}
                            className={`flex h-12 items-center gap-2 rounded-xl px-2.5 text-left ring-1 ${on ? 'bg-gc-accent/15 ring-gc-accent/50' : 'bg-white/[0.04] ring-white/10 hover:bg-white/[0.08]'}`}
                        >
                            <Avatar user={f} size={30} dot="online" />
                            <span className="min-w-0">
                                <span className="block truncate text-sm">{f.name}</span>
                                {f.playing?.label && <span className="block truncate text-[11px] text-emerald-300">{f.playing.label}</span>}
                            </span>
                            {on && <Check size={15} className="text-gc-accent" />}
                        </button>
                    );
                })}
            </div>
            {s?.searching ? (
                <div className={`mt-4 ${row}`} role="status">
                    <p className="flex-1 text-sm">
                        Шукаємо: {s.game?.name}. У черзі: {s.waiting}
                    </p>
                    <Button small disabled={busy} onClick={() => void stop()}>
                        Скасувати
                    </Button>
                </div>
            ) : (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Select value={game} onChange={(e) => setGame(e.target.value)} aria-label="Гра" className="!w-56">
                        {start.games.map((g) => (
                            <option key={g.slug} value={g.slug}>
                                {g.name}
                            </option>
                        ))}
                    </Select>
                    {picked.length === 0 && s && (
                        <Select value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Скільки людей шукати" className="!w-24">
                            {s.sizes.map((n) => (
                                <option key={n} value={n}>
                                    +{n}
                                </option>
                            ))}
                        </Select>
                    )}
                    {(picked.length > 0 || s) && (
                        <Button tone="primary" disabled={busy || (picked.length === 0 && !game)} onClick={() => void go()}>
                            {picked.length > 0 ? <Swords size={15} /> : <Zap size={15} />}
                            {picked.length > 0 ? `Покликати: ${picked.length}` : 'Знайти гравців зараз'}
                        </Button>
                    )}
                    <Button onClick={onLater}>
                        <CalendarClock size={15} /> Оголошення з часом і ролями
                    </Button>
                </div>
            )}
        </section>
    );
}
