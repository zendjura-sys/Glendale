import { Compass, Hash, Megaphone, MessageCircle, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { Loading, PageHeader, useSite } from '@/components/kit';
import { Avatar } from '@/components/ui';
import { useNav } from '@/lib/nav';

type RailItem = { key: string; kind: string; id: number; name: string; avatar_url: string | null; unread: number; href: string };
type Room = { type: 'text' | 'announcement' | 'voice'; id: number | null; name: string; topic?: string | null; unread?: number; people?: { name: string }[]; href?: string };
type Space = RailItem & { categories: { name: string; rooms: Room[] }[] };
type Conversation = { id: number; title: string; avatar_url: string | null; unread: number; last_message?: { body?: string | null; preview?: string | null } | null };

const ROOM_ICONS = { text: Hash, announcement: Megaphone, voice: Volume2 } as const;

/** Хаб: рейка сімей, кланів, гільдій і спільнот; праворуч — кімнати простору або особисті чати. */
export function HubPage({ initial }: { initial?: string | null }) {
    const data = useSite<{ rail: RailItem[]; conversations: Conversation[]; requests?: Conversation[] }>('/hub/data');
    const [space, setSpace] = useState<string | null>(initial ?? null);
    const nav = useNav();
    if (!data.data) return <Loading id="hub.HubPage" like="hub" error={data.error} />;
    const rail = data.data.rail;
    return (
        <div className="space-y-4">
            <PageHeader title="Хаб" subtitle="Сім’ї, клани, гільдії й спільноти — кімнати та особисті чати в одному місці" />
            <div className="flex min-h-[60vh] overflow-hidden rounded-2xl bg-white/[0.03] ring-1 ring-white/10">
                <nav aria-label="Простори" className="flex w-[72px] shrink-0 flex-col items-center gap-2 border-r border-white/5 py-3">
                    <RailButton label="Особисті повідомлення" active={space === null} onClick={() => setSpace(null)}>
                        <MessageCircle size={20} />
                    </RailButton>
                    <span className="h-px w-8 bg-white/10" />
                    {rail.map((s) => (
                        <RailButton key={s.key} label={s.name} active={space === s.key} unread={s.unread} onClick={() => setSpace(s.key)}>
                            <Avatar user={{ name: s.name, avatar_url: s.avatar_url }} size={46} />
                        </RailButton>
                    ))}
                    <RailButton label="Знайти спільноту" active={false} onClick={() => nav.go('/communities')}>
                        <Compass size={20} className="text-gc-accent" />
                    </RailButton>
                </nav>
                <div className="min-w-0 flex-1 p-4">{space === null ? <><Direct title="Особисті повідомлення" conversations={data.data.conversations} />{!!data.data.requests?.length && <Direct title="Запити на листування" conversations={data.data.requests} />}</> : <SpaceRooms key={space} space={space} />}</div>
            </div>
        </div>
    );
}

function RailButton({ label, active, unread = 0, onClick, children }: { label: string; active: boolean; unread?: number; onClick: () => void; children: React.ReactNode }) {
    return (
        <div className="relative flex w-full justify-center">
            <span className={`absolute top-1/2 left-0 w-1 -translate-y-1/2 rounded-r bg-white transition-all ${active ? 'h-8' : 'h-0'}`} />
            <button type="button" title={label} aria-label={label} aria-pressed={active} onClick={onClick} className={`no-drag relative grid h-[46px] w-[46px] place-items-center overflow-hidden transition-all ${active ? 'rounded-2xl bg-gc-accent/80' : 'rounded-full bg-white/[0.06] hover:rounded-2xl'}`}>
                {children}
            </button>
            {unread > 0 && <span className="absolute right-2 bottom-0 rounded-full bg-[#f0734a] px-1 text-[11px] font-bold">{unread > 99 ? '99+' : unread}</span>}
        </div>
    );
}

function Direct({ title, conversations }: { title: string; conversations: Conversation[] }) {
    const nav = useNav();
    return (
        <section className="mb-5">
            <h2 className="mb-2 text-[13px] font-bold text-white/65">{title}</h2>
            {conversations.length === 0 && <p className="text-sm text-white/65">Ще немає чатів.</p>}
            <ul className="space-y-0.5">
                {conversations.map((c) => (
                    <li key={c.id}>
                        <button type="button" onClick={() => nav.go(`/messages/${c.id}`)} className="no-drag flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left hover:bg-white/5">
                            <Avatar user={{ name: c.title, avatar_url: c.avatar_url }} size={34} />
                            <span className="min-w-0 flex-1">
                                <span className={`block truncate text-sm ${c.unread ? 'font-bold' : 'font-medium'}`}>{c.title}</span>
                                <span data-private className="block truncate text-xs text-white/65">{c.last_message?.body ?? c.last_message?.preview ?? ''}</span>
                            </span>
                            {c.unread > 0 && <span className="rounded-full bg-gc-action px-1.5 text-[11px] font-bold">{c.unread}</span>}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function SpaceRooms({ space }: { space: string }) {
    const page = useSite<{ space: Space }>(`/hub/spaces/${space}`);
    const nav = useNav();
    if (!page.data) return <Loading id="hub.SpaceRooms" like="rooms" error={page.error} />;
    const tree = page.data.space;
    return (
        <section className="space-y-4">
            <button type="button" onClick={() => nav.go(tree.href)} className="no-drag text-left text-lg font-bold hover:underline">
                {tree.name}
            </button>
            {tree.categories.map((category) => (
                <div key={category.name}>
                    <h2 className="mb-1 text-[13px] font-bold text-white/65">{category.name}</h2>
                    <ul className="space-y-0.5">
                        {category.rooms.map((room) => {
                            const Icon = ROOM_ICONS[room.type] ?? Hash;
                            const open = (): void => {
                                if (room.type === 'voice') nav.go(room.href ?? tree.href);
                                else if (room.id) nav.go(`/messages/${room.id}`);
                            };
                            const hint = room.type === 'voice' ? (room.people ?? []).map((p) => p.name).join(', ') : room.topic;
                            return (
                                <li key={`${room.type}${room.id ?? room.name}`}>
                                    <button type="button" onClick={open} className="no-drag flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-white/5">
                                        <Icon size={16} className="shrink-0 text-white/65" />
                                        <span className="min-w-0 flex-1">
                                            <span className={`block truncate text-sm ${room.unread ? 'font-bold' : ''}`}>{room.name}</span>
                                            {hint && <span className="block truncate text-xs text-white/65">{hint}</span>}
                                        </span>
                                        {!!room.unread && <span className="rounded-full bg-gc-action px-1.5 text-[11px] font-bold">{room.unread}</span>}
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ))}
        </section>
    );
}
