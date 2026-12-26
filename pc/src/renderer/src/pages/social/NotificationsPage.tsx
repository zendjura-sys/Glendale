import { PausePicker } from '@/components/Presence';
import { CalendarCheck, CalendarHeart, CheckCheck, Hourglass, Repeat, Reply, Send, Star } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button, Loading, PageHeader, useToast, when } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { api, type User } from '@/lib/api';
import { useNav } from '@/lib/nav';

type Notice = {
    id: string;
    kind: string;
    text: string;
    excerpt: string | null;
    url: string | null;
    actor: User | null;
    actors?: User[];
    count?: number;
    read: boolean;
    created_at: string;
    priority?: boolean;
    actions?: Action[];
};
type Action = { key: string; label: string; method: string; path: string; body: Record<string, unknown>; input?: string; done: string };
type Filter = { key: string; label: string };

/** «Сповіщення»: усе, що сталося, з переходом просто в програмі на потрібну сторінку. */
export function NotificationsPage() {
    const nav = useNav();
    const toast = useToast();
    const [list, setList] = useState<Notice[] | null>(null);
    const [filter, setFilter] = useState<'all' | 'unread'>('all');
    const [section, setSection] = useState('');
    const [filters, setFilters] = useState<Filter[]>([]);
    const load = useCallback(async () => {
        const q = section ? `?section=${encodeURIComponent(section)}` : '';
        const r = await api<{ notifications: Notice[]; filters?: Filter[] }>('GET', `/api/v1/notifications${q}`).catch(() => ({ notifications: [] as Notice[], filters: undefined }));
        setList(r.notifications);
        if (r.filters) setFilters(r.filters);
    }, [section]);
    useEffect(() => {
        void load();
    }, [load]);
    const readAll = async (): Promise<void> => {
        await (section ? api('POST', '/api/v1/notifications/read-section', { section }) : api('POST', '/api/v1/notifications/read')).then(
            () => toast('Усе прочитано.'),
            () => undefined,
        );
        window.gamecon.sync.emit('notifications');
        await load();
    };
    const shown = (list ?? []).filter((n) => filter === 'all' || !n.read);
    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title="Сповіщення"
                subtitle={`${(list ?? []).filter((n) => !n.read).length} нових`}
                actions={
                    <>
                        <Button onClick={() => nav.go('/my-week')}>
                            <CalendarHeart size={16} /> Мій тиждень
                        </Button>
                        <Button onClick={() => nav.go('/capsules')}>
                            <Hourglass size={16} /> Капсула часу
                        </Button>
                        <Button onClick={() => void readAll()}>
                            <CheckCheck size={16} /> {section ? 'Прочитати розділ' : 'Прочитати все'}
                        </Button>
                    </>
                }
            />
            <div className="mx-auto flex w-full max-w-3xl gap-1.5 px-5 pb-3 min-[820px]:px-0">
                <Button small tone={filter === 'all' ? 'primary' : 'ghost'} onClick={() => setFilter('all')}>
                    Усі
                </Button>
                <Button small tone={filter === 'unread' ? 'primary' : 'ghost'} onClick={() => setFilter('unread')}>
                    Непрочитані
                </Button>
            </div>
            {filters.length > 0 && (
                <div className="mx-auto flex w-full max-w-3xl flex-wrap gap-1.5 px-5 pb-3 min-[820px]:px-0" role="tablist" aria-label="Розділи">
                    {[{ key: '', label: 'Усі розділи' }, ...filters].map((f) => (
                        <Button key={f.key} small tone={section === f.key ? 'primary' : 'ghost'} onClick={() => setSection(f.key)}>
                            {f.key === 'close' && <Star size={13} />} {f.label}
                        </Button>
                    ))}
                </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
                <div className="mx-auto max-w-3xl space-y-1.5">
                    <div className="pb-2">
                        <PausePicker />
                    </div>
                    {list === null && <Loading id="social.NotificationsPage" like="rows" />}
                    {shown.length === 0 && list !== null && <p className="py-12 text-center text-sm text-ink/65">Поки тихо.</p>}
                    {shown.map((n) => {
                        const target = n.url && !n.url.startsWith('http') ? n.url : null;
                        const open = target !== null && target.startsWith('/');
                        return (
                            <div key={n.id}>
                                <button
                                    type="button"
                                    disabled={!open}
                                    onClick={() => target && nav.go(target)}
                                    className={`flex w-full items-start gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition ${n.read ? 'bg-ink/[0.02] ring-ink/[0.05]' : 'bg-gc-accent/[0.07] ring-gc-accent/20'} ${open ? 'hover:bg-ink/[0.06]' : 'cursor-default'}`}
                                >
                                    <Avatar user={n.actor ?? { name: 'G' }} size={40} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[14px] text-ink/90">{n.text}</span>
                                        {n.excerpt && <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink/65">{n.excerpt}</span>}
                                        <span className="mt-1 block text-[11px] text-ink/65">{when(n.created_at)}</span>
                                    </span>
                                    {n.priority && !n.read && <Star size={14} className="mt-1.5 shrink-0 text-amber-300" aria-label="Від близьких" />}
                                    {!n.read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-gc-action" />}
                                </button>
                                {n.actions && n.actions.length > 0 && <Actions actions={n.actions} onDone={load} />}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

/** «Відповісти», «Піду», «Підмінити» — просто зі сповіщення, як на сайті й у шторці телефона. */
function Actions({ actions, onDone }: { actions: Action[]; onDone: () => Promise<void> }) {
    const toast = useToast();
    const [open, setOpen] = useState<Action | null>(null);
    const [text, setText] = useState('');
    const run = async (a: Action, input?: string): Promise<void> => {
        try {
            await api(a.method, `/api/v1/site${a.path}`, { ...a.body, ...(a.input ? { [a.input]: input ?? '' } : {}) });
            toast(a.done);
            setOpen(null);
            setText('');
            await onDone();
        } catch (e) {
            toast((e as Error).message, 'error');
        }
    };
    const icon = (key: string) => (key === 'going' ? <CalendarCheck size={14} /> : key === 'take_shift' ? <Repeat size={14} /> : <Reply size={14} />);
    return (
        <div className="space-y-2 py-2 pl-[68px]">
            <div className="flex flex-wrap gap-1.5">
                {actions.map((a) => (
                    <Button key={a.key} small onClick={() => (a.input ? setOpen(open?.key === a.key ? null : a) : void run(a))}>
                        {icon(a.key)} {a.label}
                    </Button>
                ))}
            </div>
            {open && (
                <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (text.trim()) void run(open, text.trim());
                    }}
                >
                    <input
                        autoFocus
                        value={text}
                        maxLength={2000}
                        onChange={(e) => setText(e.target.value)}
                        placeholder="Ваша відповідь…"
                        aria-label="Ваша відповідь"
                        className="min-w-0 flex-1 rounded-xl bg-ink/5 px-3 py-2 text-sm text-ink ring-1 ring-ink/10 outline-none"
                    />
                    <Button type="submit" tone="primary" disabled={!text.trim()}>
                        <Send size={14} />
                    </Button>
                </form>
            )}
        </div>
    );
}
