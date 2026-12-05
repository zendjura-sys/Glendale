import { Check, Flag, Medal, Swords, Trophy, X } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Field, Input, Masonry, Modal, Select, StatTile, useAction, useSite, when } from '@/components/kit';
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
};
type Row = { place: number; clan: LeagueClan; rating: number; played: number; wins: number; draws: number; losses: number };
export type ClanLeagueState = {
    season: Season;
    entry: { rating: number; played: number; wins: number; draws: number; losses: number; place: number | null } | null;
    can_manage: boolean;
    can_join: boolean;
    matches: LeagueMatch[];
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
    declined: ['Відхилено', 'bg-white/5 text-white/45'],
    cancelled: ['Скасовано', 'bg-white/5 text-white/45'],
};

const dates = (s: Season) => `${new Date(s.starts_at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })} — ${new Date(s.ends_at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })}`;
const phase = (s: Season) => (s.status === 'finished' ? 'Завершено' : s.is_live ? 'Триває' : 'Прийом заявок');

function Delta({ v }: { v: number | null }) {
    if (v === null) return null;
    return <span className={`text-[11px] font-semibold ${v > 0 ? 'text-emerald-300' : v < 0 ? 'text-rose-300' : 'text-white/45'}`}>{v > 0 ? `+${v}` : v}</span>;
}

/** Таблиця сезону (ELO). */
export function LeagueTable({ rows, highlight }: { rows: Row[]; highlight?: number }) {
    const nav = useNav();
    if (rows.length === 0) return <p className="text-sm text-white/45">У сезоні ще немає кланів — подайте заявку першими.</p>;
    return (
        <div>
            <div className="flex gap-3 border-b border-white/5 pb-1.5 text-[11px] text-white/40">
                <span className="w-7 text-center">#</span>
                <span className="flex-1">Клан</span>
                <span className="w-10 text-center">І</span>
                <span className="w-16 text-center">В-Н-П</span>
                <span className="w-14 text-right">Рейтинг</span>
            </div>
            {rows.map((r) => (
                <button key={r.clan.id} type="button" onClick={() => nav.go(`/clans/${r.clan.slug}`)} className={`flex w-full items-center gap-3 border-b border-white/5 py-2 text-left text-sm last:border-0 hover:bg-white/[0.03] ${highlight === r.clan.id ? 'bg-neon-cyan/[0.07]' : ''}`}>
                    <span className="grid w-7 place-items-center">{r.place <= 3 ? <Medal size={15} className={['text-amber-300', 'text-slate-300', 'text-orange-400'][r.place - 1]} /> : <span className="text-white/45">{r.place}</span>}</span>
                    <span className="min-w-0 flex-1 truncate">
                        {r.clan.tag && <span className="text-neon-cyan">[{r.clan.tag}] </span>}
                        {r.clan.name}
                    </span>
                    <span className="w-10 text-center text-white/55">{r.played}</span>
                    <span className="w-16 text-center text-white/55">
                        {r.wins}-{r.draws}-{r.losses}
                    </span>
                    <span className="w-14 text-right font-semibold">{r.rating}</span>
                </button>
            ))}
        </div>
    );
}

/** Рядок матчу; для лідера/офіцера сторони — дії (прийняти, рахунок, підтвердити, оскаржити). */
function MatchRow({ m, clanId, slug, manage, reload }: { m: LeagueMatch; clanId?: number; slug?: string; manage?: boolean; reload: () => Promise<void> }) {
    const { run, busy } = useAction();
    const [score, setScore] = useState<{ h: string; a: string } | null>(null);
    const mine = !!manage && clanId !== undefined && !!slug;
    const isHome = clanId === m.home.id;
    const base = `/clans/${slug}/league/matches/${m.id}`;
    const act = (path: string, ok: string, body: Record<string, unknown> = {}) => void run('POST', `${base}${path}`, body, ok, async () => (setScore(null), await reload()));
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
            {(m.scheduled_at || m.note) && <p className="mt-1.5 text-center text-xs text-white/45">{[m.scheduled_at ? when(m.scheduled_at) : null, m.note].filter(Boolean).join(' · ')}</p>}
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
                    {m.status === 'reported' && m.reported_by_clan_id === clanId && <span className="text-xs text-white/45">Чекаємо підтвердження суперника</span>}
                    {m.status === 'disputed' && <span className="text-xs text-white/45">Результат оскаржено — вирішить модератор</span>}
                </div>
            )}
            {score && (
                <div className="mt-2 flex items-center justify-center gap-2">
                    <Input type="number" min={0} max={999} value={score.h} onChange={(e) => setScore({ ...score, h: e.target.value })} className="!w-20 text-center" />
                    <span className="text-white/45">:</span>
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
                        <p className="text-sm text-white/60">Рейтинг ELO: старт 1000, K = 32. Результат зараховується, коли його підтвердить суперник.</p>
                    ) : league.can_join ? (
                        <div className="space-y-3">
                            <p className="text-sm text-white/60">Подайте заявку — клан стартує з рейтингом 1000 і зможе викликати суперників.</p>
                            <Button tone="primary" disabled={busy} onClick={() => void run('POST', `/clans/${slug}/league/join`, {}, 'Клан у лізі! Стартовий рейтинг — 1000.', refresh)}>
                                <Trophy size={15} /> Подати заявку в лігу
                            </Button>
                        </div>
                    ) : (
                        <p className="text-sm text-white/55">{season.status === 'finished' ? 'Клан не брав участі в цьому сезоні.' : 'Клан ще не в лізі. Заявку подає лідер або офіцер.'}</p>
                    )}
                </Card>
                <Card title={table.data?.season ? `Таблиця · ${table.data.season.title}` : 'Таблиця'}>{table.data ? <LeagueTable rows={table.data.table} highlight={clanId} /> : <p className="text-sm text-white/45">Завантаження…</p>}</Card>
            </Masonry>
            {entry && (
                <Card title="Матчі клану">
                    {league.matches.length === 0 ? (
                        <p className="text-sm text-white/45">Матчів ще не було.</p>
                    ) : (
                        <div className="space-y-2">
                            {league.matches.map((m) => (
                                <MatchRow key={m.id} m={m} clanId={clanId} slug={slug} manage={league.can_manage} reload={refresh} />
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
                                    void run('POST', `/clans/${slug}/league/challenge`, { opponent_id: Number(form.opponent_id), scheduled_at: form.scheduled_at || null, note: form.note || null }, 'Виклик надіслано — чекаємо відповіді суперника.', async () => {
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
            <p className="mb-2 text-xs text-white/45">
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
            <p className="text-xs font-semibold text-white/60">Хто переможе? Влучний прогноз — {p.points} XP</p>
            {open.length === 0 && <p className="text-xs text-white/45">Відкритих матчів зараз немає.</p>}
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
                    <p className="mb-1 text-xs font-semibold text-white/60">Прогнозисти сезону</p>
                    {p.leaders.slice(0, 3).map((r, i) => (
                        <div key={r.user.id} className="flex items-center gap-2 text-xs">
                            <span className="w-4 text-white/40">{i + 1}</span>
                            <span className="flex-1 truncate">{r.user.name}</span>
                            <span className="font-semibold text-[var(--accent)] tabular-nums">{r.points} XP</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
