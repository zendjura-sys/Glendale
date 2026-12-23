import { Activity, Check, ClipboardCheck, KeyRound, Plus, Sparkles, Target } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Card, Field, Input, Loading, Masonry, Modal, PageHeader, Select, StatTile, Tabs, TextArea, useAction, useSite, useToast, when } from '@/components/kit';
import { api } from '@/lib/api';
import { ServerCommunityTab } from './ServerCommunity';

/** Вайтлист, квести й ШІ-квента для гравця + кабінет власника — ті самі маршрути мосту, що й сайт. */

export type WhitelistInfo = { open: boolean; questions: string[]; mine: { status: string; character_name: string; note: string | null } | null; gc_id: number };
export type PlayerQuest = { id: number; title: string; description: string | null; kind: string; target: number; xp: number; reward: string | null; progress: number; completed: boolean };

const STATUS: Record<string, string> = { pending: 'На розгляді', approved: 'Схвалено', rejected: 'Відхилено' };
const HINT: Record<string, string> = { streak: 'Заходьте в гру щодня — сервер рахує сам.', code: 'Знайдіть код у грі й введіть тут.', server: 'Виконання підтверджує сервер.' };

export function ServerPlayerTools({
    slug,
    whitelist,
    quests,
    backstory,
    characters,
    played,
    reload,
}: {
    slug: string;
    whitelist: WhitelistInfo | null;
    quests: PlayerQuest[] | null;
    backstory: boolean;
    characters: { id: number; name: string }[];
    played: boolean;
    reload: () => unknown;
}) {
    const base = `/servers/${slug}`;
    const { run, busy } = useAction();
    const toast = useToast();
    const [apply, setApply] = useState<{ name: string; answers: string[] } | null>(null);
    const [codes, setCodes] = useState<Record<number, string>>({});
    const [story, setStory] = useState({ name: characters[0]?.name ?? '', age: '', occupation: '', traits: '' });
    const [draft, setDraft] = useState<{ bio: string; story: string } | null>(null);
    const [character, setCharacter] = useState(characters[0]?.id ?? 0);
    const [writing, setWriting] = useState(false);

    const checkCode = async (q: PlayerQuest) => {
        try {
            const r = await api<{ ok: boolean }>('POST', `/api/v1/site${base}/quests/${q.id}/code`, { code: codes[q.id] ?? '' });
            toast(r.ok ? `Квест виконано: +${q.xp} XP` : 'Код не підходить.', r.ok ? undefined : 'error');
            if (r.ok) await reload();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    };
    const write = async () => {
        setWriting(true);
        try {
            setDraft(await api<{ bio: string; story: string }>('POST', `/api/v1/site${base}/backstory`, { ...story, age: story.age ? Number(story.age) : null, answers: [] }));
        } catch (e) {
            toast((e as Error).message, 'error');
        } finally {
            setWriting(false);
        }
    };

    return (
        <>
            {whitelist && (
                <Card title="Вайтлист" actions={whitelist.open && (!whitelist.mine || whitelist.mine.status === 'rejected') && <Button small tone="primary" onClick={() => setApply({ name: '', answers: whitelist.questions.map(() => '') })}><ClipboardCheck size={14} /> Подати заявку</Button>}>
                    <p className="text-xs text-white/50">Ваш GC ID — {whitelist.gc_id}. Сервер перевіряє за ним, чи вас прийнято.</p>
                    {whitelist.mine && (
                        <p className="mt-2 text-sm">
                            <span className="font-semibold">{whitelist.mine.character_name}</span> · <span className={whitelist.mine.status === 'approved' ? 'text-emerald-300' : whitelist.mine.status === 'rejected' ? 'text-rose-300' : 'text-amber-200'}>{STATUS[whitelist.mine.status]}</span>
                            {whitelist.mine.note && <span className="block text-white/60">{whitelist.mine.note}</span>}
                        </p>
                    )}
                    {!whitelist.open && <p className="mt-2 text-sm text-white/45">Сервер зараз не приймає заявок у вайтлист.</p>}
                </Card>
            )}
            {quests && (
                <Card title="Квести сервера">
                    {quests.length === 0 && <p className="text-sm text-white/45">Власник ще не додав квестів.</p>}
                    {quests.map((q) => (
                        <div key={q.id} className="border-t border-white/5 py-2.5 first:border-0">
                            <div className="flex items-center gap-2">
                                {q.completed ? <Check size={15} className="text-emerald-300" /> : <Target size={15} className="text-neon-violet" />}
                                <span className="flex-1 font-semibold">{q.title}</span>
                                <span className="text-xs text-white/60">{q.progress}/{q.target}</span>
                            </div>
                            {q.description && <p className="text-sm text-white/65">{q.description}</p>}
                            <p className="text-[11px] text-white/45">+{q.xp} XP{q.reward ? ` · нагорода: ${q.reward}` : ''} · {HINT[q.kind]}</p>
                            {q.target > 1 && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-neon-violet" style={{ width: `${Math.min(100, (q.progress / q.target) * 100)}%` }} /></div>}
                            {q.kind === 'code' && !q.completed && played && (
                                <div className="mt-1.5 flex gap-2">
                                    <Input value={codes[q.id] ?? ''} maxLength={40} placeholder="Код з гри" onChange={(e) => setCodes({ ...codes, [q.id]: e.target.value })} />
                                    <Button small tone="primary" onClick={() => void checkCode(q)}><KeyRound size={14} /> Перевірити</Button>
                                </div>
                            )}
                        </div>
                    ))}
                </Card>
            )}
            {backstory && (
                <Card title="ШІ-квента персонажа">
                    <p className="text-xs text-white/50">ШІ напише чернетку біографії з урахуванням сервера — ви правите й зберігаєте в персонажа.</p>
                    <div className="mt-2 grid grid-cols-3 gap-2">
                        <Field label="Ім’я"><Input value={story.name} maxLength={60} onChange={(e) => setStory({ ...story, name: e.target.value })} /></Field>
                        <Field label="Вік"><Input value={story.age} maxLength={3} onChange={(e) => setStory({ ...story, age: e.target.value.replace(/\D/g, '') })} /></Field>
                        <Field label="Заняття"><Input value={story.occupation} maxLength={80} onChange={(e) => setStory({ ...story, occupation: e.target.value })} /></Field>
                    </div>
                    <Field label="Характер, минуле, мета"><TextArea value={story.traits} maxLength={800} onChange={(e) => setStory({ ...story, traits: e.target.value })} /></Field>
                    <Button tone="primary" disabled={writing || !story.name.trim()} onClick={() => void write()}><Sparkles size={14} /> {draft ? 'Написати ще раз' : 'Написати квенту'}</Button>
                    {draft && (
                        <div className="mt-3 space-y-2">
                            <Field label="Коротко"><TextArea rows={3} value={draft.bio} maxLength={600} onChange={(e) => setDraft({ ...draft, bio: e.target.value })} /></Field>
                            <Field label="Квента"><TextArea rows={10} value={draft.story} maxLength={5000} onChange={(e) => setDraft({ ...draft, story: e.target.value })} /></Field>
                            {characters.length > 0 ? (
                                <div className="flex gap-2">
                                    <Select value={character} onChange={(e) => setCharacter(Number(e.target.value))}>
                                        {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </Select>
                                    <Button tone="primary" disabled={busy} onClick={() => void run('POST', `${base}/backstory/save`, { character_id: character, ...draft }, 'Квенту збережено в персонажа.')}>Зберегти в персонажа</Button>
                                </div>
                            ) : (
                                <p className="text-xs text-white/50">Щоб зберегти квенту, спершу створіть персонажа.</p>
                            )}
                        </div>
                    )}
                </Card>
            )}
            {apply && whitelist && (
                <Modal title="Заявка у вайтлист" onClose={() => setApply(null)}>
                    <Field label="Ім’я персонажа"><Input value={apply.name} maxLength={60} onChange={(e) => setApply({ ...apply, name: e.target.value })} /></Field>
                    {whitelist.questions.map((q, i) => (
                        <Field key={i} label={q}><TextArea value={apply.answers[i] ?? ''} maxLength={1500} onChange={(e) => setApply({ ...apply, answers: apply.answers.map((a, j) => (j === i ? e.target.value : a)) })} /></Field>
                    ))}
                    <Button tone="primary" disabled={busy || !apply.name.trim()} onClick={() => void run('POST', `${base}/whitelist`, { character_name: apply.name, answers: apply.answers }, 'Заявку надіслано.', reload).then((ok) => ok && setApply(null))}>Подати заявку</Button>
                </Modal>
            )}
        </>
    );
}

type Manage = {
    server: { name: string; slug: string };
    hub: { bugs: { counts: { new: number } } | null; petitions: { items: { status: string }[] } | null; chronicle: { items: { status: string }[] } | null };
    whitelist: { open: boolean; questions: string[]; pending: number; apps: { id: number; character_name: string; answers: { q: string; a: string }[]; status: string; note: string | null; user: { id: number; name: string } }[] } | null;
    quests: { id: number; title: string; kind: string; xp: number; reward: string | null; active: boolean; players: number; done: number; unrewarded: number }[] | null;
    kinds: Record<string, string>;
    analytics: { days: { date: string; views: number }[]; totals: Record<string, number>; previous_views: number };
};

/** Кабінет власника сервера. */
export function ServerManagePage({ slug }: { slug: string }) {
    const base = `/servers/${slug}`;
    const page = useSite<Manage>(`${base}/manage`);
    const { run, busy } = useAction();
    const [tab, setTab] = useState<'overview' | 'whitelist' | 'quests' | 'community'>('overview');
    const [questions, setQuestions] = useState<string | null>(null);
    const [quest, setQuest] = useState<null | { title: string; description: string; kind: string; target: string; code: string; xp: string; reward: string }>(null);
    if (!page.data) return <Loading id="servers.ServerManagePage" like="headerPanels" error={page.error} />;
    const d = page.data;
    const post = (path: string, body: Record<string, unknown>, ok: string) => run('POST', `${base}${path}`, body, ok, page.reload);
    const max = Math.max(1, ...d.analytics.days.map((x) => x.views));
    const tabs = [
        { id: 'overview' as const, label: 'Огляд' },
        ...(d.whitelist ? [{ id: 'whitelist' as const, label: 'Заявки', badge: d.whitelist.pending || null }] : []),
        ...(d.quests ? [{ id: 'quests' as const, label: 'Квести' }] : []),
        { id: 'community' as const, label: 'Спільнота' },
    ];
    return (
        <div>
            <PageHeader title={`Кабінет: ${d.server.name}`} subtitle="Заявки, квести, баги, петиції й аналітика" />
            <Tabs tabs={tabs} value={tab} onChange={setTab} />
            {tab === 'community' ? (
                <div className="px-5 py-4"><ServerCommunityTab slug={slug} /></div>
            ) : (
                <div className="px-5 py-4">
                    <Masonry>
                        {tab === 'overview' && (
                            <>
                                <Card title="Що чекає">
                                    <div className="grid grid-cols-2 gap-2">
                                        <StatTile label="Нові баги" value={d.hub.bugs?.counts.new ?? 0} alert={(d.hub.bugs?.counts.new ?? 0) > 0} />
                                        <StatTile label="Відкриті петиції" value={d.hub.petitions?.items.filter((p) => p.status === 'open').length ?? 0} />
                                        <StatTile label="Хроніка на перевірку" value={d.hub.chronicle?.items.filter((c) => c.status === 'pending').length ?? 0} />
                                        <StatTile label="Заявки у вайтлист" value={d.whitelist?.pending ?? 0} accent />
                                        <StatTile label="Нагороди до видачі" value={(d.quests ?? []).reduce((s, q) => s + q.unrewarded, 0)} />
                                    </div>
                                </Card>
                                <Card title="Перегляди за 30 днів">
                                    <p className="text-xs text-white/55">{d.analytics.totals.views ?? 0} переглядів · попередні 30 днів: {d.analytics.previous_views} · голосів {d.analytics.totals.votes ?? 0} · грають {d.analytics.totals.playing ?? 0}</p>
                                    <div className="mt-2 flex h-28 items-end gap-0.5">
                                        {d.analytics.days.map((x) => <div key={x.date} title={`${x.date}: ${x.views}`} className="flex-1 rounded-t bg-neon-violet/70" style={{ height: `${Math.max(2, (x.views / max) * 100)}%` }} />)}
                                    </div>
                                </Card>
                            </>
                        )}
                        {tab === 'whitelist' && d.whitelist && (
                            <>
                                <Card title="Анкета вайтлисту" actions={<Button small onClick={() => setQuestions(d.whitelist!.questions.join('\n'))}>Змінити питання</Button>}>
                                    <label className="flex items-center gap-2 text-sm">
                                        <input type="checkbox" checked={d.whitelist.open} disabled={busy} onChange={(e) => void post('/whitelist/settings', { open: e.target.checked, questions: d.whitelist!.questions }, e.target.checked ? 'Заявки відкрито.' : 'Заявки закрито.')} />
                                        Приймати заявки
                                    </label>
                                    {d.whitelist.questions.map((q, i) => <p key={i} className="text-sm text-white/70">{i + 1}. {q}</p>)}
                                    <p className="mt-2 text-xs text-white/45">Сервер перевіряє гравця: GET /api/oauth/server/whitelist/{'{GC ID}'} з ключами застосунку.</p>
                                </Card>
                                {d.whitelist.apps.length === 0 && <Card><p className="text-sm text-white/45">Заявок поки немає.</p></Card>}
                                {d.whitelist.apps.map((a) => (
                                    <Card key={a.id} title={a.character_name}>
                                        <p className="text-xs text-white/50">{a.user.name} · GC {a.user.id}</p>
                                        {a.answers.map((qa, i) => (
                                            <div key={i} className="mt-1.5">
                                                <p className="text-xs text-white/50">{qa.q}</p>
                                                <p className="text-sm whitespace-pre-line text-white/80">{qa.a}</p>
                                            </div>
                                        ))}
                                        {a.status === 'pending' ? (
                                            <div className="mt-2 flex gap-1.5">
                                                <Button small tone="primary" onClick={() => void post(`/whitelist/${a.id}/decide`, { approve: true }, 'Заявку схвалено.')}>Схвалити</Button>
                                                <Button small onClick={() => void post(`/whitelist/${a.id}/decide`, { approve: false }, 'Заявку відхилено.')}>Відхилити</Button>
                                            </div>
                                        ) : (
                                            <p className={`mt-2 text-sm font-semibold ${a.status === 'approved' ? 'text-emerald-300' : 'text-rose-300'}`}>{STATUS[a.status]}</p>
                                        )}
                                    </Card>
                                ))}
                            </>
                        )}
                        {tab === 'quests' && d.quests && (
                            <>
                                <Card title="Квести" actions={<Button small tone="primary" onClick={() => setQuest({ title: '', description: '', kind: 'streak', target: '3', code: '', xp: '20', reward: '' })}><Plus size={14} /> Новий квест</Button>}>
                                    <p className="text-xs text-white/50">«Днів поспіль» рахується з онлайну, який шле сервер. Квести «підтверджує сервер» і нагороди — через OAuth API.</p>
                                </Card>
                                {d.quests.map((q) => (
                                    <Card key={q.id} title={q.title} className={q.active ? '' : 'opacity-60'}>
                                        <p className="text-xs text-white/50">{d.kinds[q.kind]} · ID {q.id} · +{q.xp} XP{q.reward ? ` · ${q.reward}` : ''}</p>
                                        <p className="text-sm text-white/70">Учасників: {q.players} · Виконали: {q.done} · Нагород до видачі: {q.unrewarded}</p>
                                        <Button small onClick={() => void post(`/quests/${q.id}/toggle`, { active: !q.active }, q.active ? 'Квест вимкнено.' : 'Квест увімкнено.')}>{q.active ? 'Вимкнути' : 'Увімкнути'}</Button>
                                    </Card>
                                ))}
                            </>
                        )}
                    </Masonry>
                </div>
            )}
            {questions !== null && d.whitelist && (
                <Modal title="Питання анкети" onClose={() => setQuestions(null)}>
                    <Field label="Кожне питання — з нового рядка (до 10)"><TextArea rows={8} value={questions} onChange={(e) => setQuestions(e.target.value)} /></Field>
                    <Button
                        tone="primary"
                        disabled={busy}
                        onClick={() => {
                            const list = questions.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 10);
                            void post('/whitelist/settings', { open: d.whitelist!.open && list.length > 0, questions: list }, 'Анкету збережено.').then((ok) => ok && setQuestions(null));
                        }}
                    >
                        Зберегти
                    </Button>
                </Modal>
            )}
            {quest && (
                <Modal title="Новий квест" onClose={() => setQuest(null)}>
                    <Field label="Вид">
                        <Select value={quest.kind} onChange={(e) => setQuest({ ...quest, kind: e.target.value })}>
                            {Object.entries(d.kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </Select>
                    </Field>
                    <Field label="Назва квесту"><Input value={quest.title} maxLength={120} onChange={(e) => setQuest({ ...quest, title: e.target.value })} /></Field>
                    <Field label="Умови й підказки"><TextArea value={quest.description} maxLength={600} onChange={(e) => setQuest({ ...quest, description: e.target.value })} /></Field>
                    <div className="grid grid-cols-2 gap-2">
                        {quest.kind === 'code' ? (
                            <Field label="Код пасхалки"><Input value={quest.code} maxLength={40} onChange={(e) => setQuest({ ...quest, code: e.target.value })} /></Field>
                        ) : (
                            <Field label={quest.kind === 'streak' ? 'Днів' : 'Скільки разів'}><Input value={quest.target} onChange={(e) => setQuest({ ...quest, target: e.target.value.replace(/\D/g, '') })} /></Field>
                        )}
                        <Field label="XP (5–100)"><Input value={quest.xp} onChange={(e) => setQuest({ ...quest, xp: e.target.value.replace(/\D/g, '') })} /></Field>
                    </div>
                    <Field label="Нагорода в грі (необов’язково)"><Input value={quest.reward} maxLength={120} onChange={(e) => setQuest({ ...quest, reward: e.target.value })} /></Field>
                    <Button
                        tone="primary"
                        disabled={busy || !quest.title.trim()}
                        onClick={() =>
                            void post(
                                '/quests',
                                { title: quest.title, description: quest.description || null, kind: quest.kind, target: Number(quest.target) || 1, code: quest.kind === 'code' ? quest.code : null, xp: Number(quest.xp) || 20, reward: quest.reward || null },
                                'Квест додано.',
                            ).then((ok) => ok && setQuest(null))
                        }
                    >
                        Додати квест
                    </Button>
                </Modal>
            )}
        </div>
    );
}

export type UptimeInfo = { is_up: boolean | null; percent: number | null; downs_7d: number; events: { up: boolean; at: string; minutes: number }[] };
export type PingInfo = { players: number; reports: number; median: number | null; p90: number | null; loss: number | null; mine: { ping: number; loss: number; at: string } | null; daily: { date: string; ping: number | null; loss: number | null }[] | null; connect: string | null; multiplayer: string };

const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} год ${m % 60} хв` : `${m} хв`);

/** Стан сервера в ПК-програмі: аптайм, пінг (міряє сама програма — раз на годину, коли сторінка відкрита) і картка. */
export function ServerStatusCard({ slug, uptime, ping, card, reload }: { slug: string; uptime: UptimeInfo | null; ping: PingInfo | null; card: { json: string; embed: string } | null; reload: () => unknown }) {
    const toast = useToast();
    const [measuring, setMeasuring] = useState(false);
    const measure = async (manual: boolean) => {
        if (!ping?.connect) return;
        setMeasuring(true);
        try {
            const r = await window.gamecon.ping(ping.connect, ping.multiplayer);
            if (!r) {
                if (manual) toast('Не вдалося виміряти пінг до цієї адреси.', 'error');
                return;
            }
            await api('POST', `/api/v1/site/servers/${slug}/ping`, r);
            if (manual) toast(`Пінг ${r.ping_ms} мс, втрати ${r.loss_pct}%`);
            await reload();
        } catch (e) {
            if (manual) toast((e as Error).message, 'error');
        } finally {
            setMeasuring(false);
        }
    };
    const stale = ping?.connect && (!ping.mine || Date.now() - new Date(ping.mine.at).getTime() > 3600_000);
    useEffect(() => {
        if (stale) void measure(false);
        // Автозамір — один раз при відкритті сторінки, якщо минула година.
    }, [slug]);
    const max = Math.max(1, ...(ping?.daily ?? []).map((d) => d.ping ?? 0));
    return (
        <Card title="Стан сервера" actions={ping?.connect && <Button small disabled={measuring} onClick={() => void measure(true)}><Activity size={14} /> {measuring ? 'Міряю…' : 'Виміряти пінг'}</Button>}>
            {uptime && (
                <>
                    <p className="text-sm">
                        <span className={uptime.is_up === null ? 'text-white/55' : uptime.is_up ? 'text-emerald-300' : 'text-rose-300'}>● {uptime.is_up === null ? 'Стан ще невідомий' : uptime.is_up ? 'Працює' : 'Не працює'}</span>
                        {uptime.percent !== null && <span className="text-white/70"> · аптайм 30 днів {uptime.percent}%</span>}
                        <span className="text-white/50"> · падінь за 7 днів: {uptime.downs_7d}</span>
                    </p>
                    {uptime.events.slice(0, 5).map((e) => (
                        <p key={e.at} className={`text-xs ${e.up ? 'text-white/50' : 'text-rose-300/80'}`}>{when(e.at)} · {e.up ? `піднявся · працював ${dur(e.minutes)}` : `впав · лежав ${dur(e.minutes)}`}</p>
                    ))}
                </>
            )}
            {ping && (
                <div className="mt-2">
                    <p className="text-sm text-white/75">{ping.reports === 0 ? 'Ще немає замірів пінгу.' : `Пінг гравців: медіана ${ping.median} мс · у 90% до ${ping.p90} мс · втрати ${ping.loss}% · гравців ${ping.players}`}</p>
                    {ping.mine && <p className="text-xs text-white/50">Ваш пінг: {ping.mine.ping} мс, втрати {ping.mine.loss}%</p>}
                    {ping.daily && (
                        <div className="mt-2 flex h-16 items-end gap-1" title="Звіт власнику: середній пінг по днях">
                            {ping.daily.map((d) => <div key={d.date} title={`${d.date}: ${d.ping ?? '—'} мс, ${d.loss ?? 0}%`} className={`flex-1 rounded-t ${(d.loss ?? 0) > 5 ? 'bg-rose-400/70' : 'bg-neon-violet/70'}`} style={{ height: `${d.ping ? Math.max(4, (d.ping / max) * 100) : 2}%` }} />)}
                        </div>
                    )}
                </div>
            )}
            {card && (
                <div className="mt-2 space-y-1">
                    <p className="text-xs text-white/50">Картка для сайту й Discord (онлайн, аптайм, черга):</p>
                    <code className="block rounded bg-black/30 px-2 py-1 text-[11px] break-all">{card.json}</code>
                    <code className="block rounded bg-black/30 px-2 py-1 text-[11px] break-all">{`<iframe src="${card.embed}" width="420" height="96" style="border:0"></iframe>`}</code>
                </div>
            )}
        </Card>
    );
}
