import { Lightbulb, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { Button, Card, Input, Loading, StatTile, useAction, useSite } from '@/components/kit';
import { useNav } from '@/lib/nav';

type Role = { id: number; name: string; color: string | null; self_assign: boolean; from_discord: boolean; members: number; mine: boolean };
type Roles = { roles: Role[]; channels: { id: number; name: string; type: string }[]; can_manage: boolean; onboarding: boolean };
type Mini = { id: number; slug: string; name: string };
type Partner = { id: number; community: Mini };
type Partners = { partners: Partner[]; incoming: Partner[]; outgoing: Partner[]; events: { id: number; title: string; starts_at: string; community: Mini }[]; can_manage: boolean };
type Insights = { numbers: Record<string, number>; joins: { day: string; count: number }[]; tips: { key: string; text: string; url: string }[] };

const NUMBERS: [string, string][] = [
    ['members', 'Учасників'],
    ['new_7d', 'Нових за тиждень'],
    ['active_7d', 'Заходили за тиждень'],
    ['messages_7d', 'Повідомлень за тиждень'],
    ['posts_30d', 'Записів за місяць'],
    ['upcoming_events', 'Майбутніх подій'],
];

function Dot({ color }: { color: string | null }) {
    return <span className="inline-block size-2.5 rounded-full" style={{ background: color ?? 'rgba(255,255,255,.4)' }} />;
}

/** Ролі при вступі, статистика з порадами, партнери й перенесення з Discord (група 15C). */
export function CommunityGrowth({ slug }: { slug: string }) {
    const nav = useNav();
    const roles = useSite<Roles>(`/c/${slug}/roles`);
    const partners = useSite<Partners>(`/c/${slug}/partners`);
    const manage = roles.data?.can_manage ?? false;
    const insights = useSite<Insights>(manage ? `/c/${slug}/insights` : null);
    const discord = useSite<{ linked: boolean }>(manage ? `/c/${slug}/discord` : null);
    const { run, busy } = useAction();
    const [pick, setPick] = useState<number[] | null>(null);
    const [name, setName] = useState('');
    const [color, setColor] = useState('#6b8afd');
    const [target, setTarget] = useState('');
    if (!roles.data) return <Loading error={roles.error} />;
    const r = roles.data;
    const self = r.roles.filter((x) => x.self_assign);
    const picking = r.onboarding || pick !== null;
    const chosen = pick ?? r.roles.filter((x) => x.mine).map((x) => x.id);
    const reloadAll = async (): Promise<void> => {
        setPick(null);
        await Promise.all([roles.reload(), partners.reload(), insights.reload()]);
    };
    const save = (ids: number[]): void => void run('PUT', `/c/${slug}/roles/mine`, { role_ids: ids }, undefined, reloadAll);
    const p = partners.data;
    const max = Math.max(1, ...(insights.data?.joins.map((j) => j.count) ?? [1]));

    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Ролі">
                {r.onboarding && (
                    <div className="mb-3 rounded-xl bg-neon-cyan/[0.08] p-3 text-sm">
                        <b>Ласкаво просимо! Оберіть свої ролі</b>
                        <p className="text-white/55">Так інші швидше знайдуть вас, а ви — своїх.</p>
                    </div>
                )}
                <div className="flex flex-wrap gap-2">
                    {(picking ? self : r.roles.filter((x) => x.mine || manage)).map((role) => {
                        const on = picking ? chosen.includes(role.id) : role.mine;
                        return (
                            <button
                                key={role.id}
                                type="button"
                                disabled={!picking}
                                onClick={() => setPick(on ? chosen.filter((x) => x !== role.id) : [...chosen, role.id])}
                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ring-1 ${on ? 'bg-neon-cyan/15 ring-neon-cyan/40' : 'ring-white/10 text-white/60'}`}
                            >
                                <Dot color={role.color} />
                                {role.name}
                            </button>
                        );
                    })}
                </div>
                <div className="mt-3 flex gap-2">
                    {picking ? (
                        <>
                            <Button tone="primary" small disabled={busy} onClick={() => save(chosen)}>
                                Зберегти
                            </Button>
                            {r.onboarding && (
                                <Button small tone="ghost" onClick={() => save([])}>
                                    Пізніше
                                </Button>
                            )}
                        </>
                    ) : (
                        self.length > 0 && (
                            <Button small tone="ghost" onClick={() => setPick(chosen)}>
                                Змінити свої ролі
                            </Button>
                        )
                    )}
                </div>
                {manage && (
                    <div className="mt-4 space-y-2 border-t border-white/[0.07] pt-3">
                        {r.roles.map((role) => (
                            <div key={role.id} className="flex items-center gap-2 text-sm">
                                <Dot color={role.color} />
                                <span className="flex-1">
                                    {role.name}{' '}
                                    <span className="text-xs text-white/40">
                                        {role.members} · {role.self_assign ? 'на вибір' : 'видає керівник'}
                                        {role.from_discord ? ' · Discord' : ''}
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    title="Видалити роль"
                                    onClick={() => void run('DELETE', `/c/${slug}/roles/${role.id}`, undefined, 'Роль видалено.', reloadAll)}
                                    className="text-white/40 hover:text-rose-300"
                                >
                                    <Trash2 size={15} />
                                </button>
                            </div>
                        ))}
                        <div className="flex gap-2">
                            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-10 rounded-lg bg-transparent" title="Колір" />
                            <Input value={name} maxLength={40} placeholder="Нова роль" onChange={(e) => setName(e.target.value)} />
                            <Button
                                tone="primary"
                                disabled={busy || name.trim().length < 2}
                                onClick={() => void run('POST', `/c/${slug}/roles`, { name, color, self_assign: true }, 'Роль додано.', async () => (setName(''), await reloadAll()))}
                            >
                                Додати
                            </Button>
                        </div>
                        {discord.data && (
                            <Button disabled={busy || !discord.data.linked} onClick={() => void run('POST', `/c/${slug}/discord/import`, {}, undefined, reloadAll)}>
                                <Upload size={15} /> {discord.data.linked ? 'Перенести сервер Discord' : 'Підключіть бота Discord, щоб перенести сервер'}
                            </Button>
                        )}
                    </div>
                )}
            </Card>

            {insights.data && (
                <Card title="Статистика спільноти">
                    <div className="grid grid-cols-3 gap-2">
                        {NUMBERS.map(([key, label]) => (
                            <StatTile key={key} label={label} value={insights.data?.numbers[key] ?? 0} />
                        ))}
                    </div>
                    <p className="mt-3 mb-1 text-xs text-white/45">Вступили за 14 днів</p>
                    <div className="flex h-14 items-end gap-1">
                        {insights.data.joins.map((j) => (
                            <div
                                key={j.day}
                                title={`${j.day}: ${j.count}`}
                                className="flex-1 rounded-t bg-neon-cyan"
                                style={{ height: `${Math.max(6, (j.count / max) * 100)}%`, opacity: j.count ? 1 : 0.25 }}
                            />
                        ))}
                    </div>
                    <ul className="mt-3 space-y-1.5 text-sm">
                        {insights.data.tips.map((t) => (
                            <li key={t.key} className="flex gap-2">
                                <Lightbulb size={15} className="mt-0.5 shrink-0 text-amber-300" />
                                {t.text}
                            </li>
                        ))}
                    </ul>
                </Card>
            )}

            {p && (p.partners.length > 0 || p.can_manage) && (
                <Card title="Партнери">
                    {p.incoming.map((x) => (
                        <div key={x.id} className="mb-2 flex items-center gap-2 rounded-xl bg-neon-cyan/[0.08] p-2 text-sm">
                            <span className="flex-1">
                                Пропонує партнерство: <b>{x.community.name}</b>
                            </span>
                            <Button small tone="primary" onClick={() => void run('POST', `/c/${slug}/partners/${x.id}/accept`, {}, undefined, reloadAll)}>
                                Прийняти
                            </Button>
                            <Button small tone="ghost" onClick={() => void run('DELETE', `/c/${slug}/partners/${x.id}`, undefined, undefined, reloadAll)}>
                                Відхилити
                            </Button>
                        </div>
                    ))}
                    {p.partners.map((x) => (
                        <div key={x.id} className="flex items-center gap-2 py-1 text-sm">
                            <button type="button" className="flex-1 text-left font-medium hover:underline" onClick={() => nav.go(`/c/${x.community.slug}`)}>
                                {x.community.name}
                            </button>
                            {p.can_manage && (
                                <button
                                    type="button"
                                    title="Розірвати партнерство"
                                    onClick={() => void run('DELETE', `/c/${slug}/partners/${x.id}`, undefined, undefined, reloadAll)}
                                    className="text-white/40 hover:text-rose-300"
                                >
                                    <Trash2 size={15} />
                                </button>
                            )}
                        </div>
                    ))}
                    {p.outgoing.map((x) => (
                        <p key={x.id} className="text-xs text-white/45">
                            Чекаємо відповіді: {x.community.name}
                        </p>
                    ))}
                    {p.events.length > 0 && (
                        <div className="mt-3 space-y-1 border-t border-white/[0.07] pt-2">
                            <p className="text-xs text-white/45">Анонси партнерів</p>
                            {p.events.map((e) => (
                                <button key={e.id} type="button" onClick={() => nav.go(`/c/${e.community.slug}`)} className="block w-full rounded-lg px-2 py-1 text-left hover:bg-white/[0.05]">
                                    <span className="text-sm">{e.title}</span>
                                    <span className="block text-xs text-white/45">
                                        {e.community.name} · {new Date(e.starts_at).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                    {p.can_manage && (
                        <div className="mt-3 flex gap-2">
                            <Input value={target} placeholder="Посилання чи адреса спільноти" onChange={(e) => setTarget(e.target.value)} />
                            <Button
                                tone="primary"
                                disabled={busy || !target.trim()}
                                onClick={() => void run('POST', `/c/${slug}/partners`, { slug: target }, undefined, async () => (setTarget(''), await reloadAll()))}
                            >
                                Запросити
                            </Button>
                        </div>
                    )}
                </Card>
            )}
        </div>
    );
}

/** Сезон запрошень: таблиця місяця й призери минулого. */
export function CommunitySeason() {
    const nav = useNav();
    const page = useSite<{ board: { community: Mini; count: number; rank: number }[]; winners: { community: Mini; count: number; rank: number }[] }>('/community-season');
    if (!page.data) return <Loading error={page.error} />;
    const row = (x: { community: Mini; count: number; rank: number }): React.ReactNode => (
        <button key={x.community.id} type="button" onClick={() => nav.go(`/c/${x.community.slug}`)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.05]">
            <span className="w-6 text-center font-bold">{x.rank}</span>
            <span className="flex-1">{x.community.name}</span>
            <span className="text-sm font-semibold text-emerald-300">+{x.count}</span>
        </button>
    );
    return (
        <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Цей місяць">
                {page.data.board.length ? page.data.board.map(row) : <p className="text-sm text-white/45">Поки порожньо — запрошуйте друзів, активні новачки потрапляють у таблицю.</p>}
            </Card>
            {page.data.winners.length > 0 && <Card title="🏆 Призери минулого місяця">{page.data.winners.map(row)}</Card>}
        </div>
    );
}
