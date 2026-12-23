import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    BellRing,
    CalendarDays,
    ClipboardCheck,
    ShieldBan,
    UserPlus,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/gc/widget';
import { UserAvatar } from '@/components/gc/user-avatar';
import { LeadershipCard } from '@/components/leader/leadership-card';
import type { LeadershipState } from '@/components/leader/leadership-card';
import { clockTime, formatDate, timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { thumb } from '@/lib/thumb';
import { cn } from '@/lib/utils';
import type { UserCard } from '@/types';

type Group = {
    kind: 'family' | 'clan' | 'community';
    id: number;
    name: string;
    href: string;
    members_href: string;
    image: string | null;
    members_count: number;
    is_leader: boolean;
    leadership: LeadershipState | null;
    requests: {
        user: UserCard;
        nickname: string | null;
        note: string | null;
        at: string | null;
        answers: { question: string; answer: string }[];
    }[];
    requests_total: number;
    queue: { key: string; count: number; href: string }[];
    events: { id: number; title: string; starts_at: string; href: string }[];
    away: { user: UserCard; days: number | null }[];
    away_total: number;
    blocked: UserCard[] | null;
    waiting: number;
};

const primary =
    'btn-glow inline-flex h-9 items-center justify-center rounded-xl px-3.5 text-sm font-semibold disabled:opacity-50';
const quiet =
    'inline-flex h-9 items-center justify-center rounded-xl bg-white/[0.08] px-3.5 text-sm font-medium text-white/85 transition hover:bg-white/[0.12] hover:text-white disabled:opacity-50';

/** Панель лідера: заявки, перевірка, події й неактивні — для кожної своєї групи на одному екрані. */
export default function LeaderDesk({ groups }: { groups: Group[] }) {
    const [chosen, setChosen] = useState<string | null>(null);
    const key = (g: Group) => `${g.kind}-${g.id}`;
    const group = groups.find((g) => key(g) === chosen) ?? groups[0];

    return (
        <>
            <Head title={tr('Панель лідера')} />
            <div className="mx-auto w-full max-w-5xl space-y-4">
                <h1 className="font-display text-2xl font-bold text-white">
                    {tr('Панель лідера')}
                </h1>
                {!group ? (
                    <EmptyState
                        icon={UsersRound}
                        title={tr('Ви ще нічим не керуєте')}
                        text={tr(
                            'Створіть сім’ю, клан чи спільноту — і тут з’являться заявки, події та справи.',
                        )}
                    />
                ) : (
                    <>
                        {groups.length > 1 && (
                            <div
                                role="group"
                                aria-label={tr('Чим керуєте')}
                                className="flex gap-2 overflow-x-auto pb-1"
                            >
                                {groups.map((g) => (
                                    <button
                                        key={key(g)}
                                        type="button"
                                        aria-pressed={g === group}
                                        onClick={() => setChosen(key(g))}
                                        className={cn(
                                            'inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium transition',
                                            g === group
                                                ? 'bg-white/[0.14] text-white'
                                                : 'bg-white/[0.05] text-white/65 hover:text-white',
                                        )}
                                    >
                                        <Picture group={g} small />
                                        <span className="max-w-44 truncate">
                                            {g.name}
                                        </span>
                                        {g.waiting > 0 && (
                                            <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-white tabular-nums">
                                                {g.waiting}
                                            </span>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}
                        <Desk key={key(group)} group={group} />
                    </>
                )}
            </div>
        </>
    );
}

function Desk({ group }: { group: Group }) {
    const base = `/leader/${group.kind}/${group.id}`;
    const answer = (user: UserCard, accept: boolean) =>
        router.post(
            `${base}/people/${user.id}`,
            { accept },
            { preserveScroll: true },
        );
    const waiting = group.queue.filter((q) => q.count > 0);

    return (
        <>
            <div className="gc-solid flex items-center gap-3 rounded-2xl p-3.5">
                <Picture group={group} />
                <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-lg font-semibold text-white">
                        {group.name}
                    </h2>
                    <p className="text-sm text-white/55">
                        {tr('{n} учасників', { n: group.members_count })}
                    </p>
                </div>
                <Link href={group.href} className={quiet}>
                    {tr('Відкрити')}
                </Link>
            </div>
            <LeadershipCard
                state={group.leadership}
                className=""
                link={false}
            />

            <div className="columns-1 gap-4 space-y-4 lg:columns-2 [&>*]:break-inside-avoid">
                <Block
                    icon={UserPlus}
                    title={tr('Заявки')}
                    count={group.requests_total}
                    href={group.members_href}
                    empty={tr('Нових заявок немає')}
                >
                    {group.requests.map((r) => (
                        <li key={r.user.id} className="py-2.5">
                            <div className="flex flex-wrap items-center gap-3">
                                <UserAvatar user={r.user} size="sm" />
                                <div className="min-w-[60%] flex-1 sm:min-w-0">
                                    <Link
                                        href={`/u/${r.user.username}`}
                                        className="block truncate text-sm font-medium text-white hover:underline"
                                    >
                                        {r.nickname ?? r.user.name}
                                    </Link>
                                    {r.at && (
                                        <span className="text-xs text-white/45">
                                            {timeAgo(r.at)}
                                        </span>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    className={primary}
                                    onClick={() => answer(r.user, true)}
                                >
                                    {tr('Прийняти')}
                                </button>
                                <button
                                    type="button"
                                    className={quiet}
                                    onClick={() => answer(r.user, false)}
                                >
                                    {tr('Відхилити')}
                                </button>
                            </div>
                            {(r.note || r.answers.length > 0) && (
                                <div className="mt-2 space-y-1 rounded-xl bg-white/[0.04] p-2.5 text-sm break-words text-white/75">
                                    {r.note && <p>{r.note}</p>}
                                    {r.answers.map((a) => (
                                        <p key={a.question}>
                                            <span className="text-white/45">
                                                {a.question}
                                            </span>{' '}
                                            {a.answer}
                                        </p>
                                    ))}
                                </div>
                            )}
                        </li>
                    ))}
                </Block>

                <Block
                    icon={ClipboardCheck}
                    title={tr('Чекає перевірки')}
                    count={waiting.reduce((sum, q) => sum + q.count, 0)}
                    empty={tr('Усе перевірено')}
                >
                    {waiting.map((q) => (
                        <li
                            key={q.key}
                            className="flex items-center gap-3 py-2.5 text-sm text-white"
                        >
                            <b className="min-w-8 font-display text-lg tabular-nums">
                                {q.count}
                            </b>
                            <span className="flex-1">{queueLabel(q.key)}</span>
                            <Link href={q.href} className={quiet}>
                                {tr('Перевірити')}
                            </Link>
                        </li>
                    ))}
                </Block>

                <Block
                    icon={CalendarDays}
                    title={tr('Найближчі події')}
                    empty={tr('Подій не заплановано')}
                >
                    {group.events.map((e) => (
                        <li key={e.id}>
                            <Link
                                href={e.href}
                                className="flex min-h-11 items-center gap-3 py-2 text-sm text-white hover:underline"
                            >
                                <span className="min-w-0 flex-1 truncate">
                                    {e.title}
                                </span>
                                <span className="shrink-0 text-xs text-white/55">
                                    {formatDate(e.starts_at, false)},{' '}
                                    {clockTime(e.starts_at)}
                                </span>
                            </Link>
                        </li>
                    ))}
                </Block>

                <Block
                    icon={BellRing}
                    title={tr('Давно не заходили')}
                    count={group.away_total}
                    href={group.members_href}
                    empty={tr('Усі на зв’язку')}
                >
                    {group.away.map((a) => (
                        <li
                            key={a.user.id}
                            className="flex items-center gap-3 py-2.5"
                        >
                            <UserAvatar user={a.user} size="sm" />
                            <div className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-white">
                                    {a.user.name}
                                </span>
                                <span className="text-xs text-white/45">
                                    {a.days === null
                                        ? tr('ще не заходить на сайт')
                                        : tr('{n} дн. без входу', {
                                              n: a.days,
                                          })}
                                </span>
                            </div>
                            <button
                                type="button"
                                className={quiet}
                                onClick={() =>
                                    router.post(
                                        `${base}/people/${a.user.id}/nudge`,
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                {tr('Нагадати')}
                            </button>
                        </li>
                    ))}
                </Block>

                {group.blocked && (
                    <Blacklist base={base} people={group.blocked} />
                )}
            </div>
        </>
    );
}

const queueLabel = (key: string): string =>
    ({
        reports: tr('Звіти учасників'),
        cashouts: tr('Запити на виплату'),
        contributions: tr('Внески в скарбницю'),
        posts: tr('Записи на перевірку'),
    })[key] ?? key;

function Picture({ group, small = false }: { group: Group; small?: boolean }) {
    return (
        <span
            className={cn(
                'grid shrink-0 place-items-center overflow-hidden rounded-xl bg-white/[0.08] font-semibold text-white/70',
                small ? 'size-7 text-xs' : 'size-12 text-lg',
            )}
        >
            {group.image ? (
                <img
                    src={thumb(group.image, 160)}
                    alt=""
                    className="size-full object-cover"
                />
            ) : (
                group.name.replace(/^\[/, '').slice(0, 1)
            )}
        </span>
    );
}

function Block({
    icon: Icon,
    title,
    count,
    href,
    empty,
    children,
}: {
    icon: LucideIcon;
    title: string;
    count?: number;
    href?: string;
    empty: string;
    children: ReactNode[];
}) {
    return (
        <section className="gc-solid rounded-2xl p-4">
            <div className="flex items-center gap-2">
                <Icon className="size-4 text-white/60" />
                <h3 className="font-display text-base font-semibold text-white">
                    {title}
                </h3>
                {!!count && (
                    <span className="text-sm text-white/50 tabular-nums">
                        {count}
                    </span>
                )}
                {href && !!count && count > children.length && (
                    <Link
                        href={href}
                        className="ml-auto text-sm text-sky-400 hover:underline"
                    >
                        {tr('Усі')}
                    </Link>
                )}
            </div>
            {children.length > 0 ? (
                <ul className="mt-1">{children}</ul>
            ) : (
                <p className="mt-2 text-sm text-white/45">{empty}</p>
            )}
        </section>
    );
}

function Blacklist({ base, people }: { base: string; people: UserCard[] }) {
    const id = useId();
    const form = useForm({ username: '' });

    return (
        <section className="gc-solid rounded-2xl p-4">
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-white">
                <ShieldBan className="size-4 text-white/60" />
                {tr('Чорний список')}
            </h3>
            <form
                className="mt-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    form.post(`${base}/blocks`, {
                        preserveScroll: true,
                        onSuccess: () => form.reset(),
                    });
                }}
            >
                <label htmlFor={id} className="text-xs text-white/55">
                    {tr('Нік людини, яку більше не приймати')}
                </label>
                <div className="mt-1 flex gap-2">
                    <input
                        id={id}
                        value={form.data.username}
                        maxLength={32}
                        autoCapitalize="none"
                        onChange={(e) =>
                            form.setData(
                                'username',
                                e.target.value.trim().replace(/^@/, ''),
                            )
                        }
                        className="input-glass h-10 min-w-0 flex-1 rounded-xl px-3 text-sm text-white"
                    />
                    <button
                        type="submit"
                        disabled={form.processing || form.data.username === ''}
                        className={cn(quiet, 'h-10')}
                    >
                        {tr('Додати')}
                    </button>
                </div>
                {form.errors.username && (
                    <p className="mt-1 text-xs text-red-400">
                        {form.errors.username}
                    </p>
                )}
            </form>
            <ul className="mt-1">
                {people.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-2">
                        <UserAvatar user={p} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm text-white">
                            {p.name}
                        </span>
                        <button
                            type="button"
                            className={quiet}
                            onClick={() =>
                                router.delete(`${base}/blocks/${p.id}`, {
                                    preserveScroll: true,
                                })
                            }
                        >
                            {tr('Прибрати')}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}
