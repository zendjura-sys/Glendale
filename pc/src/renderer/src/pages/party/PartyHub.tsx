import { Copy, Dumbbell, IdCard, Map, Megaphone, Minus, Plus, Repeat, Share2, Ticket, Trophy, Users, Zap } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Field, Input, Loading, PageHeader, Select, useAction, useSite, useToast } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, useLive, type User } from '@/lib/api';
import { useNav } from '@/lib/nav';

type Game = { slug: string; name: string; cover: string | null };
type PlayNow = { searching: boolean; game: Game | null; size: number | null; waiting: number; party: { id: number; href: string; title: string } | null; sizes: number[] };
type Training = { id: number; title: string; game: string | null; day_label: string; time: string; streak: number; today: boolean; checked: boolean; members: (User & { came: boolean })[] };
type Challenge = { id: number; title: string; source: string; closed: boolean; table: (User & { score: number; me: boolean })[] };
type FriendsPlaying = { game: Game & { id: number }; now: number; friends: (User & { now: boolean })[] };
type Account = { platform: string; name: string; value: string };
type Platform = { key: string; name: string; hint: string };
type Hub = {
    features: string[];
    play_now: PlayNow | null;
    games: Game[];
    trainings: Training[] | null;
    challenges: Challenge[] | null;
    friends_playing: FriendsPlaying[] | null;
    nearby: { mine: { city: string; server: string | null } | null; people: (User & { city: string; server: string | null })[] } | null;
    boards: { id: number; title: string; map_label: string }[] | null;
    accounts: Account[] | null;
    platforms: Platform[];
    reputation: { label: string } | null;
};

export type PartyExtrasData = {
    inside: boolean;
    invite_card: { image: string; text: string } | null;
    pass: boolean;
    pass_url: string | null;
    board: { id: number | null } | null;
    repeat: { on: boolean; possible: boolean } | null;
    summary: { post_id: number | null; can_post: boolean; consent: boolean; is_host: boolean } | null;
    review: { tags: { key: string; label: string }[]; mates: (User & { given: string[] })[] } | null;
};

const SITE = 'https://gamecon.online';

/** «Хочу грати зараз»: черга на 3 хвилини, сервер сам збирає паті. */
function PlayNowCard({ initial, games }: { initial: PlayNow; games: Game[] }) {
    const [state, setState] = useState<PlayNow>(initial);
    const live = useLive<PlayNow>(state.searching ? '/api/v1/site/party/play-now' : null, 4000);
    const [game, setGame] = useState(games[0]?.slug ?? '');
    const [size, setSize] = useState(2);
    const [busy, setBusy] = useState(false);
    const toast = useToast();
    const nav = useNav();
    const s = state.searching && live.data ? live.data : state;
    const send = async (method: string, body?: unknown) => {
        setBusy(true);
        try {
            setState(await api<PlayNow>(method, '/api/v1/site/party/play-now', body));
        } catch (e) {
            toast((e as Error).message, 'error');
        }
        setBusy(false);
    };
    return (
        <Card
            title={
                <span className="flex items-center gap-2">
                    <Zap size={15} /> Хочу грати зараз
                </span>
            }
        >
            {s.party ? (
                <div className="flex items-center gap-3">
                    <p className="flex-1 text-sm">Паті зібрано: {s.party.title}</p>
                    <Button tone="primary" onClick={() => nav.go(s.party!.href)}>
                        <Users size={14} /> До паті
                    </Button>
                </div>
            ) : s.searching ? (
                <div className="flex items-center gap-3">
                    <p className="flex-1 text-sm">
                        Шукаємо: {s.game?.name}. У черзі: {s.waiting}
                    </p>
                    <Button disabled={busy} onClick={() => void send('DELETE')}>
                        Скасувати
                    </Button>
                </div>
            ) : (
                <div className="flex flex-wrap items-end gap-2">
                    <Field label="Гра">
                        <Select value={game} onChange={(e) => setGame(e.target.value)}>
                            {games.map((g) => (
                                <option key={g.slug} value={g.slug}>
                                    {g.name}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Скільки ще гравців">
                        <Select value={size} onChange={(e) => setSize(Number(e.target.value))}>
                            {s.sizes.map((n) => (
                                <option key={n} value={n}>
                                    +{n}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Button tone="primary" disabled={busy || !game} onClick={() => void send('POST', { game, size })}>
                        <Zap size={14} /> Шукати
                    </Button>
                </div>
            )}
        </Card>
    );
}

export function PartyHub() {
    const page = useSite<Hub>('/party/hub');
    const { run, busy } = useAction();
    const nav = useNav();
    const [platform, setPlatform] = useState('discord');
    const [value, setValue] = useState('');
    const [city, setCity] = useState('');
    if (!page.data) return <Loading id="party.PartyHub" like="headerPanels" error={page.error} />;
    const h = page.data;
    const on = (k: string) => h.features.includes(k);
    return (
        <div className="flex h-full flex-col">
            <PageHeader title="Грати з друзями" subtitle={h.reputation ? `Репутація тімейта: ${h.reputation.label}` : 'Зібрати паті за хвилину'} />
            <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-y-auto p-5 max-[1100px]:grid-cols-1">
                {on('play_now') && h.play_now && <PlayNowCard initial={h.play_now} games={h.games} />}
                {on('friends_playing') && (h.friends_playing ?? []).length > 0 && (
                    <Card title="Друзі грають">
                        {h.friends_playing!.map((row) => (
                            <div key={row.game.id} className="flex items-center gap-3 py-1.5">
                                <div className="flex-1">
                                    <p className="text-sm font-semibold">{row.game.name}</p>
                                    <div className="mt-1 flex gap-1">
                                        {row.friends.map((f) => (
                                            <Avatar key={f.id} user={f} size={22} />
                                        ))}
                                    </div>
                                </div>
                                <Button disabled={busy} onClick={() => void api<{ href: string }>('POST', `/api/v1/site/party/friends-playing/${row.game.slug}`).then((r) => nav.go(r.href))}>
                                    <Megaphone size={14} /> Покликати
                                </Button>
                            </div>
                        ))}
                    </Card>
                )}
                {on('party_trainings') && (
                    <Card title="Тренування">
                        {(h.trainings ?? []).length === 0 && <p className="text-sm text-white/50">Щотижневе тренування з друзями: серія росте, коли приходять усі.</p>}
                        {(h.trainings ?? []).map((t) => (
                            <div key={t.id} className="flex items-center gap-3 py-1.5">
                                <Dumbbell size={16} />
                                <div className="flex-1">
                                    <p className="text-sm font-semibold">{t.title}</p>
                                    <p className="text-xs text-white/50">
                                        {t.day_label} · {t.time} · 🔥 {t.streak}
                                    </p>
                                </div>
                                {t.today && !t.checked && (
                                    <Button tone="primary" disabled={busy} onClick={() => void run('POST', `/party/trainings/${t.id}/checkin`, undefined, 'Відмітили.', page.reload)}>
                                        Я прийшов
                                    </Button>
                                )}
                            </div>
                        ))}
                    </Card>
                )}
                {on('friend_challenges') && (
                    <Card title="Виклики друзям">
                        {(h.challenges ?? []).length === 0 && <p className="text-sm text-white/50">Змагайтеся з друзями: хто більше виграє за тиждень.</p>}
                        {(h.challenges ?? []).map((c) => (
                            <div key={c.id} className="py-1.5">
                                <p className="flex items-center gap-2 text-sm font-semibold">
                                    <Trophy size={14} /> {c.title}
                                </p>
                                {c.table.map((r) => (
                                    <div key={r.id} className="flex items-center gap-2 py-0.5 text-sm">
                                        <span className="flex-1">{r.name}</span>
                                        <b>{r.score}</b>
                                        {r.me && !c.closed && c.source === 'manual' && (
                                            <>
                                                <Button disabled={busy} onClick={() => void run('POST', `/party/challenges/${c.id}/score`, { delta: -1 }, 'Готово.', page.reload)}>
                                                    <Minus size={12} />
                                                </Button>
                                                <Button disabled={busy} onClick={() => void run('POST', `/party/challenges/${c.id}/score`, { delta: 1 }, 'Готово.', page.reload)}>
                                                    <Plus size={12} />
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </Card>
                )}
                {on('tactic_board') && (
                    <Card title="Дошки тактик">
                        {(h.boards ?? []).length === 0 && <p className="text-sm text-white/50">Малюйте розкидки й заходи на карті разом із паті.</p>}
                        {(h.boards ?? []).map((b) => (
                            <button key={b.id} type="button" className="flex w-full items-center gap-2 py-1.5 text-left text-sm hover:text-white" onClick={() => window.open(`${SITE}/party/boards/${b.id}`)}>
                                <Map size={14} /> {b.title} <span className="text-white/40">{b.map_label}</span>
                            </button>
                        ))}
                    </Card>
                )}
                {on('players_nearby') && (
                    <Card title="Гравці поруч">
                        {h.nearby?.mine ? (
                            <>
                                {h.nearby.people.length === 0 && <p className="text-sm text-white/50">Поки нікого з {h.nearby.mine.city}.</p>}
                                {h.nearby.people.map((p) => (
                                    <button key={p.id} type="button" className="flex w-full items-center gap-2 py-1 text-left text-sm" onClick={() => nav.go(`/u/${p.username}`)}>
                                        <Avatar user={p} size={24} /> {p.name} <span className="text-white/40">{[p.city, p.server].filter(Boolean).join(' · ')}</span>
                                    </button>
                                ))}
                                <Button onClick={() => void run('DELETE', '/party/nearby', undefined, 'Вимкнено.', page.reload)}>Вимкнути</Button>
                            </>
                        ) : (
                            <div className="flex items-end gap-2">
                                <Field label="Ваше місто" hint="Показуємо лише місто й сервер — ніякої точної локації.">
                                    <Input value={city} onChange={(e) => setCity(e.target.value)} />
                                </Field>
                                <Button tone="primary" disabled={busy || !city.trim()} onClick={() => void run('PUT', '/party/nearby', { city: city.trim(), meetups: false }, 'Увімкнено.', page.reload)}>
                                    Увімкнути
                                </Button>
                            </div>
                        )}
                    </Card>
                )}
                {on('game_accounts') && (
                    <Card title="Мої ігрові ID">
                        {(h.accounts ?? []).map((a) => (
                            <div key={a.platform} className="flex items-center gap-2 py-1 text-sm">
                                <IdCard size={14} />
                                <span className="flex-1">
                                    {a.value} <span className="text-white/40">{a.name}</span>
                                </span>
                                <Button onClick={() => void run('DELETE', `/settings/game-accounts/${a.platform}`, undefined, 'Видалено.', page.reload)}>Видалити</Button>
                            </div>
                        ))}
                        <div className="mt-2 flex items-end gap-2">
                            <Field label="Платформа">
                                <Select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                                    {h.platforms.map((p) => (
                                        <option key={p.key} value={p.key}>
                                            {p.name}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                            <Field label="ID">
                                <Input value={value} placeholder={h.platforms.find((p) => p.key === platform)?.hint} onChange={(e) => setValue(e.target.value)} />
                            </Field>
                            <Button tone="primary" disabled={busy || !value.trim()} onClick={() => void run('PUT', '/settings/game-accounts', { platform, value: value.trim() }, 'Збережено.', () => (setValue(''), page.reload()))}>
                                Додати
                            </Button>
                        </div>
                    </Card>
                )}
            </div>
        </div>
    );
}

/** Додатки на сторінці паті: картка-запрошення, паті-пас, дошка, повтор, відгуки, підсумок. */
export function PartyExtrasCard({ id }: { id: number }) {
    const page = useSite<PartyExtrasData>(`/party/${id}/extras`);
    const { run, busy } = useAction();
    const toast = useToast();
    const nav = useNav();
    const x = page.data;
    if (!x) return null;
    const copy = async (text: string) => {
        await navigator.clipboard.writeText(text);
        toast('Скопійовано.');
    };
    return (
        <Card title="Покликати й зіграти">
            {x.invite_card && <img src={x.invite_card.image} alt={x.invite_card.text} className="mb-2 w-full rounded-xl" />}
            <div className="flex flex-wrap gap-2">
                {x.invite_card && (
                    <Button onClick={() => void copy(`${x.invite_card!.text}\n${x.pass_url ?? `${SITE}/party/${id}`}`)}>
                        <Share2 size={14} /> Текст запрошення
                    </Button>
                )}
                {x.pass && (
                    <Button disabled={busy} onClick={() => void api<{ url: string }>('POST', `/api/v1/site/party/${id}/pass`).then((r) => copy(r.url))}>
                        <Ticket size={14} /> Паті-пас
                    </Button>
                )}
                {x.board && (
                    <Button
                        onClick={() =>
                            void (x.board!.id ? Promise.resolve({ id: x.board!.id }) : api<{ id: number }>('POST', '/api/v1/site/party/boards', { map: 'blank', party: id })).then((b) => window.open(`${SITE}/party/boards/${b.id}`))
                        }
                    >
                        <Map size={14} /> Дошка тактик
                    </Button>
                )}
                {x.repeat?.possible && (
                    <Button tone={x.repeat.on ? 'primary' : undefined} onClick={() => void run('PUT', `/party/${id}/repeat`, { on: !x.repeat!.on }, x.repeat!.on ? 'Повтор вимкнено.' : 'Паті повторюватиметься щотижня.', page.reload)}>
                        <Repeat size={14} /> Щотижня
                    </Button>
                )}
                {x.summary?.can_post && (
                    <Button tone="primary" disabled={busy} onClick={() => void api<{ href: string }>('POST', `/api/v1/site/party/${id}/summary`, {}).then((r) => nav.go(r.href))}>
                        Підсумок у стрічку
                    </Button>
                )}
                {x.summary && !x.summary.is_host && !x.summary.post_id && (
                    <Button onClick={() => void run('PUT', `/party/${id}/summary-consent`, { ok: !x.summary!.consent }, 'Збережено.', page.reload)}>
                        <Copy size={14} /> {x.summary.consent ? 'Не згадувати мене' : 'Згадати мене в підсумку'}
                    </Button>
                )}
            </div>
            {x.review && x.review.mates.length > 0 && (
                <div className="mt-3 space-y-1.5">
                    <p className="text-xs text-white/50">Як зіграли разом?</p>
                    {x.review.mates.map((m) => (
                        <div key={m.id} className="flex flex-wrap items-center gap-1.5 text-sm">
                            <span className="flex-1">{m.name}</span>
                            {x.review!.tags.map((t) => (
                                <Button key={t.key} tone={m.given.includes(t.key) ? 'primary' : undefined} onClick={() => void run('POST', `/party/${id}/review/${m.id}`, { tags: [t.key] }, 'Дякуємо за відгук.', page.reload)}>
                                    {t.label}
                                </Button>
                            ))}
                        </div>
                    ))}
                </div>
            )}
        </Card>
    );
}
