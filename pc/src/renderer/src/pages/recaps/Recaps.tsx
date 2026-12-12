import { Hourglass, Lock, Mail, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Loading, PageHeader, Select, StatTile, TextArea, useAction, useSite, when } from '@/components/kit';

type Week = { play_days: number; friends: number; moments: number; posts: number; xp: number; xp_gained: number | null; level: number; games: { name: string; days: number }[]; month?: Month | null };
type Genre = { name: string; count: number };
type Month = {
    month: string;
    cinema: { watched: number; hours: number; genres: Genre[] } | null;
    music: { plays: number; hours: number; genres: Genre[]; top_artist: string | null } | null;
};

/** Підсумок місяця в кіно й музиці: скільки, ≈ годин, улюблені жанри. */
function MonthCard({ month }: { month: Month }) {
    const chips = (list: Genre[]) =>
        list.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
                {list.map((g) => (
                    <span key={g.name} className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-xs text-white/75">
                        {g.name}
                    </span>
                ))}
            </div>
        );
    return (
        <Card title="Підсумок місяця">
            <div className="grid gap-3 min-[820px]:grid-cols-2">
                {month.cinema && (
                    <div className="rounded-xl bg-white/[0.04] p-3">
                        <p className="text-sm text-white/55">Кіно</p>
                        <p className="text-xl font-bold text-white">{month.cinema.watched} переглянуто</p>
                        <p className="text-sm text-white/55">≈ {month.cinema.hours} год</p>
                        {chips(month.cinema.genres)}
                    </div>
                )}
                {month.music && (
                    <div className="rounded-xl bg-white/[0.04] p-3">
                        <p className="text-sm text-white/55">Музика</p>
                        <p className="text-xl font-bold text-white">{month.music.plays} прослуховувань</p>
                        <p className="text-sm text-white/55">
                            ≈ {month.music.hours} год{month.music.top_artist ? ` · найчастіше — ${month.music.top_artist}` : ''}
                        </p>
                        {chips(month.music.genres)}
                    </div>
                )}
            </div>
        </Card>
    );
}

/** «Мій тиждень»: дні в грі, нові друзі, моменти, записи, XP і ігри тижня — як на сайті. */
export function MyWeekPage() {
    const { data, error } = useSite<{ week: Week } | Week>('/my-week');
    const w = data && 'week' in data ? data.week : (data as Week | null);
    return (
        <div className="h-full overflow-y-auto px-5 pb-5">
            <PageHeader title="Мій тиждень" subtitle={w ? `Рівень ${w.level} · ${w.xp_gained === null ? `усього ${w.xp} XP` : `+${w.xp_gained} XP за тиждень`}` : undefined} />
            {!w ? (
                <Loading error={error} />
            ) : (
                <div className="mx-auto max-w-3xl space-y-4">
                    <div className="grid grid-cols-2 gap-3 min-[820px]:grid-cols-4">
                        <StatTile label="Днів у грі" value={w.play_days} />
                        <StatTile label="Нових друзів" value={w.friends} />
                        <StatTile label="Моментів" value={w.moments} />
                        <StatTile label="Записів" value={w.posts} />
                    </div>
                    <Card title="Ігри тижня">
                        {w.games.length === 0 && <p className="text-sm text-white/45">Цього тижня ігор не було.</p>}
                        <ol className="space-y-1.5">
                            {w.games.map((g, i) => (
                                <li key={g.name} className="flex gap-3 text-sm">
                                    <span className="w-5 text-white/40">{i + 1}</span>
                                    <span className="flex-1 text-white/85">{g.name}</span>
                                    <span className="text-white/45">{g.days} дн.</span>
                                </li>
                            ))}
                        </ol>
                    </Card>
                    {w.month && <MonthCard month={w.month} />}
                </div>
            )}
        </div>
    );
}

type Person = { id: number; name: string; avatar_url?: string | null };
type Capsule = { id: number; body: string | null; open_at: string; opened: boolean; to_type: string; to?: string | null; author?: Person };
type Capsules = { received: Capsule[]; sent: Capsule[]; waiting: number; friends: Person[]; families: { id: number; name: string; tag: string }[] };

/** Капсула часу: лист собі, другу чи сім’ї; до дня відкриття текст бачить лише автор. */
export function CapsulesPage() {
    const { data, error, reload } = useSite<Capsules>('/capsules');
    const { run, busy } = useAction();
    const [to, setTo] = useState<'self' | 'user' | 'family'>('self');
    const [toId, setToId] = useState('');
    const [whenKey, setWhen] = useState('year');
    const [day, setDay] = useState('');
    const [body, setBody] = useState('');
    if (!data) return <Loading error={error} />;
    const ready = body.trim() !== '' && (to === 'self' || toId !== '') && (whenKey !== 'date' || day !== '');
    const send = () =>
        void run('POST', '/capsules', { to_type: to, to_id: to === 'self' ? null : Number(toId), body: body.trim(), when: whenKey === 'date' ? day : whenKey }, 'Капсулу закрито. Відкриється в обраний день.', async () => {
            setBody('');
            await reload();
        });
    return (
        <div className="h-full overflow-y-auto px-5 pb-5">
            <PageHeader title="Капсула часу" subtitle="Напишіть лист у майбутнє. До дня відкриття його не прочитає ніхто, крім вас." />
            <div className="mx-auto max-w-3xl space-y-4">
                <Card title="Нова капсула">
                    <div className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                            {(
                                [
                                    ['self', 'Собі'],
                                    ['user', 'Другу'],
                                    ...(data.families.length ? [['family', 'Сім’ї']] : []),
                                ] as [typeof to, string][]
                            ).map(([k, l]) => (
                                <Button key={k} small tone={to === k ? 'primary' : 'ghost'} onClick={() => (setTo(k), setToId(''), k !== 'family' && whenKey === 'anniversary' && setWhen('year'))}>
                                    {l}
                                </Button>
                            ))}
                        </div>
                        {to !== 'self' && (
                            <Select value={toId} onChange={(e) => setToId(e.target.value)} aria-label="Кому">
                                <option value="">{to === 'user' ? 'Оберіть друга' : 'Оберіть сім’ю'}</option>
                                {(to === 'user' ? data.friends.map((f) => [f.id, f.name]) : data.families.map((f) => [f.id, `[${f.tag}] ${f.name}`])).map(([id, n]) => (
                                    <option key={id} value={id}>
                                        {n}
                                    </option>
                                ))}
                            </Select>
                        )}
                        <TextArea value={body} maxLength={2000} rows={5} onChange={(e) => setBody(e.target.value)} placeholder="Привіт з минулого! Пам’ятаєш, як…" aria-label="Текст капсули" />
                        <div className="flex flex-wrap items-center gap-1.5">
                            {(
                                [
                                    ['month', 'Через місяць'],
                                    ['year', 'Через рік'],
                                    ...(to === 'family' ? [['anniversary', 'У річницю сім’ї']] : []),
                                    ['date', 'Свою дату'],
                                ] as [string, string][]
                            ).map(([k, l]) => (
                                <Button key={k} small tone={whenKey === k ? 'primary' : 'ghost'} onClick={() => setWhen(k)}>
                                    {l}
                                </Button>
                            ))}
                            {whenKey === 'date' && <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Дата відкриття" className="rounded-lg bg-white/5 px-2 py-1 text-sm text-white ring-1 ring-white/10" />}
                        </div>
                        <Button tone="primary" disabled={busy || !ready} onClick={send}>
                            <Lock size={15} /> Закрити капсулу
                        </Button>
                    </div>
                </Card>
                <Card title="Відкриті для мене">
                    {data.waiting > 0 && <p className="mb-2 text-sm text-amber-300">Ще закритих для вас: {data.waiting}. Відкриються в свій день.</p>}
                    {data.received.length === 0 && <p className="text-sm text-white/45">Поки жодна капсула не відкрилася.</p>}
                    <div className="space-y-2">
                        {data.received.map((c) => (
                            <div key={c.id} className="rounded-xl bg-white/[0.03] p-3 ring-1 ring-white/[0.06]">
                                <div className="mb-1 flex text-[13px] text-white/60">
                                    <span className="flex-1 font-semibold">{c.author?.name}</span>
                                    {when(c.open_at, false)}
                                </div>
                                <p className="whitespace-pre-wrap text-sm text-white/90">{c.body}</p>
                            </div>
                        ))}
                    </div>
                </Card>
                <Card title="Мої капсули">
                    {data.sent.length === 0 && <p className="text-sm text-white/45">Ви ще не закривали капсул.</p>}
                    <div className="space-y-1">
                        {data.sent.map((c) => (
                            <div key={c.id} className="flex items-center gap-3 py-1.5 text-sm">
                                {c.opened ? <Mail size={16} className="text-emerald-300" /> : <Hourglass size={16} className="text-white/45" />}
                                <span className="min-w-0 flex-1 truncate text-white/85">
                                    {c.to_type === 'self' ? 'Собі' : c.to} · {c.body}
                                </span>
                                <span className="text-white/45">{c.opened ? 'Відкрита' : `Відкриється ${when(c.open_at, false)}`}</span>
                                {!c.opened && (
                                    <button type="button" aria-label="Видалити капсулу" className="text-white/45 hover:text-red-300" onClick={() => void run('DELETE', `/capsules/${c.id}`, undefined, 'Капсулу видалено.', reload)}>
                                        <Trash2 size={15} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                </Card>
            </div>
        </div>
    );
}
