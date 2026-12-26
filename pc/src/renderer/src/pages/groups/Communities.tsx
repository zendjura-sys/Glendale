import { Discussions } from '@/components/Discussions';
import { CommunityGrowth, CommunitySeason } from '@/pages/groups/CommunityGrowth';
import { BookOpen, CalendarDays, Tags, ChevronUp, LogOut, MessageCircleQuestion, MessagesSquare, Pin, Ticket, Plus, ScrollText, Search, Settings, UsersRound } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { askText, Button, Card, Field, Input, Loading, Masonry, PageHeader, Select, StatTile, Tabs, TextArea, useAction, useSite, when } from '@/components/kit';
import { Composer, type Post, PostCard } from '@/components/Post';
import { Avatar } from '@/components/ui';
import { type User, useLive } from '@/lib/api';
import { useNav } from '@/lib/nav';
import { Markdown } from '@/pages/family/Info';
import { SectionCards, fillRows } from '@/pages/family/SectionCards';
import type { SectionCard } from '@/pages/family/SectionCards';

const ROLE: Record<string, string> = { owner: 'власник', admin: 'адмін', editor: 'редактор', member: 'учасник' };

type CommunityCard = { id: number; slug: string; name: string; type: string; privacy: string; category_label: string; avatar_url: string | null; cover_url: string | null; members_count: number; is_verified: boolean; membership?: { status: string; role: string } | null; managed?: boolean };
type ListPage = { tab: string; counts: { mine: number; managed: number }; communities: { data: CommunityCard[] } };

/** «Спільноти»: мої, якими керую, і пошук нових за назвою й категорією. */
export function CommunitiesList() {
    const nav = useNav();
    const [tab, setTab] = useState<'mine' | 'managed' | 'discover' | 'season'>('mine');
    const [q, setQ] = useState('');
    const [query, setQuery] = useState('');
    const { data, error } = useLive<ListPage>(`/api/v1/communities?tab=${tab}&q=${encodeURIComponent(query)}`, 120_000);
    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Спільноти"
                subtitle="Групи й паблики за інтересами"
                actions={
                    <form onSubmit={(e) => (e.preventDefault(), setQuery(q.trim()), setTab('discover'))} className="relative">
                        <Search size={15} className="absolute top-3 left-3 text-ink/65" />
                        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Знайти спільноту" className="!w-64 pl-9" />
                    </form>
                }
            />
            <Tabs
                tabs={[
                    { id: 'mine', label: 'Мої', badge: data?.counts.mine },
                    { id: 'managed', label: 'Керую', badge: data?.counts.managed },
                    { id: 'discover', label: 'Знайти' },
                    { id: 'season', label: 'Сезон запрошень' },
                ]}
                value={tab}
                onChange={setTab}
            />
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {tab === 'season' && <CommunitySeason />}
                {tab !== 'season' && !data && <Loading id="groups.CommunitiesList" like="covers" error={error} />}
                {tab !== 'season' && data?.communities.data.length === 0 && <p className="py-12 text-center text-sm text-ink/65">Тут поки порожньо.</p>}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
                    {tab !== 'season' && data?.communities.data.map((c) => (
                        <button key={c.id} type="button" onClick={() => nav.go(`/c/${c.slug}`)} className="overflow-hidden rounded-2xl bg-ink/[0.035] text-left ring-1 ring-ink/[0.07] transition hover:bg-ink/[0.06]">
                            <div className="h-20 bg-ink/[0.07]">{c.cover_url && <img src={c.cover_url} alt="" className="h-full w-full object-cover" />}</div>
                            <div className="-mt-7 flex items-end gap-3 px-3.5 pb-3.5">
                                <span className="rounded-full ring-4 ring-[var(--pc-auth)]">
                                    <Avatar user={{ name: c.name, avatar_url: c.avatar_url }} size={52} />
                                </span>
                                <span className="min-w-0 flex-1 pt-8">
                                    <span className="block truncate font-semibold">
                                        {c.name} {c.is_verified && <span className="text-gc-accent">✓</span>}
                                    </span>
                                    <span className="block truncate text-xs text-ink/65">
                                        {c.category_label} · {c.members_count} учасників
                                    </span>
                                </span>
                            </div>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}

type Community = {
    community: CommunityCard & { invite_badge?: string | null; description: string | null; website: string | null; city: string | null; wall: string; status: string | null; join_questions: string[]; rules_accept: boolean; rules_text: string | null; created_at: string };
    rules: { rules: string | null; handbook: string | null; premoderation: boolean; slow_mode: number | null };
    membership: { status: string; role: string } | null;
    can: { view: boolean; post: boolean; post_as_community: boolean; manage: boolean; moderate: boolean };
    stats: { members: number; posts: number; friends: number; requests: number };
    members: User[];
    managers: (User & { role: string })[];
    posts: { data: Post[] };
    queue: Post[];
};
type TabId = 'posts' | 'talk' | 'members' | 'events' | 'ama' | 'growth' | 'wiki' | 'rules' | 'settings';

/** Спільнота повністю: записи (і від імені спільноти), учасники й заявки, події, вікі, правила, налаштування; вступ і вихід. */
export function CommunityPage({ slug }: { slug: string }) {
    const nav = useNav();
    const page = useSite<Community>(`/c/${slug}`);
    const { run } = useAction();
    const [open, setOpen] = useState<TabId | null>(null);
    const tab: TabId = open ?? 'posts';
    const [asCommunity, setAs] = useState(false);
    if (!page.data) return <Loading id="groups.CommunityPage" like="headerSide" error={page.error} />;
    const d = page.data;
    const c = d.community;
    const member = d.membership?.status === 'active';
    const join = async (): Promise<void> => {
        if (c.rules_accept && c.rules_text && !window.confirm(`Правила спільноти:\n\n${c.rules_text}\n\nПриймаєте?`)) return;
        let answers: string[] | undefined;
        if (c.join_questions?.length) {
            answers = [];
            for (const q of c.join_questions) {
                const answer = await askText(q);
                if (answer === null) return;
                answers.push(answer);
            }
        }
        await run('POST', `/api/v1/communities/${c.slug}/join`, answers ? { answers } : {}, c.privacy === 'closed' ? 'Заявку надіслано.' : 'Ви в спільноті!', page.reload);
    };
    // Розділи — ті самі картки-картинки, що в сім’ї й клані; записи — під ними, коли нічого не розкрито.
    const tabs: (SectionCard & { id: TabId; show: boolean })[] = [
        { id: 'members', label: 'Учасники', icon: UsersRound, show: d.can.view, ...(d.can.manage && d.stats.requests ? { value: String(d.stats.requests), note: 'заявок на вступ', hot: true } : { value: String(d.stats.members), note: 'учасників' }) },
        { id: 'events', label: 'Календар', icon: CalendarDays, art: 'events', show: d.can.view, note: 'Зустрічі й турніри' },
        { id: 'ama', label: 'AMA', icon: MessageCircleQuestion, show: member, note: 'Питайте що завгодно' },
        { id: 'growth', label: 'Ролі й партнери', icon: Tags, show: member, note: 'Ролі, партнери, статистика' },
        { id: 'talk', label: 'Обговорення', icon: MessagesSquare, show: d.can.view, note: 'Теми й рішення спільноти' },
        { id: 'wiki', label: 'Вікі', icon: BookOpen, show: d.can.view, note: 'Довідник спільноти' },
        { id: 'rules', label: 'Правила', icon: ScrollText, art: 'charter', show: !!(d.rules.rules || d.rules.handbook), note: 'Правила й довідник' },
        { id: 'settings', label: 'Керування', icon: Settings, show: d.can.manage, note: 'Профіль, ролі, модерація' },
    ];
    const cards = fillRows(tabs.filter((t) => t.show));
    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title={
                    <span>
                        {c.name} {c.is_verified && <span className="text-gc-accent">✓</span>} {c.invite_badge && <span className="ml-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-xs text-amber-300">🏆 {c.invite_badge}</span>}
                    </span>
                }
                subtitle={[c.category_label, `${d.stats.members} учасників`, c.privacy === 'closed' ? 'закрита' : null, d.membership?.role && d.membership.role !== 'member' ? (ROLE[d.membership.role] ?? d.membership.role) : null].filter(Boolean).join(' · ')}
                image={c.avatar_url ? <Avatar user={{ name: c.name, avatar_url: c.avatar_url }} size={42} /> : <span className="grid h-10 w-10 place-items-center rounded-xl bg-gc-accent/20"><UsersRound size={18} /></span>}
                actions={
                    member ? (
                        d.membership?.role !== 'owner' && (
                            <Button onClick={() => window.confirm('Вийти зі спільноти?') && void run('DELETE', `/api/v1/communities/${c.slug}/join`, undefined, 'Ви вийшли.', page.reload)}>
                                <LogOut size={15} /> Вийти
                            </Button>
                        )
                    ) : d.membership?.status === 'pending' ? (
                        <span className="text-sm text-amber-300">Заявка на розгляді</span>
                    ) : (
                        <Button tone="primary" onClick={() => void join()}>
                            <Plus size={15} /> Вступити
                        </Button>
                    )
                }
            />
            <div className="min-h-0 flex-1 overflow-y-auto p-5 pt-1">
                <SectionCards cards={cards} open={open} onOpen={(id) => setOpen(id as TabId | null)}>
                {tab === 'talk' && <Discussions subject={{ type: 'community', id: c.id }} />}
                {tab === 'members' && <CommunityMembers slug={slug} manage={d.can.manage} />}
                {tab === 'events' && <CommunityEvents slug={slug} />}
                {tab === 'wiki' && <CommunityWiki slug={slug} />}
                {tab === 'ama' && <CommunityAma slug={slug} />}
                {tab === 'growth' && <CommunityGrowth slug={slug} />}
                {tab === 'rules' && (
                    <Masonry min={420}>
                        {d.rules.rules && (
                            <Card title="Правила">
                                <Markdown text={d.rules.rules} />
                            </Card>
                        )}
                        {d.rules.handbook && (
                            <Card title="Довідник">
                                <Markdown text={d.rules.handbook} />
                            </Card>
                        )}
                    </Masonry>
                )}
                {tab === 'settings' && <CommunitySettings d={d} reload={page.reload} />}
                </SectionCards>
                {tab === 'posts' && (
                    <div className="mt-4">
                    <div className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)_300px] gap-5 max-[1100px]:grid-cols-1">
                        <div className="space-y-4">
                            {d.can.post && (
                                <div>
                                    {d.can.post_as_community && (
                                        <label className="mb-2 flex items-center gap-2 text-sm text-ink/70">
                                            <input type="checkbox" className="accent-gc-accent" checked={asCommunity} onChange={(e) => setAs(e.target.checked)} /> Від імені спільноти
                                        </label>
                                    )}
                                    <Composer community={c.slug} asCommunity={asCommunity} onPosted={() => void page.reload()} placeholder={d.rules.premoderation ? 'Запропонувати запис (після перевірки)' : 'Написати у спільноту'} />
                                </div>
                            )}
                            {d.can.moderate && d.queue.length > 0 && (
                                <Card title={`На перевірці (${d.queue.length})`}>
                                    <div className="space-y-3">
                                        {d.queue.map((p) => (
                                            <div key={p.id}>
                                                <PostCard post={p} />
                                                <div className="mt-2 flex gap-2">
                                                    <Button small tone="ok" onClick={() => void run('POST', `/c/${c.slug}/queue/${p.id}`, {}, 'Опубліковано.', page.reload)}>
                                                        Опублікувати
                                                    </Button>
                                                    <Button small tone="danger" onClick={() => void run('DELETE', `/c/${c.slug}/queue/${p.id}`, undefined, 'Відхилено.', page.reload)}>
                                                        Відхилити
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </Card>
                            )}
                            {!d.can.view && <p className="py-10 text-center text-sm text-ink/65">Закрита спільнота — записи бачать лише учасники.</p>}
                            {d.posts.data.map((p) => (
                                <PostCard key={p.id} post={p} onDeleted={() => void page.reload()} />
                            ))}
                        </div>
                        <aside className="space-y-4 max-[1100px]:hidden">
                            <Card title="Про спільноту">
                                {c.status && <p className="mb-2 text-sm text-ink/80">{c.status}</p>}
                                {c.description && <p className="text-sm whitespace-pre-wrap text-ink/70">{c.description}</p>}
                                <div className="mt-3 grid grid-cols-2 gap-2">
                                    <StatTile label="Учасників" value={d.stats.members} />
                                    <StatTile label="Записів" value={d.stats.posts} />
                                    {d.stats.friends > 0 && <StatTile label="Друзів тут" value={d.stats.friends} />}
                                </div>
                                {c.city && <p className="mt-2 text-xs text-ink/65">📍 {c.city}</p>}
                            </Card>
                            {d.managers.length > 0 && (
                                <Card title="Керують">
                                    {d.managers.map((m) => (
                                        <button key={m.id} type="button" onClick={() => m.username && nav.go(`/u/${m.username}`)} className="flex w-full items-center gap-2.5 rounded-xl px-1 py-1.5 text-left hover:bg-ink/5">
                                            <Avatar user={m} size={30} />
                                            <span className="flex-1 truncate text-sm">{m.name}</span>
                                            <span className="text-[11px] text-ink/65">{ROLE[m.role] ?? m.role}</span>
                                        </button>
                                    ))}
                                </Card>
                            )}
                            {d.members.length > 0 && (
                                <Card title="Учасники">
                                    <div className="flex flex-wrap gap-1.5">
                                        {d.members.slice(0, 18).map((m) => (
                                            <button key={m.id} type="button" title={m.name} onClick={() => m.username && nav.go(`/u/${m.username}`)}>
                                                <Avatar user={m} size={34} />
                                            </button>
                                        ))}
                                    </div>
                                </Card>
                            )}
                        </aside>
                    </div>
                    </div>
                )}
            </div>
        </div>
    );
}

type MembersPage = { tab: string; counts: { all: number; managers: number; friends: number; requests: number }; members: { data: (User & { role: string; joined_at: string; answers?: string[] | null; is_friend?: boolean })[] } };

function CommunityMembers({ slug, manage }: { slug: string; manage: boolean }) {
    const nav = useNav();
    const { run } = useAction();
    const [tab, setTab] = useState('all');
    const page = useSite<MembersPage>(`/c/${slug}/members?tab=${tab}`);
    if (!page.data) return <Loading id="groups.CommunityMembers" like="people" error={page.error} />;
    const d = page.data;
    return (
        <div className="space-y-3">
            <div className="flex gap-1.5">
                {[
                    ['all', `Усі · ${d.counts.all}`],
                    ['managers', `Керівники · ${d.counts.managers}`],
                    ['friends', `Друзі · ${d.counts.friends}`],
                    ...(manage ? [['requests', `Заявки · ${d.counts.requests}`]] : []),
                ].map(([k, v]) => (
                    <Button key={k} small tone={tab === k ? 'primary' : 'ghost'} onClick={() => setTab(k)}>
                        {v}
                    </Button>
                ))}
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
                {d.members.data.map((m) => (
                    <div key={m.id} className="flex items-center gap-3 rounded-2xl bg-ink/[0.035] p-3 ring-1 ring-ink/[0.07]">
                        <button type="button" onClick={() => m.username && nav.go(`/u/${m.username}`)}>
                            <Avatar user={m} size={42} dot={m.is_online ? 'online' : null} />
                        </button>
                        <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{m.name}</span>
                            <span className="block truncate text-xs text-ink/65">
                                {ROLE[m.role] ?? m.role} · з {when(m.joined_at, false)}
                            </span>
                            {m.answers?.map((a, i) => (
                                <span key={i} className="block truncate text-[11px] text-ink/65">
                                    {a}
                                </span>
                            ))}
                        </span>
                        {manage && tab === 'requests' ? (
                            <>
                                <Button small tone="ok" onClick={() => void run('POST', `/c/${slug}/members/${m.username}/approve`, {}, 'Прийнято.', page.reload)}>
                                    ✓
                                </Button>
                                <Button small tone="danger" onClick={() => void run('DELETE', `/c/${slug}/members/${m.username}/request`, undefined, 'Відхилено.', page.reload)}>
                                    ✕
                                </Button>
                            </>
                        ) : (
                            manage &&
                            m.role !== 'owner' && (
                                <>
                                    <Select value={m.role} onChange={(e) => void run('PATCH', `/c/${slug}/members/${m.username}`, { role: e.target.value }, 'Роль змінено.', page.reload)} className="!h-8 !w-28 !py-0 text-[13px]">
                                        <option value="member">учасник</option>
                                        <option value="editor">редактор</option>
                                        <option value="admin">адмін</option>
                                    </Select>
                                    <Button small tone="danger" onClick={() => window.confirm(`Виключити ${m.name}?`) && void run('DELETE', `/c/${slug}/members/${m.username}`, undefined, 'Виключено.', page.reload)}>
                                        ✕
                                    </Button>
                                </>
                            )
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}

type CalendarPage = { upcoming: { id: number; title: string; description: string | null; place: string | null; kind?: string; address?: string | null; capacity?: number | null; starts_at: string; ends_at: string | null; going: number; my: string | null }[]; can: { manage: boolean; member: boolean } };

function CommunityEvents({ slug }: { slug: string }) {
    const page = useSite<CalendarPage>(`/c/${slug}/calendar`);
    const { run, busy } = useAction();
    const [f, setF] = useState({ title: '', place: '', starts_at: '', description: '', kind: 'online', address: '', capacity: '' });
    const [meetup, setMeetup] = useState<number | null>(null);
    if (!page.data) return <Loading id="groups.CommunityEvents" like="groups" error={page.error} />;
    const d = page.data;
    return (
        <div className="space-y-4">
            {d.can.manage && (
                <Card title="Нова подія">
                    <div className="grid grid-cols-[1fr_200px_220px_auto] gap-2">
                        <Input value={f.title} placeholder="Назва" maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} />
                        <Input value={f.place} placeholder="Місце / посилання" maxLength={120} onChange={(e) => setF({ ...f, place: e.target.value })} />
                        <Input type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} />
                        <Button tone="primary" disabled={busy || f.title.length < 3 || !f.starts_at} onClick={() => void run('POST', `/c/${slug}/events`, { ...f, starts_at: new Date(f.starts_at).toISOString(), place: f.place || null, description: f.description || null, address: f.kind === 'meetup' ? f.address : null, capacity: f.kind === 'meetup' && f.capacity ? Number(f.capacity) : null }, 'Подію створено.', page.reload)}>
                            Створити
                        </Button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
                            <option value="online">Онлайн</option>
                            <option value="meetup">Офлайн-зустріч / LAN</option>
                        </Select>
                        {f.kind === 'meetup' && (
                            <>
                                <Input className="min-w-[280px] flex-1" value={f.address} placeholder="Адреса: місто, вулиця, будинок" maxLength={255} onChange={(e) => setF({ ...f, address: e.target.value })} />
                                <Input className="w-40" type="number" min={2} value={f.capacity} placeholder="Місць" onChange={(e) => setF({ ...f, capacity: e.target.value })} />
                            </>
                        )}
                    </div>
                    <TextArea className="mt-2" value={f.description} placeholder="Опис" maxLength={2000} onChange={(e) => setF({ ...f, description: e.target.value })} />
                </Card>
            )}
            {d.upcoming.length === 0 && <p className="py-8 text-center text-sm text-ink/65">Найближчих подій немає.</p>}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
                {d.upcoming.map((e) => (
                    <Card key={e.id}>
                        <p className="font-semibold">{e.title}</p>
                        <p className="text-sm text-ink/70">
                            {when(e.starts_at)}
                            {e.place ? ` · ${e.place}` : ''} · йдуть {e.going}
                        </p>
                        {e.description && <p className="mt-1 text-sm text-ink/65">{e.description}</p>}
                        {e.kind === 'meetup' && e.address && <p className="mt-1 text-sm text-ink/70">📍 {e.address}</p>}
                        {e.kind === 'meetup' ? (
                            <div className="mt-3">
                                <Button small tone="primary" onClick={() => setMeetup(meetup === e.id ? null : e.id)}>
                                    <Ticket size={14} /> {e.my === 'going' ? 'Мій квиток' : 'Реєстрація'}
                                </Button>
                                {meetup === e.id && <MeetupPanel slug={slug} event={e.id} onChange={page.reload} />}
                            </div>
                        ) : d.can.member && (
                            <div className="mt-3 flex gap-1.5">
                                {(['going', 'maybe', 'none'] as const).map((st) => (
                                    <Button key={st} small tone={e.my === st ? 'primary' : 'ghost'} onClick={() => void run('POST', `/c/${slug}/events/${e.id}/rsvp`, { status: st }, undefined, page.reload)}>
                                        {st === 'going' ? 'Іду' : st === 'maybe' ? 'Можливо' : 'Не піду'}
                                    </Button>
                                ))}
                            </div>
                        )}
                    </Card>
                ))}
            </div>
        </div>
    );
}

type Meetup = {
    event: { address: string | null; capacity: number | null; going: number; checked_in: number; full: boolean; past: boolean };
    ticket: { code: string; qr: string; checked_in: boolean } | null;
    guests: { user: User; checked_in: boolean }[];
    album: { id: number; photos: number } | null;
    can_manage: boolean;
};

/** Офлайн-зустріч (група 15): QR-квиток, відмітка на вході за кодом, гості, альбом. */
function MeetupPanel({ slug, event, onChange }: { slug: string; event: number; onChange: () => Promise<void> }) {
    const base = `/c/${slug}/events/${event}/meetup`;
    const page = useSite<Meetup>(base);
    const { run, busy } = useAction();
    const nav = useNav();
    const [qr, setQr] = useState<string | null>(null);
    const [code, setCode] = useState('');
    const ticket = page.data?.ticket ?? null;
    useEffect(() => {
        if (!ticket) return setQr(null);
        void QRCode.toDataURL(ticket.qr, { margin: 1, width: 360, color: { dark: '#0f121c', light: '#ffffff' } }).then(setQr);
    }, [ticket?.qr]);
    if (!page.data) return <Loading id="groups.MeetupPanel" like="rows" error={page.error} />;
    const d = page.data;
    const reload = async (): Promise<void> => {
        await page.reload();
        await onChange();
    };
    return (
        <div className="mt-3 space-y-3 rounded-xl border border-ink/10 p-3">
            <p className="text-sm text-ink/70">{d.event.capacity ? `Зареєстровано ${d.event.going} з ${d.event.capacity}` : `Зареєстровано: ${d.event.going}`}{d.can_manage && d.event.checked_in > 0 ? ` · прийшли: ${d.event.checked_in}` : ''}</p>
            {ticket ? (
                <div className="flex items-center gap-4">
                    {qr && <img src={qr} alt="QR-квиток на зустріч" className="h-36 w-36 rounded-lg bg-white" />}
                    <div className="space-y-1">
                        <p className="text-sm font-semibold">{ticket.checked_in ? 'Ви вже на місці ✓' : 'Ваш квиток'}</p>
                        <p className="font-mono text-lg tracking-[0.2em]">{ticket.code}</p>
                        <p className="text-xs text-ink/65">Покажіть QR або код організатору на вході.</p>
                        {!ticket.checked_in && !d.event.past && <button type="button" className="text-xs text-ink/65 hover:text-red-300" onClick={() => void run('DELETE', `${base}/register`, undefined, 'Реєстрацію скасовано.', reload)}>Скасувати реєстрацію</button>}
                    </div>
                </div>
            ) : (
                !d.event.past && <Button tone="primary" disabled={busy || d.event.full} onClick={() => void run('POST', `${base}/register`, {}, 'Ви зареєстровані!', reload)}>{d.event.full ? 'Місць немає' : 'Зареєструватися безкоштовно'}</Button>
            )}
            {d.can_manage && (
                <div className="flex gap-2">
                    <Input value={code} placeholder="Код квитка для відмітки на вході" onChange={(e) => setCode(e.target.value)} />
                    <Button disabled={busy || !code.trim()} onClick={() => void run('POST', `${base}/check-in`, { code }, 'Відмічено ✓', async () => (setCode(''), await page.reload()))}>Відмітити</Button>
                </div>
            )}
            {d.guests.length > 0 && (
                <div className="flex flex-wrap gap-2">
                    {d.guests.map((g) => (
                        <span key={g.user.id} title={g.user.name} className={`relative ${d.can_manage && !g.checked_in ? 'opacity-55' : ''}`}>
                            <Avatar user={g.user} size={32} />
                            {g.checked_in && <span className="absolute -right-1 -bottom-1 rounded-full bg-emerald-500 px-1 text-[11px]">✓</span>}
                        </span>
                    ))}
                </div>
            )}
            {d.album ? (
                <Button small onClick={() => nav.go(`/albums/${d.album!.id}`)}>Фотоальбом зустрічі ({d.album.photos})</Button>
            ) : (
                d.can_manage && <Button small disabled={busy} onClick={() => void run('POST', `${base}/album`, {}, 'Альбом зустрічі готовий.', page.reload)}>Створити фотоальбом зустрічі</Button>
            )}
        </div>
    );
}

type AmaQuestion = { id: number; body: string; user: User; votes: number; voted: boolean; answer: string | null; pinned: boolean; can_delete: boolean };
type Ama = { id: number; title: string; status: 'open' | 'live' | 'done'; host: User; can_answer: boolean; questions: AmaQuestion[] };
const AMA_STATUS: Record<Ama['status'], string> = { open: 'Збираємо питання', live: 'Наживо', done: 'Завершено' };

/** AMA (група 15): питання заздалегідь, голоси за найкращі, відповіді гостя закріплюються нагорі. */
function CommunityAma({ slug }: { slug: string }) {
    const page = useSite<{ amas: Ama[]; can_manage: boolean }>(`/c/${slug}/ama`);
    const { run, busy } = useAction();
    const [ask, setAsk] = useState<Record<number, string>>({});
    const [create, setCreate] = useState<{ title: string; host: string } | null>(null);
    if (!page.data) return <Loading id="groups.CommunityAma" like="listPanels" error={page.error} />;
    const d = page.data;
    const base = `/c/${slug}/ama`;
    return (
        <div className="space-y-4">
            {d.amas.length === 0 && <p className="text-sm text-ink/65">Зараз AMA немає.</p>}
            {d.amas.map((ama) => (
                <Card
                    key={ama.id}
                    title={ama.title}
                    actions={
                        ama.can_answer &&
                        ama.status !== 'done' && (
                            <Button small onClick={() => void run('PUT', `${base}/${ama.id}/status`, { status: 'done' }, 'AMA завершено.', page.reload)}>
                                Завершити
                            </Button>
                        )
                    }
                >
                    <p className="mb-3 text-xs text-ink/65">
                        {ama.host.name} · <span className={ama.status === 'live' ? 'text-gc-accent' : ''}>{AMA_STATUS[ama.status]}</span>
                    </p>
                    {ama.status !== 'done' && (
                        <div className="mb-3 flex gap-2">
                            <Input value={ask[ama.id] ?? ''} maxLength={500} placeholder="Ваше питання…" onChange={(e) => setAsk({ ...ask, [ama.id]: e.target.value })} />
                            <Button
                                tone="primary"
                                disabled={busy || (ask[ama.id] ?? '').trim().length < 3}
                                onClick={() =>
                                    void run('POST', `${base}/${ama.id}/questions`, { body: ask[ama.id] }, 'Питання додано.', async () => (setAsk({ ...ask, [ama.id]: '' }), await page.reload()))
                                }
                            >
                                Запитати
                            </Button>
                        </div>
                    )}
                    {ama.questions.length === 0 && <p className="text-sm text-ink/65">Питань ще немає — будьте першими.</p>}
                    <div className="space-y-2">
                        {ama.questions.map((q) => (
                            <div key={q.id} className={`flex gap-3 rounded-xl border p-3 ${q.pinned ? 'border-gc-accent/40' : 'border-ink/10'}`}>
                                <button
                                    type="button"
                                    aria-pressed={q.voted}
                                    disabled={busy || ama.status === 'done'}
                                    onClick={() => void run('POST', `${base}/${ama.id}/questions/${q.id}/vote`, {}, undefined, page.reload)}
                                    className={`flex w-10 shrink-0 flex-col items-center rounded-lg py-1 text-xs ${q.voted ? 'bg-gc-accent/15 text-gc-accent' : 'text-ink/65 hover:text-ink'}`}
                                >
                                    <ChevronUp size={16} />
                                    {q.votes}
                                </button>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm">{q.body}</p>
                                    <p className="text-xs text-ink/65">{q.user.name}</p>
                                    {q.answer && (
                                        <div className="mt-2 rounded-lg bg-ink/5 p-2 text-sm whitespace-pre-line">
                                            <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-gc-accent">
                                                <Pin size={12} /> Відповідь {ama.host.name}
                                            </span>
                                            {q.answer}
                                        </div>
                                    )}
                                    <div className="mt-1 flex gap-3 text-xs">
                                        {ama.can_answer && (
                                            <button
                                                type="button"
                                                className="text-gc-accent"
                                                onClick={async () => {
                                                    const answer = await askText('Відповідь', q.answer ?? '');
                                                    if (answer?.trim()) void run('POST', `${base}/${ama.id}/questions/${q.id}/answer`, { answer }, 'Відповідь закріплено.', page.reload);
                                                }}
                                            >
                                                {q.answer ? 'Змінити відповідь' : 'Відповісти'}
                                            </button>
                                        )}
                                        {q.can_delete && (
                                            <button
                                                type="button"
                                                className="text-ink/65 hover:text-red-300"
                                                onClick={() => void run('DELETE', `${base}/${ama.id}/questions/${q.id}`, undefined, 'Прибрано.', page.reload)}
                                            >
                                                Прибрати
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </Card>
            ))}
            {d.can_manage &&
                (create ? (
                    <Card title="Нове AMA">
                        <div className="space-y-2">
                            <Field label="Тема">
                                <Input value={create.title} maxLength={160} onChange={(e) => setCreate({ ...create, title: e.target.value })} />
                            </Field>
                            <Field label="Хто відповідає (нік, порожньо — ви)">
                                <Input value={create.host} placeholder="@nickname" onChange={(e) => setCreate({ ...create, host: e.target.value })} />
                            </Field>
                            <div className="flex justify-end gap-2">
                                <Button onClick={() => setCreate(null)}>Скасувати</Button>
                                <Button
                                    tone="primary"
                                    disabled={busy || create.title.trim().length < 3}
                                    onClick={() => void run('POST', base, { title: create.title, host: create.host || null }, 'AMA оголошено.', async () => (setCreate(null), await page.reload()))}
                                >
                                    Оголосити
                                </Button>
                            </div>
                        </div>
                    </Card>
                ) : (
                    <Button onClick={() => setCreate({ title: '', host: '' })}>
                        <Plus size={15} /> Оголосити AMA
                    </Button>
                ))}
        </div>
    );
}

type WikiPage = { pages: { slug: string; title: string }[]; page: { slug: string; title: string; body: string | null } | null; can_edit: boolean };

function CommunityWiki({ slug }: { slug: string }) {
    const [current, setCurrent] = useState<string | null>(null);
    const page = useSite<WikiPage>(`/c/${slug}/wiki${current ? `/${current}` : ''}`);
    const { run, busy } = useAction();
    const [edit, setEdit] = useState<{ slug: string | null; title: string; body: string } | null>(null);
    if (!page.data) return <Loading id="groups.CommunityWiki" like="wiki" error={page.error} />;
    const d = page.data;
    return (
        <div className="grid grid-cols-[240px_1fr] gap-4">
            <Card title="Сторінки" actions={d.can_edit && <Button small onClick={() => setEdit({ slug: null, title: '', body: '' })}>+ Нова</Button>}>
                {d.pages.length === 0 && <p className="text-sm text-ink/65">Порожньо.</p>}
                {d.pages.map((p) => (
                    <button key={p.slug} type="button" onClick={() => setCurrent(p.slug)} className={`block w-full truncate rounded-lg px-2 py-1.5 text-left text-sm ${p.slug === d.page?.slug ? 'bg-ink/10' : 'hover:bg-ink/5'}`}>
                        {p.title}
                    </button>
                ))}
            </Card>
            <Card title={d.page?.title ?? 'Вікі'} actions={d.page && d.can_edit && <Button small onClick={() => setEdit({ slug: d.page!.slug, title: d.page!.title, body: d.page!.body ?? '' })}>Редагувати</Button>}>
                {edit ? (
                    <div className="space-y-2">
                        <Input value={edit.title} placeholder="Назва" onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
                        <TextArea rows={14} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
                        <div className="flex justify-end gap-2">
                            <Button onClick={() => setEdit(null)}>Скасувати</Button>
                            <Button tone="primary" disabled={busy || !edit.title} onClick={() => void run('POST', `/c/${slug}/wiki`, edit, 'Збережено.', async () => (setEdit(null), await page.reload()))}>
                                Зберегти
                            </Button>
                        </div>
                    </div>
                ) : d.page ? (
                    <Markdown text={d.page.body ?? ''} />
                ) : (
                    <p className="text-sm text-ink/65">Оберіть сторінку ліворуч.</p>
                )}
            </Card>
        </div>
    );
}

function CommunitySettings({ d, reload }: { d: Community; reload: () => Promise<void> }) {
    const { run, busy } = useAction();
    const c = d.community;
    const [f, setF] = useState({ name: c.name, type: c.type, privacy: c.privacy, wall: c.wall, category: (c as unknown as { category: string }).category, status: c.status ?? '', description: c.description ?? '', website: c.website ?? '', city: c.city ?? '' });
    const [rules, setRules] = useState({ rules: d.rules.rules ?? '', handbook: d.rules.handbook ?? '' });
    const upload = (field: 'avatar' | 'cover'): void => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            await run('POST', `/c/${c.slug}/images/${field}`, { __form: true, fields: {}, files: [{ field, name: file.name, type: file.type, data: await file.arrayBuffer() }] }, 'Зображення оновлено.', reload);
        };
        input.click();
    };
    return (
        <Masonry min={380}>
            <Card title="Основне">
                <div className="space-y-2">
                    <Field label="Назва">
                        <Input value={f.name} maxLength={100} onChange={(e) => setF({ ...f, name: e.target.value })} />
                    </Field>
                    <Field label="Статус">
                        <Input value={f.status} maxLength={140} onChange={(e) => setF({ ...f, status: e.target.value })} />
                    </Field>
                    <Field label="Опис">
                        <TextArea rows={4} value={f.description} maxLength={4000} onChange={(e) => setF({ ...f, description: e.target.value })} />
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                        <Field label="Тип">
                            <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                                <option value="group">Група</option>
                                <option value="public">Паблік</option>
                            </Select>
                        </Field>
                        <Field label="Доступ">
                            <Select value={f.privacy} onChange={(e) => setF({ ...f, privacy: e.target.value })}>
                                <option value="open">Відкрита</option>
                                <option value="closed">Закрита</option>
                            </Select>
                        </Field>
                        <Field label="Стіна">
                            <Select value={f.wall} onChange={(e) => setF({ ...f, wall: e.target.value })}>
                                <option value="open">Пишуть усі учасники</option>
                                <option value="closed">Лише керівники</option>
                            </Select>
                        </Field>
                        <Field label="Місто">
                            <Input value={f.city} maxLength={80} onChange={(e) => setF({ ...f, city: e.target.value })} />
                        </Field>
                    </div>
                    <Field label="Сайт">
                        <Input value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://" />
                    </Field>
                    <div className="flex gap-2 pt-1">
                        <Button small onClick={() => upload('avatar')}>Аватар</Button>
                        <Button small onClick={() => upload('cover')}>Обкладинка</Button>
                        <div className="flex-1" />
                        <Button tone="primary" disabled={busy} onClick={() => void run('PATCH', `/c/${c.slug}/settings`, { ...f, slug: c.slug, website: f.website || null, city: f.city || null, status: f.status || null }, 'Збережено.', reload)}>
                            Зберегти
                        </Button>
                    </div>
                </div>
            </Card>
            <Card title="Правила й довідник">
                <div className="space-y-2">
                    <Field label="Правила (Markdown)">
                        <TextArea rows={8} value={rules.rules} onChange={(e) => setRules({ ...rules, rules: e.target.value })} />
                    </Field>
                    <Field label="Довідник (Markdown)">
                        <TextArea rows={8} value={rules.handbook} onChange={(e) => setRules({ ...rules, handbook: e.target.value })} />
                    </Field>
                    <div className="flex justify-end">
                        <Button tone="primary" disabled={busy} onClick={() => void run('PATCH', `/c/${c.slug}/settings/rules`, { rules: rules.rules || null, handbook: rules.handbook || null }, 'Збережено.', reload)}>
                            Зберегти
                        </Button>
                    </div>
                </div>
            </Card>
        </Masonry>
    );
}

