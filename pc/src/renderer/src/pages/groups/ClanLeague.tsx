import { Check, Flag, Link2, Medal, Swords, Trophy, Users, X } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Field, Input, Loading, Masonry, Modal, Select, StatTile, useAction, useSite, when } from '@/components/kit';
import { useNav } from '@/lib/nav';

/** Ліга кланів у ПК-програмі: ті самі маршрути мосту, що й сайт і застосунок (`/clans/league`, `/clans/{slug}/league/...`). */

type LeagueClan = { id: number; slug: string; name: string; display_name: string; tag: string | null };
type Season = { id: number; title: string; status: 'open' | 'finished'; is_live: boolean; starts_at: string; ends_at: string };
export type LeagueMatch = {
    id: number;
    status: 'challenged' | 'accepted' | 'declined' | 'reported' | 'confirmed' | 'disputed' | 'resolved' | 'cancelled';
    home: LeagueClan;
    away: LeagueClan;
    scheduled_at: string | null;
    home_score: number | null;
    away_score: number | null;
    home_delta: number | null;
    away_delta: number | null;
    reported_by_clan_id: number | null;
    note: string | null;
    faceit?: boolean;
    lineup?: Lineup;
};
type Lineup = {
    players: { user: { id: number; name: string }; role: 'main' | 'sub'; status: 'invited' | 'confirmed' | 'declined'; note: string | null }[];
    mine: { role: 'main' | 'sub'; status: string } | null;
    confirmed: number;
    main: number;
};
type Member = { id: number; name: string };
type Row = { place: number; clan: LeagueClan; rating: number; played: number; wins: number; draws: number; losses: number };
export type ClanLeagueState = {
    season: Season;
    entry: { rating: number; played: number; wins: number; draws: number; losses: number; place: number | null } | null;
    can_manage: boolean;
    faceit?: boolean;
    can_join: boolean;
    matches: LeagueMatch[];
    members?: Member[];
    opponents: { id: number; name: string; tag: string; rating: number }[];
};
type Prediction = { home: number; away: number; mine: number | null };
type Predictor = { user: { id: number; name: string }; points: number; hits: number; made: number };
type LeaguePage = {
    season: Season | null;
    table: Row[];
    matches: LeagueMatch[];
    predictions: { matches: Record<string, Prediction>; leaders: Predictor[]; points: number } | null;
};

const STATUS: Record<LeagueMatch['status'], [string, string]> = {
    challenged: ['Виклик', 'bg-amber-400/15 text-amber-200'],
    accepted: ['Прийнято', 'bg-sky-400/15 text-sky-200'],
    reported: ['Чекає підтвердження', 'bg-violet-400/15 text-violet-200'],
    disputed: ['Спір', 'bg-rose-500/15 text-rose-200'],
    confirmed: ['Зіграно', 'bg-emerald-400/15 text-emerald-200'],
    resolved: ['Вирішено модератором', 'bg-emerald-400/15 text-emerald-200'],
    declined: ['Відхилено', 'bg-white/5 text-white/65'],
    cancelled: ['Скасовано', 'bg-white/5 text-white/65'],
};

const dates = (s: Season) => `${new Date(s.starts_at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })} — ${new Date(s.ends_at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })}`;
const phase = (s: Season) => (s.status === 'finished' ? 'Завершено' : s.is_live ? 'Триває' : 'Прийом заявок');

function Delta({ v }: { v: number | null }) {
    if (v === null) return null;
    return <span className={`text-[11px] font-semibold ${v > 0 ? 'text-emerald-300' : v < 0 ? 'text-rose-300' : 'text-white/65'}`}>{v > 0 ? `+${v}` : v}</span>;
}

/** Таблиця сезону (ELO). */
export function LeagueTable({ rows, highlight }: { rows: Row[]; highlight?: number }) {
    const nav = useNav();
    if (rows.length === 0) return <p className="text-sm text-white/65">У сезоні ще немає кланів — подайте заявку першими.</p>;
    return (
        <div>
            <div className="flex gap-3 border-b border-white/5 pb-1.5 text-[11px] text-white/65">
                <span className="w-7 text-center">#</span>
                <span className="flex-1">Клан</span>
                <span className="w-10 text-center">І</span>
                <span className="w-16 text-center">В-Н-П</span>
                <span className="w-14 text-right">Рейтинг</span>
            </div>
            {rows.map((r) => (
                <button key={r.clan.id} type="button" onClick={() => nav.go(`/clans/${r.clan.slug}`)} className={`flex w-full items-center gap-3 border-b border-white/5 py-2 text-left text-sm last:border-0 hover:bg-white/[0.03] ${highlight === r.clan.id ? 'bg-gc-accent/[0.07]' : ''}`}>
                    <span className="grid w-7 place-items-center">{r.place <= 3 ? <Medal size={15} className={['text-amber-300', 'text-slate-300', 'text-orange-400'][r.place - 1]} /> : <span className="text-white/65">{r.place}</span>}</span>
                    <span className="min-w-0 flex-1 truncate">
                        {r.clan.tag && <span className="text-gc-accent">[{r.clan.tag}] </span>}
                        {r.clan.name}
                    </span>
                    <span className="w-10 text-center text-white/70">{r.played}</span>
                    <span className="w-16 text-center text-white/70">
                        {r.wins}-{r.draws}-{r.losses}
                    </span>
                    <span className="w-14 text-right font-semibold">{r.rating}</span>
                </button>
            ))}
        </div>
    );
}

/** Рядок матчу; для лідера/офіцера сторони — дії (прийняти, рахунок, підтвердити, оскаржити). */
const LINEUP: Record<Lineup['players'][number]['status'], [string, string]> = {
    invited: ['чекаємо', 'text-amber-200'],
    confirmed: ['буде', 'text-emerald-300'],
    declined: ['не зможе', 'text-rose-300'],
};

/** Склад на матч: лідер обирає основу й заміни, гравці відповідають «Буду» / «Не зможу» з приміткою. */
function LineupBlock({ base, lineup, members, manage, reload }: { base: string; lineup: Lineup; members: Member[]; manage: boolean; reload: () => Promise<void> }) {
    const { run, busy } = useAction();
    const [roles, setRoles] = useState<Record<number, 'main' | 'sub'> | null>(null);
    const [note, setNote] = useState('');
    if (!manage && lineup.players.length === 0) return null;
    const cycle = (id: number) =>
        setRoles((r) => {
            const next = { ...r };
            if (next[id] === undefined) next[id] = 'main';
            else if (next[id] === 'main') next[id] = 'sub';
            else delete next[id];
            return next;
        });
    const ids = (role: 'main' | 'sub') => Object.entries(roles ?? {}).filter(([, v]) => v === role).map(([k]) => Number(k));
    const answer = (going: boolean) => void run('POST', `${base}/lineup/respond`, { going, note: note.trim() || null }, going ? 'Участь підтверджено.' : 'Відмову передано лідерам.', async () => (setNote(''), await reload()));
    return (
        <div className="mt-2.5 border-t border-white/5 pt-2.5">
            <div className="mb-1.5 flex items-center gap-2 text-[11px] text-white/65">
                <Users size={13} />
                <span className="flex-1">{lineup.main > 0 ? `Склад: підтвердили ${lineup.confirmed} з ${lineup.main} основних` : 'Склад на матч ще не обрано'}</span>
                {manage && !roles && (
                    <button type="button" className="font-semibold text-sky-300 hover:underline" onClick={() => setRoles(Object.fromEntries(lineup.players.map((p) => [p.user.id, p.role])))}>
                        {lineup.players.length ? 'Змінити склад' : 'Обрати склад'}
                    </button>
                )}
            </div>
            {roles ? (
                <div className="space-y-2">
                    <p className="text-[11px] text-white/65">Натискайте на гравця: основа → заміна → прибрати.</p>
                    <div className="flex flex-wrap gap-1.5">
                        {members.map((mb) => (
                            <button
                                key={mb.id}
                                type="button"
                                onClick={() => cycle(mb.id)}
                                className={`h-8 rounded-lg px-2.5 text-xs font-semibold ${roles[mb.id] === 'main' ? 'bg-sky-500 text-white' : roles[mb.id] === 'sub' ? 'bg-violet-500/70 text-white' : 'bg-white/5 text-white/65 hover:bg-white/10'}`}
                            >
                                {mb.name}
                                {roles[mb.id] && <span className="ml-1 text-[11px] opacity-80">{roles[mb.id] === 'main' ? 'основа' : 'заміна'}</span>}
                            </button>
                        ))}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                        <span className="mr-auto text-[11px] text-white/65">Основа: {ids('main').length}</span>
                        <Button small onClick={() => setRoles(null)}>
                            Скасувати
                        </Button>
                        <Button small tone="primary" disabled={busy} onClick={() => void run('POST', `${base}/lineup`, { main: ids('main'), subs: ids('sub') }, 'Склад збережено — новим гравцям надіслано запрошення.', async () => (setRoles(null), await reload()))}>
                            <Check size={14} /> Зберегти склад
                        </Button>
                    </div>
                </div>
            ) : (
                <ul className="flex flex-wrap gap-x-3 gap-y-1">
                    {lineup.players.map((p) => (
                        <li key={p.user.id} className="text-xs text-white/75">
                            {p.user.name}
                            {p.role === 'sub' && <span className="text-white/65"> · заміна</span>} <span className={LINEUP[p.status][1]}>{LINEUP[p.status][0]}</span>
                            {p.note && <span className="text-white/65"> — {p.note}</span>}
                        </li>
                    ))}
                </ul>
            )}
            {lineup.mine && !roles && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Коли вільні? Напр. «після 20:00»" className="min-w-40 flex-1" />
                    <Button small tone="ok" disabled={busy} onClick={() => answer(true)}>
                        <Check size={14} /> {lineup.mine.status === 'confirmed' ? '✓ Буду' : 'Буду'}
                    </Button>
                    <Button small disabled={busy} onClick={() => answer(false)}>
                        <X size={14} /> Не зможу
                    </Button>
                </div>
            )}
        </div>
    );
}

function MatchRow({ m, clanId, slug, manage, members = [], faceit = false, reload }: { m: LeagueMatch; clanId?: number; slug?: string; manage?: boolean; members?: Member[]; faceit?: boolean; reload: () => Promise<void> }) {
    const { run, busy } = useAction();
    const [score, setScore] = useState<{ h: string; a: string } | null>(null);
    const [room, setRoom] = useState<string | null>(null);
    const mine = !!manage && clanId !== undefined && !!slug;
    const isHome = clanId === m.home.id;
    const base = `/clans/${slug}/league/matches/${m.id}`;
    const act = (path: string, ok: string, body: Record<string, unknown> = {}) => void run('POST', `${base}${path}`, body, ok, async () => (setScore(null), setRoom(null), await reload()));
    const [label, tone] = STATUS[m.status];
    return (
        <div className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.06]">
            <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{m.home.display_name}</span>
                    <Delta v={m.home_delta} />
                </span>
                <span className="text-center">
                    <span className="block text-lg font-bold tabular-nums">{m.home_score !== null && m.away_score !== null ? `${m.home_score} : ${m.away_score}` : 'vs'}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>{label}</span>
                </span>
                <span className="min-w-0 flex-1 text-right">
                    <span className="block truncate text-sm font-semibold">{m.away.display_name}</span>
                    <Delta v={m.away_delta} />
                </span>
            </div>
            {(m.scheduled_at || m.note) && <p className="mt-1.5 text-center text-xs text-white/65">{[m.scheduled_at ? when(m.scheduled_at) : null, m.note].filter(Boolean).join(' · ')}</p>}
            {mine && (
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                    {!isHome && m.status === 'challenged' && (
                        <>
                            <Button small tone="ok" disabled={busy} onClick={() => act('/accept', 'Виклик прийнято.')}>
                                <Check size={14} /> Прийняти
                            </Button>
                            <Button small disabled={busy} onClick={() => act('/decline', 'Виклик відхилено.')}>
                                <X size={14} /> Відхилити
                            </Button>
                        </>
                    )}
                    {isHome && ['challenged', 'accepted'].includes(m.status) && (
                        <Button small disabled={busy} onClick={() => window.confirm('Скасувати матч?') && act('/cancel', 'Матч скасовано.')}>
                            Скасувати
                        </Button>
                    )}
                    {m.status === 'accepted' && !score && (
                        <Button small tone="primary" onClick={() => setScore({ h: '', a: '' })}>
                            <Flag size={14} /> Внести рахунок
                        </Button>
                    )}
                    {faceit && ['accepted', 'reported'].includes(m.status) && room === null && (
                        <Button small onClick={() => setRoom('')}>
                            <Link2 size={14} /> {m.faceit ? 'Faceit: чекаємо результат' : 'Результат з Faceit'}
                        </Button>
                    )}
                    {m.status === 'reported' && m.reported_by_clan_id !== clanId && (
                        <>
                            <Button small tone="ok" disabled={busy} onClick={() => act('/confirm', 'Результат зараховано, рейтинг оновлено.')}>
                                <Check size={14} /> Підтвердити
                            </Button>
                            <Button small tone="danger" disabled={busy} onClick={() => act('/dispute', 'Результат оскаржено — рішення ухвалить модератор.')}>
                                Оскаржити
                            </Button>
                        </>
                    )}
                    {m.status === 'reported' && m.reported_by_clan_id === clanId && <span className="text-xs text-white/65">Чекаємо підтвердження суперника</span>}
                    {m.status === 'disputed' && <span className="text-xs text-white/65">Результат оскаржено — вирішить модератор</span>}
                </div>
            )}
            {m.lineup && slug && <LineupBlock base={base} lineup={m.lineup} members={members} manage={!!manage} reload={reload} />}
            {room !== null && (
                <div className="mt-2 flex items-center justify-center gap-2">
                    <Input value={room} maxLength={300} placeholder="faceit.com/…/room/1-…" onChange={(e) => setRoom(e.target.value)} className="!w-72" />
                    <Button small tone="primary" disabled={busy || room.trim() === ''} onClick={() => act('/faceit', 'Матч Faceit додано — результат зарахується сам.', { url: room.trim() })}>
                        Прив’язати
                    </Button>
                    <Button small onClick={() => setRoom(null)}>
                        Скасувати
                    </Button>
                </div>
            )}
            {score && (
                <div className="mt-2 flex items-center justify-center gap-2">
                    <Input type="number" min={0} max={999} value={score.h} onChange={(e) => setScore({ ...score, h: e.target.value })} className="!w-20 text-center" />
                    <span className="text-white/65">:</span>
                    <Input type="number" min={0} max={999} value={score.a} onChange={(e) => setScore({ ...score, a: e.target.value })} className="!w-20 text-center" />
                    <Button small tone="primary" disabled={busy || score.h === '' || score.a === ''} onClick={() => act('/report', 'Результат внесено — його має підтвердити суперник.', { home_score: Number(score.h), away_score: Number(score.a) })}>
                        Зберегти
                    </Button>
                    <Button small onClick={() => setScore(null)}>
                        Скасувати
                    </Button>
                </div>
            )}
        </div>
    );
}

/** Вкладка «Ліга» в клані: стан клану в сезоні, заявка, виклик, матчі клану й загальна таблиця. */
export function ClanLeagueTab({ league, clanId, slug, reload }: { league: ClanLeagueState; clanId: number; slug: string; reload: () => Promise<void> }) {
    const { run, busy } = useAction();
    const table = useSite<LeaguePage>('/clans/league');
    const [challenge, setChallenge] = useState(false);
    const [form, setForm] = useState({ opponent_id: '', scheduled_at: '', note: '' });
    const { season, entry } = league;
    const refresh = async () => {
        await reload();
        await table.reload();
    };
    return (
        <div className="space-y-4">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
                <StatTile label={`${season.title} · ${dates(season)}`} value={phase(season)} accent />
                <StatTile label="Місце" value={entry?.place ?? '—'} />
                <StatTile label="Рейтинг ELO" value={entry?.rating ?? '—'} />
                <StatTile label="В-Н-П" value={entry ? `${entry.wins}-${entry.draws}-${entry.losses}` : '—'} />
            </div>
            <Masonry>
                <Card
                    title="Клан у лізі"
                    actions={
                        entry && league.can_manage && season.is_live ? (
                            <Button small tone="primary" disabled={league.opponents.length === 0} onClick={() => setChallenge(true)}>
                                <Swords size={14} /> Викликати
                            </Button>
                        ) : undefined
                    }
                >
                    {entry ? (
                        <p className="text-sm text-white/70">Рейтинг ELO: старт 1000, K = 32. Результат зараховується, коли його підтвердить суперник.</p>
                    ) : league.can_join ? (
                        <div className="space-y-3">
                            <p className="text-sm text-white/70">Подайте заявку — клан стартує з рейтингом 1000 і зможе викликати суперників.</p>
                            <Button tone="primary" disabled={busy} onClick={() => void run('POST', `/clans/${slug}/league/join`, {}, 'Клан у лізі! Стартовий рейтинг — 1000.', refresh)}>
                                <Trophy size={15} /> Подати заявку в лігу
                            </Button>
                        </div>
                    ) : (
                        <p className="text-sm text-white/70">{season.status === 'finished' ? 'Клан не брав участі в цьому сезоні.' : 'Клан ще не в лізі. Заявку подає лідер або офіцер.'}</p>
                    )}
                </Card>
                <Card title={table.data?.season ? `Таблиця · ${table.data.season.title}` : 'Таблиця'}>{table.data ? <LeagueTable rows={table.data.table} highlight={clanId} /> : <Loading id="groups.LeagueTable" like="rows" error={table.error} />}</Card>
            </Masonry>
            {entry && (
                <Card title="Матчі клану">
                    {league.matches.length === 0 ? (
                        <p className="text-sm text-white/65">Матчів ще не було.</p>
                    ) : (
                        <div className="space-y-2">
                            {league.matches.map((m) => (
                                <MatchRow key={m.id} m={m} clanId={clanId} slug={slug} manage={league.can_manage} members={league.members} faceit={league.faceit === true} reload={refresh} />
                            ))}
                        </div>
                    )}
                </Card>
            )}
            {challenge && (
                <Modal title="Виклик на матч ліги" onClose={() => setChallenge(false)}>
                    <div className="space-y-3">
                        <Field label="Суперник">
                            <Select value={form.opponent_id} onChange={(e) => setForm({ ...form, opponent_id: e.target.value })}>
                                <option value="">Оберіть суперника</option>
                                {league.opponents.map((o) => (
                                    <option key={o.id} value={o.id}>
                                        [{o.tag}] {o.name} · {o.rating}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field label="Коли (необовʼязково)">
                            <Input type="datetime-local" value={form.scheduled_at} onChange={(e) => setForm({ ...form, scheduled_at: e.target.value })} />
                        </Field>
                        <Field label="Примітка">
                            <Input maxLength={200} placeholder="Формат, карта…" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                        </Field>
                        <div className="flex justify-end gap-2">
                            <Button onClick={() => setChallenge(false)}>Скасувати</Button>
                            <Button
                                tone="primary"
                                disabled={busy || !form.opponent_id}
                                onClick={() =>
                                    void run('POST', `/clans/${slug}/league/challenge`, { opponent_id: Number(form.opponent_id), scheduled_at: form.scheduled_at ? new Date(form.scheduled_at).toISOString() : null, note: form.note || null }, 'Виклик надіслано — чекаємо відповіді суперника.', async () => {
                                        setChallenge(false);
                                        setForm({ opponent_id: '', scheduled_at: '', note: '' });
                                        await refresh();
                                    })
                                }
                            >
                                <Swords size={15} /> Викликати
                            </Button>
                        </div>
                    </div>
                </Modal>
            )}
        </div>
    );
}

/** Бокова картка в списку кланів: топ сезону (якщо ліга ввімкнена й сезон є). */
export function LeagueAside() {
    const page = useSite<LeaguePage>('/clans/league');
    if (!page.data?.season) return null;
    return (
        <Card title={`Ліга кланів · ${phase(page.data.season)}`}>
            <p className="mb-2 text-xs text-white/65">
                {page.data.season.title} · {dates(page.data.season)}
            </p>
            <LeagueTable rows={page.data.table.slice(0, 5)} />
            {page.data.predictions && <Predictions page={page.data} reload={page.reload} />}
        </Card>
    );
}

/** Прогнози: «хто переможе» на найближчі матчі й топ прогнозистів сезону. Без грошей — лише XP. */
function Predictions({ page, reload }: { page: LeaguePage; reload: () => Promise<void> }) {
    const { run, busy } = useAction();
    const p = page.predictions!;
    const open = page.matches.filter((m) => ['challenged', 'accepted'].includes(m.status)).slice(0, 3);
    return (
        <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3">
            <p className="text-xs font-semibold text-white/70">Хто переможе? Влучний прогноз — {p.points} XP</p>
            {open.length === 0 && <p className="text-xs text-white/65">Відкритих матчів зараз немає.</p>}
            {open.map((m) => {
                const v = p.matches[m.id] ?? { home: 0, away: 0, mine: null };
                const total = v.home + v.away;
                const share = (n: number) => (total === 0 ? 50 : Math.round((n / total) * 100));
                return (
                    <div key={m.id} className="flex gap-1.5">
                        {[
                            [m.home, v.home],
                            [m.away, v.away],
                        ].map(([clan, votes]) => {
                            const c = clan as LeagueClan;
                            const mine = v.mine === c.id;
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void run('POST', `/clans/league/matches/${m.id}/predict`, { clan_id: c.id }, 'Прогноз прийнято.', reload)}
                                    className={`flex h-8 flex-1 items-center justify-between gap-1 rounded-lg px-2.5 text-xs font-semibold ${mine ? 'bg-[var(--accent)] text-white' : 'bg-white/[0.05] text-white/70 hover:bg-white/10'}`}
                                >
                                    <span className="truncate">
                                        {mine ? '✓ ' : ''}
                                        {c.tag ?? c.display_name}
                                    </span>
                                    <span className="tabular-nums opacity-80">{share(votes as number)}%</span>
                                </button>
                            );
                        })}
                    </div>
                );
            })}
            {p.leaders.length > 0 && (
                <div className="pt-1">
                    <p className="mb-1 text-xs font-semibold text-white/70">Прогнозисти сезону</p>
                    {p.leaders.slice(0, 3).map((r, i) => (
                        <div key={r.user.id} className="flex items-center gap-2 text-xs">
                            <span className="w-4 text-white/65">{i + 1}</span>
                            <span className="flex-1 truncate">{r.user.name}</span>
                            <span className="font-semibold text-[var(--accent)] tabular-nums">{r.points} XP</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

type TeamStats = {
    game: 'cs2' | 'dota';
    roles: Record<string, string>;
    players: { member_id: number; user: { name: string }; role: string | null; role_label: string | null; steam: boolean; nickname: string | null; level: number | null; elo: number | null; rank: string | null; games: number; win_rate: number; kd: number }[];
    maps: { name: string; games: number; win_rate: number; kd: number }[];
    by_role: { role: string; label: string; players: number; games: number; win_rate: number; kd: number }[];
    team: { players: number; linked: number; games: number; win_rate: number; kd: number };
    can_manage: boolean;
    me: number | null;
    report_url: string;
    csv_url: string;
};

const rateTone = (v: number): string => (v >= 50 ? 'text-emerald-300' : 'text-rose-300');

/** Вкладка «Статистика» кіберкоманди: склад із ролями, мапи (герої), ролі; PDF і CSV для тренера — у браузері. */
export function ClanTeamStatsTab({ slug }: { slug: string }) {
    const page = useSite<TeamStats>(`/clans/${slug}/team-stats`);
    const { run } = useAction();
    if (!page.data) return <p className="p-6 text-center text-sm text-white/65">{page.error ?? 'Збираємо матчі складу…'}</p>;
    const d = page.data;
    const cs = d.game === 'cs2';
    const kd = cs ? 'K/D' : 'KDA';
    const rows = (list: { name: string; games: number; win_rate: number; kd: number }[], empty: string) =>
        list.length === 0 ? (
            <p className="text-sm text-white/65">{empty}</p>
        ) : (
            list.map((r) => (
                <div key={r.name} className="flex items-center gap-3 border-t border-white/5 py-1.5 text-sm tabular-nums first:border-0">
                    <span className="flex-1 truncate">{r.name}</span>
                    <span className="w-14 text-right text-white/70">{r.games}</span>
                    <span className={`w-14 text-right font-semibold ${rateTone(r.win_rate)}`}>{r.win_rate}%</span>
                    <span className="w-14 text-right text-white/70">{r.kd.toFixed(2)}</span>
                </div>
            ))
        );
    return (
        <Masonry>
            <Card
                title={cs ? 'Статистика команди · CS2 (Faceit)' : 'Статистика команди · Dota 2'}
                actions={
                    <>
                        <Button small tone="primary" onClick={() => window.open(d.report_url, '_blank')}>
                            PDF для тренера
                        </Button>
                        <Button small onClick={() => window.open(d.csv_url, '_blank')}>
                            CSV
                        </Button>
                    </>
                }
            >
                <div className="grid grid-cols-2 gap-2">
                    <StatTile label="гравців з даними" value={`${d.team.linked}/${d.team.players}`} />
                    <StatTile label="матчів у вибірці" value={d.team.games} />
                    <StatTile label="перемог" value={`${d.team.win_rate}%`} />
                    <StatTile label={kd} value={d.team.kd.toFixed(2)} />
                </div>
            </Card>
            <Card title="Склад">
                {d.players.map((p) => (
                    <div key={p.member_id} className="flex items-center gap-3 border-t border-white/5 py-2 first:border-0">
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{p.user.name}</span>
                            <span className="block truncate text-[11px] text-white/65">
                                {!p.steam ? 'Steam не прив’язано' : p.nickname === null ? 'немає даних' : cs ? `${p.nickname} · рівень ${p.level ?? 0} · ${p.elo ?? 0} ELO` : [p.nickname, p.rank].filter(Boolean).join(' · ')}
                            </span>
                        </span>
                        {d.can_manage || d.me === p.member_id ? (
                            <Select value={p.role ?? ''} onChange={(e) => void run('POST', `/clans/${slug}/team-stats/members/${p.member_id}/role`, { role: e.target.value || null }, 'Роль збережено.', page.reload)} className="!w-32">
                                <option value="">Без ролі</option>
                                {Object.entries(d.roles).map(([key, label]) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </Select>
                        ) : (
                            <span className="text-xs text-white/70">{p.role_label ?? '—'}</span>
                        )}
                        <span className="w-24 text-right text-xs tabular-nums text-white/70">
                            {p.games > 0 ? (
                                <>
                                    <span className={rateTone(p.win_rate)}>{p.win_rate}%</span> · {kd} {p.kd.toFixed(2)}
                                </>
                            ) : (
                                '—'
                            )}
                        </span>
                    </div>
                ))}
            </Card>
            <Card title={cs ? 'Мапи' : 'Герої'}>{rows(d.maps, 'Ще немає матчів зі статистикою.')}</Card>
            <Card title="Ролі">{rows(d.by_role.map((r) => ({ ...r, name: `${r.label} · ${r.players}` })), 'Призначте гравцям ролі — і тут з’явиться порівняння.')}</Card>
        </Masonry>
    );
}

type RaidPerson = { id: number; name: string; avatar_url: string | null };
type GuildRaid = {
    id: number;
    title: string;
    note: string | null;
    starts_at: string;
    status: 'open' | 'done' | 'cancelled';
    dkp: number;
    roles: Record<string, { slots: number; taken: number; bench: number }>;
    mine: { role: string; slot: 'main' | 'bench' } | null;
    signups: { user: RaidPerson; role: string; slot: 'main' | 'bench'; note: string | null; attended: boolean | null }[];
};
type GuildRaidState = {
    roles: Record<string, string>;
    can_manage: boolean;
    my_dkp: number;
    raids: GuildRaid[];
    dkp: { user: RaidPerson; dkp: number; earned: number }[];
    log: { id: number; user: string; amount: number; reason: string }[];
};

/** Рейди гільдії: слоти танк/хіл/ДД, запис і запас, DKP за участь і здобич (той самий міст, що й сайт). */
export function GuildRaidsTab({ slug }: { slug: string }) {
    const base = `/clans/${slug}/raids`;
    const page = useSite<GuildRaidState>(base);
    const { run, busy } = useAction();
    const [create, setCreate] = useState(false);
    const [form, setForm] = useState({ title: '', note: '', starts_at: '', tanks: 2, healers: 4, dps: 14, dkp: 10 });
    const [closing, setClosing] = useState<GuildRaid | null>(null);
    const [attended, setAttended] = useState<number[]>([]);
    const [loot, setLoot] = useState<{ raid: GuildRaid; user_id: number; item: string; cost: number } | null>(null);
    if (!page.data) return <Loading id="groups.ClanLeague" like="overview" error={page.error} />;
    const d = page.data;
    const open = d.raids.filter((r) => r.status === 'open');
    const post = (path: string, body: unknown, ok: string) => run('POST', `${base}${path}`, body, ok, page.reload);
    return (
        <Masonry>
            <Card
                title={`Рейди · мої DKP: ${d.my_dkp}`}
                actions={
                    d.can_manage && (
                        <Button small tone="primary" onClick={() => setCreate(true)}>
                            Призначити рейд
                        </Button>
                    )
                }
            >
                {open.length === 0 && <p className="text-sm text-white/65">{d.can_manage ? 'Рейдів поки немає — призначте перший.' : 'Офіцери ще не призначили рейд.'}</p>}
                {open.map((r) => (
                    <div key={r.id} className="border-t border-white/5 py-3 first:border-0">
                        <p className="font-semibold">{r.title}</p>
                        <p className="text-xs text-white/65">
                            {when(r.starts_at)} · {r.dkp} DKP за участь
                        </p>
                        {r.note && <p className="mt-1 text-sm text-white/65">{r.note}</p>}
                        {Object.entries(d.roles).map(([role, label]) => {
                            const s = r.roles[role];
                            if (!s || s.slots === 0) return null;
                            return (
                                <div key={role} className="mt-2 flex items-start gap-2 text-sm">
                                    <span className="w-14 font-semibold">{label}</span>
                                    <span className="w-12 tabular-nums text-white/70">
                                        {s.taken}/{s.slots}
                                    </span>
                                    <span className="min-w-0 flex-1 text-white/70">
                                        {r.signups
                                            .filter((x) => x.role === role)
                                            .map((x) => (x.slot === 'bench' ? `${x.user.name} (запас)` : x.user.name))
                                            .join(', ') || '—'}
                                    </span>
                                    {r.mine?.role !== role && (
                                        <Button small disabled={busy} onClick={() => void post(`/${r.id}/signup`, { role }, s.taken < s.slots ? 'Ви в рейді.' : 'Ви в запасі.')}>
                                            {s.taken < s.slots ? 'Записатися' : 'У запас'}
                                        </Button>
                                    )}
                                </div>
                            );
                        })}
                        <div className="mt-2 flex flex-wrap gap-2">
                            {r.mine && (
                                <Button small onClick={() => void post(`/${r.id}/leave`, {}, 'Ви вийшли з рейду.')}>
                                    Вийти з рейду
                                </Button>
                            )}
                            {d.can_manage && (
                                <>
                                    <Button
                                        small
                                        tone="primary"
                                        onClick={() => {
                                            setAttended(r.signups.filter((x) => x.slot === 'main').map((x) => x.user.id));
                                            setClosing(r);
                                        }}
                                    >
                                        Завершити й нарахувати DKP
                                    </Button>
                                    <Button small onClick={() => setLoot({ raid: r, user_id: 0, item: '', cost: 0 })}>
                                        Здобич
                                    </Button>
                                    <Button small onClick={() => void post(`/${r.id}/cancel`, {}, 'Рейд скасовано.')}>
                                        Скасувати
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>
                ))}
            </Card>
            <Card title="Таблиця DKP">
                {d.dkp.length === 0 ? (
                    <p className="text-sm text-white/65">Поки порожньо.</p>
                ) : (
                    d.dkp.map((row, i) => (
                        <div key={row.user.id} className="flex items-center gap-3 border-t border-white/5 py-1.5 text-sm first:border-0">
                            <span className="w-5 text-right text-xs text-white/65">{i + 1}</span>
                            <span className="flex-1 truncate">{row.user.name}</span>
                            <span className="font-semibold tabular-nums text-amber-200">{row.dkp}</span>
                        </div>
                    ))
                )}
            </Card>
            {d.log.length > 0 && (
                <Card title="Журнал DKP і здобичі">
                    {d.log.map((row) => (
                        <div key={row.id} className="flex gap-2 py-0.5 text-sm">
                            <span className={`w-12 text-right tabular-nums ${row.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                {row.amount > 0 ? '+' : ''}
                                {row.amount}
                            </span>
                            <span className="flex-1 truncate text-white/70">
                                {row.user} · {row.reason}
                            </span>
                        </div>
                    ))}
                </Card>
            )}
            {create && (
                <Modal title="Новий рейд" onClose={() => setCreate(false)}>
                    <Field label="Назва">
                        <Input value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                    </Field>
                    <Field label="Початок">
                        <Input type="datetime-local" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
                    </Field>
                    <div className="grid grid-cols-4 gap-2">
                        {(
                            [
                                ['tanks', 'Танки'],
                                ['healers', 'Хіли'],
                                ['dps', 'ДД'],
                                ['dkp', 'DKP'],
                            ] as const
                        ).map(([key, label]) => (
                            <Field key={key} label={label}>
                                <Input type="number" min={0} value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
                            </Field>
                        ))}
                    </div>
                    <Field label="Нотатка">
                        <Input value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                    </Field>
                    <Button
                        tone="primary"
                        disabled={busy || !form.title.trim() || !form.starts_at}
                        onClick={() => void run('POST', base, { ...form, starts_at: new Date(form.starts_at).toISOString() }, 'Рейд призначено.', () => (setCreate(false), page.reload()))}
                    >
                        Призначити
                    </Button>
                </Modal>
            )}
            {closing && (
                <Modal title="Хто був у рейді" onClose={() => setClosing(null)}>
                    <div className="flex flex-wrap gap-1.5">
                        {closing.signups.map((s) => {
                            const on = attended.includes(s.user.id);
                            return (
                                <button key={s.user.id} type="button" onClick={() => setAttended((l) => (on ? l.filter((id) => id !== s.user.id) : [...l, s.user.id]))} className={`rounded-full px-3 py-1 text-xs ${on ? 'bg-gc-accent/30 text-white' : 'bg-white/5 text-white/70'}`}>
                                    {s.user.name}
                                </button>
                            );
                        })}
                    </div>
                    <Button tone="primary" disabled={busy} onClick={() => void run('POST', `${base}/${closing.id}/complete`, { attended }, `Нараховано ${closing.dkp} DKP присутнім.`, () => (setClosing(null), page.reload()))}>
                        Підтвердити
                    </Button>
                </Modal>
            )}
            {loot && (
                <Modal title="Видати здобич" onClose={() => setLoot(null)}>
                    <Field label="Кому">
                        <Select value={loot.user_id} onChange={(e) => setLoot({ ...loot, user_id: Number(e.target.value) })}>
                            <option value={0}>—</option>
                            {loot.raid.signups.map((s) => (
                                <option key={s.user.id} value={s.user.id}>
                                    {s.user.name} ({d.dkp.find((x) => x.user.id === s.user.id)?.dkp ?? 0} DKP)
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Предмет">
                        <Input value={loot.item} maxLength={80} onChange={(e) => setLoot({ ...loot, item: e.target.value })} />
                    </Field>
                    <Field label="Ціна в DKP">
                        <Input type="number" min={0} value={loot.cost} onChange={(e) => setLoot({ ...loot, cost: Number(e.target.value) })} />
                    </Field>
                    <Button tone="primary" disabled={busy || !loot.user_id || !loot.item.trim()} onClick={() => void run('POST', `${base}/${loot.raid.id}/loot`, { user_id: loot.user_id, item: loot.item, cost: loot.cost }, 'Здобич видано.', () => (setLoot(null), page.reload()))}>
                        Видати
                    </Button>
                </Modal>
            )}
        </Masonry>
    );
}
