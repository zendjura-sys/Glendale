import { Link } from '@inertiajs/react';
import {
    BarChart3,
    Handshake,
    KeyRound,
    Lightbulb,
    Plus,
    Tags,
    Trash2,
    ChevronDown,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Widget } from '@/components/gc/widget';
import { api } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Role = {
    id: number;
    name: string;
    color: string | null;
    self_assign: boolean;
    mentionable: boolean;
    from_discord: boolean;
    members: number;
    mine: boolean;
    permissions: string[];
};
type RolePermission = {
    key: string;
    label: string;
    grantable: boolean;
};
type RolesPayload = {
    roles: Role[];
    channels: {
        id: number;
        name: string;
        type: string;
        topic: string | null;
    }[];
    can_manage: boolean;
    onboarding: boolean;
    permissions: RolePermission[];
};
type CommunityCard = {
    id: number;
    slug: string;
    name: string;
    avatar_url: string | null;
};
type PartnerCard = {
    id: number;
    community: CommunityCard;
    since: string | null;
};
type PartnersPayload = {
    partners: PartnerCard[];
    incoming: PartnerCard[];
    outgoing: PartnerCard[];
    events: {
        id: number;
        title: string;
        starts_at: string;
        kind: string;
        community: { slug: string; name: string };
    }[];
    can_manage: boolean;
};
type Insights = {
    numbers: Record<string, number>;
    joins: { day: string; count: number }[];
    tips: { key: string; text: string; url: string }[];
};

const fail = (e: unknown) => {
    toast.error(
        e instanceof Error ? e.message : tr('Не вдалося. Спробуйте ще раз.'),
    );
};

function RoleChip({
    role,
    active,
    onClick,
}: {
    role: Role;
    active: boolean;
    onClick?: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={!onClick}
            aria-pressed={active}
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition',
                active
                    ? 'border-[var(--gc-accent)] bg-[var(--gc-accent)]/15 text-[var(--gc-text)]'
                    : 'border-[var(--gc-hairline)] text-[var(--gc-text-2)] hover:bg-[var(--gc-hover)]',
            )}
        >
            <span
                className="size-2.5 rounded-full"
                style={{ background: role.color ?? 'var(--gc-text-2)' }}
            />
            {role.name}
        </button>
    );
}

/** Ролі спільноти: вибір при вступі (онбординг), свої ролі й керування. */
export function CommunityRoles({ slug }: { slug: string }) {
    const [data, setData] = useState<RolesPayload | null>(null);
    const [pick, setPick] = useState<number[]>([]);
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState('');
    const [color, setColor] = useState('#6b8afd');
    const [rightsOf, setRightsOf] = useState<number | null>(null);

    const load = useCallback(() => {
        void api<RolesPayload>('GET', `/c/${slug}/roles`)
            .then((d) => {
                setData(d);
                setPick(d.roles.filter((r) => r.mine).map((r) => r.id));
            })
            .catch(() => undefined);
    }, [slug]);
    useEffect(load, [load]);

    if (!data) return null;
    const selfRoles = data.roles.filter((r) => r.self_assign);
    if (data.roles.length === 0 && !data.can_manage) return null;
    const picking = data.onboarding || editing;

    const save = (ids: number[]) => {
        api<{ message: string }>('PUT', `/c/${slug}/roles/mine`, {
            role_ids: ids,
        })
            .then((r) => {
                toast.success(r.message);
                setEditing(false);
                load();
            })
            .catch(fail);
    };
    const addRole = () => {
        api('POST', `/c/${slug}/roles`, { name, color, self_assign: true })
            .then(() => {
                setName('');
                load();
            })
            .catch(fail);
    };

    const toggleMention = (role: Role) =>
        api<{ message: string }>('PUT', `/c/${slug}/roles/${role.id}`, {
            mentionable: !role.mentionable,
        })
            .then((r) => {
                toast.success(r.message);
                load();
            })
            .catch(fail);

    const toggleRight = (role: Role, key: string) => {
        const next = role.permissions.includes(key)
            ? role.permissions.filter((k) => k !== key)
            : [...role.permissions, key];
        api<{ message: string }>('PUT', `/c/${slug}/roles/${role.id}`, {
            permissions: next,
        })
            .then((r) => {
                toast.success(r.message);
                load();
            })
            .catch(fail);
    };

    return (
        <Widget title={tr('Ролі')} icon={Tags}>
            <div className="space-y-3 px-1">
                {data.onboarding && (
                    <div className="rounded-2xl bg-[var(--gc-accent)]/10 p-3 text-sm text-[var(--gc-text)]">
                        <p className="font-semibold">
                            {tr('Ласкаво просимо! Оберіть свої ролі')}
                        </p>
                        <p className="mt-1 text-[var(--gc-text-2)]">
                            {tr('Так інші швидше знайдуть вас, а ви — своїх.')}
                        </p>
                    </div>
                )}
                <div className="flex flex-wrap gap-2">
                    {(picking
                        ? selfRoles
                        : data.roles.filter((r) => r.mine || data.can_manage)
                    ).map((role) => (
                        <RoleChip
                            key={role.id}
                            role={role}
                            active={
                                picking ? pick.includes(role.id) : role.mine
                            }
                            onClick={
                                picking
                                    ? () =>
                                          setPick((p) =>
                                              p.includes(role.id)
                                                  ? p.filter(
                                                        (x) => x !== role.id,
                                                    )
                                                  : [...p, role.id],
                                          )
                                    : undefined
                            }
                        />
                    ))}
                    {!picking &&
                        !data.roles.some((r) => r.mine) &&
                        !data.can_manage && (
                            <p className="text-sm text-[var(--gc-text-2)]">
                                {tr('Ви ще не обрали ролі.')}
                            </p>
                        )}
                </div>
                {data.onboarding && data.channels.length > 0 && (
                    <div className="text-sm">
                        <p className="mb-1 text-[var(--gc-text-2)]">
                            {tr('Почніть із каналів')}
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {data.channels.slice(0, 6).map((c) => (
                                <Link
                                    key={c.id}
                                    href={`/c/${slug}/channels/${c.id}`}
                                    className="rounded-lg bg-[var(--gc-hover)] px-2 py-1 text-[var(--gc-text)]"
                                >
                                    {c.type === 'voice' ? '🔊 ' : '# '}
                                    {c.name}
                                </Link>
                            ))}
                        </div>
                    </div>
                )}
                <div className="flex gap-2">
                    {picking ? (
                        <>
                            <button
                                type="button"
                                onClick={() => save(pick)}
                                className="rounded-xl bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground"
                            >
                                {tr('Зберегти')}
                            </button>
                            {data.onboarding && (
                                <button
                                    type="button"
                                    onClick={() => save([])}
                                    className="rounded-xl px-3 py-1.5 text-sm text-[var(--gc-text-2)] hover:bg-[var(--gc-hover)]"
                                >
                                    {tr('Пізніше')}
                                </button>
                            )}
                        </>
                    ) : (
                        selfRoles.length > 0 && (
                            <button
                                type="button"
                                onClick={() => setEditing(true)}
                                className="rounded-xl px-3 py-1.5 text-sm text-[var(--gc-accent)] hover:bg-[var(--gc-hover)]"
                            >
                                {tr('Змінити свої ролі')}
                            </button>
                        )
                    )}
                </div>
                {data.can_manage && (
                    <details className="group">
                        <summary className="flex cursor-pointer list-none items-center gap-1 text-sm font-semibold text-[var(--gc-accent)]">
                            {tr('Керувати ролями')}
                            <ChevronDown className="size-4 transition group-open:rotate-180" />
                        </summary>
                        <div className="mt-3 space-y-2">
                            <ul className="space-y-1 text-sm">
                                {data.roles.map((r) => (
                                    <li key={r.id}>
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="size-2.5 rounded-full"
                                                style={{
                                                    background:
                                                        r.color ??
                                                        'var(--gc-text-2)',
                                                }}
                                            />
                                            <span className="flex-1 truncate text-[var(--gc-text)]">
                                                {r.name}
                                                <span className="ml-1 text-xs text-[var(--gc-text-2)]">
                                                    {r.members} ·{' '}
                                                    {r.self_assign
                                                        ? tr('на вибір')
                                                        : tr('видає керівник')}
                                                    {r.permissions.length > 0
                                                        ? ` · ${tr('прав')}: ${r.permissions.length}`
                                                        : ''}
                                                </span>
                                            </span>
                                            <button
                                                type="button"
                                                aria-label={tr('Права ролі')}
                                                aria-expanded={
                                                    rightsOf === r.id
                                                }
                                                onClick={() =>
                                                    setRightsOf((v) =>
                                                        v === r.id
                                                            ? null
                                                            : r.id,
                                                    )
                                                }
                                                className={cn(
                                                    'rounded p-1 hover:text-[var(--gc-text)]',
                                                    rightsOf === r.id
                                                        ? 'text-[var(--gc-accent)]'
                                                        : 'text-[var(--gc-text-2)]',
                                                )}
                                            >
                                                <KeyRound className="size-4" />
                                            </button>
                                            <button
                                                type="button"
                                                aria-label={tr('Видалити роль')}
                                                onClick={() =>
                                                    api(
                                                        'DELETE',
                                                        `/c/${slug}/roles/${r.id}`,
                                                    )
                                                        .then(load)
                                                        .catch(fail)
                                                }
                                                className="rounded p-1 text-[var(--gc-text-2)] hover:text-red-400"
                                            >
                                                <Trash2 className="size-4" />
                                            </button>
                                        </div>
                                        {rightsOf === r.id && (
                                            <div className="mt-2 mb-1 space-y-1 rounded-xl bg-[var(--gc-hover)] p-2">
                                                <label className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5">
                                                    <input
                                                        type="checkbox"
                                                        className="mt-0.5 accent-[var(--gc-accent)]"
                                                        checked={r.mentionable}
                                                        onChange={() =>
                                                            toggleMention(r)
                                                        }
                                                    />
                                                    <span className="text-[var(--gc-text)]">
                                                        {tr(
                                                            'Усі учасники можуть згадувати @роль',
                                                        )}
                                                    </span>
                                                </label>
                                                {data.permissions.map((p) => (
                                                    <label
                                                        key={p.key}
                                                        className={cn(
                                                            'flex items-start gap-2 rounded-lg p-1.5',
                                                            p.grantable
                                                                ? 'cursor-pointer'
                                                                : 'opacity-50',
                                                        )}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            className="mt-0.5 accent-[var(--gc-accent)]"
                                                            checked={r.permissions.includes(
                                                                p.key,
                                                            )}
                                                            disabled={
                                                                !p.grantable
                                                            }
                                                            onChange={() =>
                                                                toggleRight(
                                                                    r,
                                                                    p.key,
                                                                )
                                                            }
                                                        />
                                                        <span className="text-[var(--gc-text)]">
                                                            {tr(p.label)}
                                                        </span>
                                                    </label>
                                                ))}
                                                <p className="px-1.5 text-xs text-[var(--gc-text-2)]">
                                                    {tr(
                                                        'Роль із правами видає лише керівник.',
                                                    )}
                                                </p>
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                            <div className="flex gap-2">
                                <input
                                    type="color"
                                    aria-label={tr('Колір')}
                                    value={color}
                                    onChange={(e) => setColor(e.target.value)}
                                    className="h-10 w-10 shrink-0 cursor-pointer rounded-xl bg-transparent"
                                />
                                <input
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder={tr('Нова роль')}
                                    maxLength={40}
                                    className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 text-sm"
                                />
                                <button
                                    type="button"
                                    disabled={name.trim().length < 2}
                                    onClick={addRole}
                                    aria-label={tr('Додати роль')}
                                    className="rounded-xl bg-primary px-3 text-primary-foreground disabled:opacity-40"
                                >
                                    <Plus className="size-4" />
                                </button>
                            </div>
                        </div>
                    </details>
                )}
            </div>
        </Widget>
    );
}

/** Партнерства: дружні спільноти й їхні найближчі події (взаємні анонси). */
export function CommunityPartners({ slug }: { slug: string }) {
    const [data, setData] = useState<PartnersPayload | null>(null);
    const [target, setTarget] = useState('');
    const load = useCallback(() => {
        void api<PartnersPayload>('GET', `/c/${slug}/partners`)
            .then(setData)
            .catch(() => undefined);
    }, [slug]);
    useEffect(load, [load]);
    if (!data || (data.partners.length === 0 && !data.can_manage)) return null;

    const act = (
        method: 'POST' | 'DELETE',
        url: string,
        body?: Record<string, unknown>,
    ) =>
        api<{ message: string }>(method, url, body)
            .then((r) => {
                toast.success(r.message);
                load();
            })
            .catch(fail);

    return (
        <Widget title={tr('Партнери')} icon={Handshake}>
            <div className="space-y-3 px-1 text-sm">
                {data.incoming.map((p) => (
                    <div
                        key={p.id}
                        className="flex items-center gap-2 rounded-xl bg-[var(--gc-accent)]/10 p-2"
                    >
                        <span className="flex-1 text-[var(--gc-text)]">
                            {tr('Пропонує партнерство:')}{' '}
                            <b>{p.community.name}</b>
                        </span>
                        <button
                            type="button"
                            onClick={() =>
                                act(
                                    'POST',
                                    `/c/${slug}/partners/${p.id}/accept`,
                                )
                            }
                            className="rounded-lg bg-primary px-2 py-1 text-primary-foreground"
                        >
                            {tr('Прийняти')}
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                act('DELETE', `/c/${slug}/partners/${p.id}`)
                            }
                            className="rounded-lg px-2 py-1 text-[var(--gc-text-2)] hover:bg-[var(--gc-hover)]"
                        >
                            {tr('Відхилити')}
                        </button>
                    </div>
                ))}
                {data.partners.map((p) => (
                    <div key={p.id} className="flex items-center gap-2">
                        <Link
                            href={`/c/${p.community.slug}`}
                            className="flex-1 truncate font-medium text-[var(--gc-text)] hover:underline"
                        >
                            {p.community.name}
                        </Link>
                        {data.can_manage && (
                            <button
                                type="button"
                                aria-label={tr('Розірвати партнерство')}
                                onClick={() =>
                                    act('DELETE', `/c/${slug}/partners/${p.id}`)
                                }
                                className="rounded p-1 text-[var(--gc-text-2)] hover:text-red-400"
                            >
                                <Trash2 className="size-4" />
                            </button>
                        )}
                    </div>
                ))}
                {data.outgoing.map((p) => (
                    <p key={p.id} className="text-[var(--gc-text-2)]">
                        {tr('Чекаємо відповіді:')} {p.community.name}
                    </p>
                ))}
                {data.events.length > 0 && (
                    <div className="space-y-1 border-t border-[var(--gc-hairline)] pt-2">
                        <p className="text-xs text-[var(--gc-text-2)]">
                            {tr('Анонси партнерів')}
                        </p>
                        {data.events.map((e) => (
                            <Link
                                key={e.id}
                                href={`/c/${e.community.slug}/calendar`}
                                className="block rounded-lg px-2 py-1 hover:bg-[var(--gc-hover)]"
                            >
                                <span className="text-[var(--gc-text)]">
                                    {e.title}
                                </span>
                                <span className="block text-xs text-[var(--gc-text-2)]">
                                    {e.community.name} ·{' '}
                                    {new Date(e.starts_at).toLocaleString(
                                        LOCALE,
                                        {
                                            day: 'numeric',
                                            month: 'short',
                                            hour: '2-digit',
                                            minute: '2-digit',
                                        },
                                    )}
                                </span>
                            </Link>
                        ))}
                    </div>
                )}
                {data.can_manage && (
                    <div className="flex gap-2">
                        <input
                            value={target}
                            onChange={(e) => setTarget(e.target.value)}
                            placeholder={tr('Посилання чи адреса спільноти')}
                            className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 text-sm"
                        />
                        <button
                            type="button"
                            disabled={target.trim() === ''}
                            onClick={() => {
                                void act('POST', `/c/${slug}/partners`, {
                                    slug: target,
                                }).then(() => setTarget(''));
                            }}
                            className="rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-40"
                        >
                            {tr('Запросити')}
                        </button>
                    </div>
                )}
            </div>
        </Widget>
    );
}

const numbers = (): [string, string][] => [
    ['members', tr('Учасників')],
    ['new_7d', tr('Нових за тиждень')],
    ['active_7d', tr('Заходили за тиждень')],
    ['messages_7d', tr('Повідомлень за тиждень')],
    ['posts_30d', tr('Записів за місяць')],
    ['upcoming_events', tr('Майбутніх подій')],
];

/** Статистика для керівників: числа, приріст за 14 днів і поради. */
export function CommunityInsights({
    slug,
    canManage,
}: {
    slug: string;
    canManage: boolean;
}) {
    const [data, setData] = useState<Insights | null>(null);
    useEffect(() => {
        if (!canManage) return;
        void api<Insights>('GET', `/c/${slug}/insights`)
            .then(setData)
            .catch(() => undefined);
    }, [slug, canManage]);
    if (!data) return null;
    const max = Math.max(1, ...data.joins.map((j) => j.count));

    return (
        <Widget title={tr('Статистика спільноти')} icon={BarChart3}>
            <div className="space-y-3 px-1">
                <div className="grid grid-cols-3 gap-2">
                    {numbers().map(([key, label]) => (
                        <div
                            key={key}
                            className="rounded-xl bg-[var(--gc-hover)] p-2"
                        >
                            <div className="text-lg font-semibold text-[var(--gc-text)] tabular-nums">
                                {data.numbers[key] ?? 0}
                            </div>
                            <div className="text-[11px] leading-tight text-[var(--gc-text-2)]">
                                {label}
                            </div>
                        </div>
                    ))}
                </div>
                <div>
                    <p className="mb-1 text-xs text-[var(--gc-text-2)]">
                        {tr('Вступили за 14 днів')}
                    </p>
                    <div
                        className="flex h-14 items-end gap-1"
                        role="img"
                        aria-label={tr('Вступили за 14 днів')}
                    >
                        {data.joins.map((j) => (
                            <div
                                key={j.day}
                                title={`${j.day}: ${j.count}`}
                                className="flex-1 rounded-t bg-[var(--gc-accent)]"
                                style={{
                                    height: `${Math.max(4, (j.count / max) * 100)}%`,
                                    opacity: j.count ? 1 : 0.25,
                                }}
                            />
                        ))}
                    </div>
                </div>
                {data.tips.length > 0 && (
                    <ul className="space-y-1.5">
                        {data.tips.map((tip) => (
                            <li key={tip.key}>
                                <Link
                                    href={tip.url}
                                    className="flex gap-2 rounded-xl px-2 py-1.5 text-sm text-[var(--gc-text)] hover:bg-[var(--gc-hover)]"
                                >
                                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-400" />
                                    {tip.text}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </Widget>
    );
}
