import { Bug, History, Megaphone, ShieldCheck, ThumbsUp } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Field, Input, Loading, Masonry, Modal, PageHeader, Select, Tabs, TextArea, useAction, useSite, when } from '@/components/kit';
import { useNav } from '@/lib/nav';
import { ServerPlayerTools, ServerStatusCard } from './ServerOwner';
import type { PingInfo, PlayerQuest, UptimeInfo, WhitelistInfo } from './ServerOwner';

/** Спільнота сервера у ПК-програмі: ті самі маршрути мосту, що й сайт і застосунок. */

type Person = { name: string; username: string };
type Hub = {
    can_manage: boolean;
    petitions: { statuses: Record<string, string>; items: { id: number; title: string; body: string; status: string; votes: number; voted: boolean; answer: string | null; author: Person }[] } | null;
    bugs: { statuses: Record<string, string>; counts: { new: number; accepted: number; fixed: number }; items: { id: number; title: string; body: string; coords: string | null; image_url: string | null; status: string; owner_note: string | null; author: Person }[] } | null;
    chronicle: { kinds: Record<string, string>; items: { id: number; kind: string; title: string; body: string | null; happened_on: string; top: { name: string }[]; status: string }[] } | null;
    played: boolean;
    whitelist: WhitelistInfo | null;
    quests: PlayerQuest[] | null;
    backstory: boolean;
    characters: { id: number; name: string }[];
    uptime: UptimeInfo | null;
    ping: PingInfo | null;
    card: { json: string; embed: string } | null;
    admin_rating: { months: { month: string; avg: number | null; votes: number }[]; mine: { score: number } | null; can_rate: boolean; comments: { name: string; score: number; comment: string }[] } | null;
};

export function ServerCommunityTab({ slug }: { slug: string }) {
    const base = `/servers/${slug}`;
    const page = useSite<Hub>(`${base}/community`);
    const nav = useNav();
    const { run, busy } = useAction();
    const [form, setForm] = useState<null | 'petition' | 'bug' | 'chronicle'>(null);
    const [draft, setDraft] = useState({ title: '', body: '', coords: '', kind: 'event', happened_on: new Date().toISOString().slice(0, 10) });
    const [answer, setAnswer] = useState<{ id: number; status: string; text: string } | null>(null);
    if (!page.data) return <Loading id="servers.ServerCommunityTab" like="panels" error={page.error} />;
    const d = page.data;
    const post = (path: string, body: Record<string, unknown>, ok?: string) => run('POST', `${base}${path}`, body, ok, page.reload);
    const submit = () => {
        const path = form === 'petition' ? '/petitions' : form === 'bug' ? '/bugs' : '/chronicle';
        const body = form === 'petition' ? { title: draft.title, body: draft.body } : form === 'bug' ? { title: draft.title, body: draft.body, coords: draft.coords } : { kind: draft.kind, title: draft.title, body: draft.body, happened_on: draft.happened_on };
        void post(path, body, form === 'chronicle' && !d.can_manage ? 'Надіслано на перевірку.' : 'Збережено.').then((ok) => ok && setForm(null));
    };
    return (
        <Masonry>
            {d.can_manage && (
                <Card title="Кабінет власника">
                    <Button small tone="primary" onClick={() => nav.go(`${base}/manage`)}>Відкрити кабінет</Button>
                </Card>
            )}
            {(d.uptime || d.ping || d.card) && <ServerStatusCard slug={slug} uptime={d.uptime} ping={d.ping} card={d.card} reload={page.reload} />}
            <ServerPlayerTools slug={slug} whitelist={d.whitelist} quests={d.quests} backstory={d.backstory} characters={d.characters} played={d.played} reload={page.reload} />
            {d.petitions && (
                <Card title="Петиції власнику" actions={<Button small tone="primary" onClick={() => setForm('petition')}><Megaphone size={14} /> Подати</Button>}>
                    {d.petitions.items.length === 0 && <p className="text-sm text-white/45">Петицій ще немає — запропонуйте першу.</p>}
                    {d.petitions.items.map((p) => (
                        <div key={p.id} className="flex gap-3 border-t border-white/5 py-2.5 first:border-0">
                            <button type="button" disabled={p.status !== 'open'} onClick={() => void post(`/petitions/${p.id}/vote`, {})} className={`flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg text-xs ${p.voted ? 'bg-neon-violet/30' : 'bg-white/5'}`}>
                                <ThumbsUp size={14} />
                                {p.votes}
                            </button>
                            <div className="min-w-0 flex-1">
                                <p className="font-semibold">{p.title}</p>
                                <p className="text-[11px] text-white/45">{d.petitions!.statuses[p.status]} · {p.author.name}</p>
                                <p className="mt-1 text-sm text-white/70">{p.body}</p>
                                {p.answer && <p className="mt-1.5 rounded-lg bg-neon-violet/10 px-3 py-2 text-sm">Відповідь власника: {p.answer}</p>}
                                {d.can_manage && p.status === 'open' && (
                                    <button type="button" className="mt-1 text-xs text-neon-cyan" onClick={() => setAnswer({ id: p.id, status: 'accepted', text: '' })}>
                                        Відповісти офіційно
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </Card>
            )}
            {d.bugs && (
                <Card title={`Баг-репорти · нових ${d.bugs.counts.new}`} actions={<Button small tone="primary" onClick={() => setForm('bug')}><Bug size={14} /> Повідомити</Button>}>
                    {d.bugs.items.length === 0 && <p className="text-sm text-white/45">{d.can_manage ? 'Черга порожня.' : 'Ваші звіти з’являться тут разом зі статусом.'}</p>}
                    {d.bugs.items.map((b) => (
                        <div key={b.id} className="border-t border-white/5 py-2.5 first:border-0">
                            <div className="flex items-center gap-2">
                                <span className="flex-1 font-semibold">{b.title}</span>
                                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">{d.bugs!.statuses[b.status]}</span>
                            </div>
                            <p className="text-sm text-white/70">{b.body}</p>
                            <p className="text-[11px] text-white/45">{[b.author.name, b.coords].filter(Boolean).join(' · ')}</p>
                            {b.image_url && <img src={b.image_url} alt="" className="mt-1.5 max-h-40 rounded-lg" />}
                            {b.owner_note && <p className="mt-1 text-sm text-neon-cyan">Власник: {b.owner_note}</p>}
                            {d.can_manage && (
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {Object.entries(d.bugs!.statuses).filter(([k]) => k !== b.status).map(([k, label]) => (
                                        <Button key={k} small onClick={() => void post(`/bugs/${b.id}/status`, { status: k, note: null })}>{label}</Button>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </Card>
            )}
            {d.chronicle && (
                <Card title="Історія сервера" actions={<Button small onClick={() => setForm('chronicle')}><History size={14} /> {d.can_manage ? 'Додати' : 'Запропонувати'}</Button>}>
                    {d.chronicle.items.length === 0 && <p className="text-sm text-white/45">Історія сервера ще не написана.</p>}
                    {d.chronicle.items.map((e) => (
                        <div key={e.id} className="border-l-2 border-neon-violet/50 py-1.5 pl-3">
                            <p className="text-[11px] text-white/45">{when(e.happened_on, false)} · {d.chronicle!.kinds[e.kind]}{e.status === 'pending' && ' · на перевірці'}</p>
                            <p className="font-semibold">{e.title}</p>
                            {e.body && <p className="text-sm text-white/70">{e.body}</p>}
                            {e.top.length > 0 && <p className="text-xs text-amber-200">{e.top.map((f, i) => `${i + 1}. ${f.name}`).join('  ')}</p>}
                            {d.can_manage && e.status === 'pending' && (
                                <div className="mt-1 flex gap-1.5">
                                    <Button small tone="primary" onClick={() => void post(`/chronicle/${e.id}/decide`, { approve: true })}>Додати</Button>
                                    <Button small onClick={() => void post(`/chronicle/${e.id}/decide`, { approve: false })}>Відхилити</Button>
                                </div>
                            )}
                        </div>
                    ))}
                </Card>
            )}
            {d.admin_rating && (
                <Card title="Оцінка адміністрації">
                    <div className="flex h-24 items-end gap-2">
                        {d.admin_rating.months.map((m) => (
                            <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                                <span className="text-xs font-semibold">{m.avg ?? '—'}</span>
                                <span className="w-full rounded-t bg-neon-violet/60" style={{ height: `${((m.avg ?? 0) / 5) * 56 + 2}px` }} />
                                <span className="text-[10px] text-white/45">{m.month.slice(5)}</span>
                            </div>
                        ))}
                    </div>
                    {d.admin_rating.can_rate ? (
                        <div className="mt-3 flex items-center gap-1">
                            <ShieldCheck size={15} className="mr-1 text-white/50" />
                            {[1, 2, 3, 4, 5].map((n) => (
                                <button key={n} type="button" disabled={busy} onClick={() => void post('/admin-rating', { score: n }, 'Оцінку за цей місяць збережено.')} className={`text-2xl ${n <= (d.admin_rating!.mine?.score ?? 0) ? 'text-amber-300' : 'text-white/20'}`}>★</button>
                            ))}
                        </div>
                    ) : (
                        !d.can_manage && <p className="mt-2 text-xs text-white/45">Оцінити можна, поставивши «граю тут».</p>
                    )}
                    {d.admin_rating.comments.map((c, i) => (
                        <p key={i} className="mt-1.5 text-sm text-white/70"><span className="text-amber-300">{'★'.repeat(c.score)}</span> {c.comment} — {c.name}</p>
                    ))}
                </Card>
            )}
            {form && (
                <Modal title={form === 'petition' ? 'Петиція власнику' : form === 'bug' ? 'Повідомити про баг' : 'Подія в історії'} onClose={() => setForm(null)}>
                    {form === 'chronicle' && d.chronicle && (
                        <div className="grid grid-cols-2 gap-2">
                            <Field label="Тип">
                                <Select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
                                    {Object.entries(d.chronicle.kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                                </Select>
                            </Field>
                            <Field label="Дата"><Input type="date" value={draft.happened_on} onChange={(e) => setDraft({ ...draft, happened_on: e.target.value })} /></Field>
                        </div>
                    )}
                    <Field label={form === 'bug' ? 'Що зламалося' : form === 'petition' ? 'Що пропонуєте змінити' : 'Що сталося'}>
                        <Input value={draft.title} maxLength={120} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                    </Field>
                    <Field label={form === 'bug' ? 'Як відтворити' : 'Подробиці'}>
                        <TextArea value={draft.body} maxLength={1000} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
                    </Field>
                    {form === 'bug' && <Field label="Координати чи місце"><Input value={draft.coords} maxLength={80} onChange={(e) => setDraft({ ...draft, coords: e.target.value })} /></Field>}
                    <Button tone="primary" disabled={busy || !draft.title.trim()} onClick={submit}>Надіслати</Button>
                </Modal>
            )}
            {answer && (
                <Modal title="Офіційна відповідь" onClose={() => setAnswer(null)}>
                    <Field label="Рішення">
                        <Select value={answer.status} onChange={(e) => setAnswer({ ...answer, status: e.target.value })}>
                            <option value="accepted">Прийнято</option>
                            <option value="rejected">Відхилено</option>
                            <option value="answered">Просто відповідь</option>
                        </Select>
                    </Field>
                    <Field label="Відповідь"><TextArea value={answer.text} maxLength={2000} onChange={(e) => setAnswer({ ...answer, text: e.target.value })} /></Field>
                    <Button tone="primary" disabled={busy || !answer.text.trim()} onClick={() => void post(`/petitions/${answer.id}/answer`, { status: answer.status, answer: answer.text }, 'Відповідь опубліковано.').then((ok) => ok && setAnswer(null))}>Опублікувати</Button>
                </Modal>
            )}
        </Masonry>
    );
}

type Seek = {
    kinds: Record<string, string>;
    posts: SeekPost[];
    mine: SeekPost[];
    authors: { type: string; id: number; name: string }[];
    servers: { id: number; name: string; slug: string }[];
};
type SeekPost = { id: number; kind: string; title: string; body: string; status: string; mine: boolean; created_at: string; author: { name: string }; contact: Person; replies: { id: number; body: string; server: { name: string; slug: string } | null }[] };

/** Дошка «Шукаємо сервер / бізнес». */
export function ServerSeekPage() {
    const nav = useNav();
    const page = useSite<Seek>('/servers/seek');
    const { run, busy } = useAction();
    const [kind, setKind] = useState('');
    const [create, setCreate] = useState(false);
    const [draft, setDraft] = useState({ author: '', kind: 'server', title: '', body: '' });
    const [reply, setReply] = useState<{ post: number; body: string } | null>(null);
    if (!page.data) return <Loading id="servers.ServerSeekPage" like="headerPanels" error={page.error} />;
    const d = page.data;
    const list = [...d.mine.filter((m) => !d.posts.some((p) => p.id === m.id)), ...d.posts].filter((p) => !kind || p.kind === kind);
    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Шукаємо сервер / бізнес"
                subtitle="Сім’ї й клани шукають — власники серверів відгукуються. Лише оголошення, без оплати."
                actions={d.authors.length > 0 && <Button tone="primary" onClick={() => (setDraft({ ...draft, author: `${d.authors[0].type}:${d.authors[0].id}` }), setCreate(true))}>Нове оголошення</Button>}
            />
            <Tabs tabs={[{ id: '', label: 'Усі' }, ...Object.entries(d.kinds).map(([k, v]) => ({ id: k, label: v }))]} value={kind} onChange={setKind} />
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {list.length === 0 && <p className="py-10 text-center text-sm text-white/45">Оголошень поки немає.</p>}
                <Masonry>
                    {list.map((p) => (
                        <Card key={p.id} title={p.title}>
                            <p className="text-[11px] text-white/45">{d.kinds[p.kind]} · {p.author.name} · {when(p.created_at)}{p.status === 'closed' && ' · закрито'}</p>
                            <p className="mt-1 text-sm text-white/75">{p.body}</p>
                            <p className="mt-1 text-xs text-white/45">Контакт: {p.contact.name}</p>
                            {p.replies.map((r) => (
                                <button key={r.id} type="button" onClick={() => r.server && nav.go(`/servers/${r.server.slug}`)} className="mt-1.5 block w-full rounded-lg bg-white/5 px-3 py-1.5 text-left text-sm">
                                    <b className="text-neon-cyan">{r.server?.name}</b> — {r.body}
                                </button>
                            ))}
                            <div className="mt-2 flex gap-2">
                                {p.status === 'open' && !p.mine && d.servers.length > 0 && <Button small onClick={() => setReply({ post: p.id, body: '' })}>Відгукнутися</Button>}
                                {p.status === 'open' && p.mine && <Button small onClick={() => void run('POST', `/servers/seek/${p.id}/close`, {}, 'Оголошення закрито.', page.reload)}>Закрити</Button>}
                            </div>
                        </Card>
                    ))}
                </Masonry>
            </div>
            {create && (
                <Modal title="Нове оголошення" onClose={() => setCreate(false)}>
                    <div className="grid grid-cols-2 gap-2">
                        <Field label="Від імені">
                            <Select value={draft.author} onChange={(e) => setDraft({ ...draft, author: e.target.value })}>
                                {d.authors.map((a) => <option key={`${a.type}:${a.id}`} value={`${a.type}:${a.id}`}>{a.name}</option>)}
                            </Select>
                        </Field>
                        <Field label="Що шукаєте">
                            <Select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
                                {Object.entries(d.kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </Select>
                        </Field>
                    </div>
                    <Field label="Заголовок"><Input value={draft.title} maxLength={120} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
                    <Field label="Опис"><TextArea value={draft.body} maxLength={1000} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></Field>
                    <Button
                        tone="primary"
                        disabled={busy || !draft.title.trim() || !draft.body.trim()}
                        onClick={() => {
                            const [owner_type, owner_id] = draft.author.split(':');
                            void run('POST', '/servers/seek', { owner_type, owner_id: Number(owner_id), kind: draft.kind, title: draft.title, body: draft.body }, 'Оголошення опубліковано.', () => (setCreate(false), page.reload()));
                        }}
                    >
                        Опублікувати
                    </Button>
                </Modal>
            )}
            {reply && (
                <Modal title="Відгукнутися від сервера" onClose={() => setReply(null)}>
                    <Field label={d.servers[0].name}><TextArea value={reply.body} maxLength={500} placeholder="Що пропонує ваш сервер" onChange={(e) => setReply({ ...reply, body: e.target.value })} /></Field>
                    <Button tone="primary" disabled={busy || !reply.body.trim()} onClick={() => void run('POST', `/servers/seek/${reply.post}/reply`, { server_id: d.servers[0].id, body: reply.body }, 'Відгук надіслано.', () => (setReply(null), page.reload()))}>Надіслати</Button>
                </Modal>
            )}
        </div>
    );
}
