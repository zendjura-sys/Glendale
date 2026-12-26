import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    CalendarDays,
    ChevronRight,
    CircleCheck,
    ClipboardCheck,
    Inbox,
    Moon,
    ShieldBan,
    UserPlus,
    UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/gc/widget';
import { UserAvatar } from '@/components/gc/user-avatar';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { LeadershipCard } from '@/components/leader/leadership-card';
import type { LeadershipState } from '@/components/leader/leadership-card';
import { clockTime, formatDate, timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { motionOr, SNAP } from '@/lib/motion';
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
    const reduce = useReducedMotion();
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
                                className="gc-solid flex max-w-full [scrollbar-width:none] gap-1 overflow-x-auto rounded-2xl p-1 sm:w-fit"
                            >
                                {groups.map((g) => (
                                    <button
                                        key={key(g)}
                                        type="button"
                                        aria-pressed={g === group}
                                        onClick={(e) => {
                                            setChosen(key(g));
                                            e.currentTarget.scrollIntoView({
                                                behavior: reduce
                                                    ? 'auto'
                                                    : 'smooth',
                                                block: 'nearest',
                                                inline: 'center',
                                            });
                                        }}
                                        className={cn(
                                            'relative inline-flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium transition-colors',
                                            g === group
                                                ? 'text-white'
                                                : 'text-white/65 hover:text-white',
                                        )}
                                    >
                                        {g === group && (
                                            <m.span
                                                layoutId="leader-group-pill"
                                                transition={motionOr(
                                                    reduce,
                                                    SNAP,
                                                )}
                                                className="absolute inset-0 rounded-xl bg-white/[0.14]"
                                            />
                                        )}
                                        <span className="relative inline-flex items-center gap-2">
                                            <Picture group={g} small />
                                            <span className="max-w-44 truncate">
                                                {g.name}
                                            </span>
                                            {g.waiting > 0 && (
                                                <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-white tabular-nums">
                                                    {g.waiting}
                                                </span>
                                            )}
                                        </span>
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
    const reduce = useReducedMotion();
    const [blacklist, setBlacklist] = useState(false);
    const waiting = group.queue.filter((q) => q.count > 0);
    const asks = group.requests_total;
    const checks = waiting.reduce((sum, q) => sum + q.count, 0);
    const tasks = asks + checks;

    return (
        <>
            <section className="gc-solid rounded-2xl p-4">
                <Link
                    href={group.href}
                    className="group flex items-center gap-3 rounded-xl"
                >
                    <Picture group={group} />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-display text-lg font-semibold text-white group-hover:underline">
                            {group.name}
                        </span>
                        <span className="block text-sm text-white/55">
                            {tr('{n} учасників', { n: group.members_count })}
                        </span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-white/45" />
                </Link>
                <div className="mt-4 grid grid-cols-4 gap-1.5 sm:gap-2.5">
                    {(
                        [
                            ['requests', UserPlus, tr('Заявки'), asks, true],
                            [
                                'queue',
                                ClipboardCheck,
                                tr('Перевірка'),
                                checks,
                                true,
                            ],
                            [
                                'events',
                                CalendarDays,
                                tr('Події'),
                                group.events.length,
                                false,
                            ],
                            [
                                'away',
                                Moon,
                                tr('Сплять'),
                                group.away_total,
                                false,
                            ],
                        ] as const
                    ).map(([id, Icon, label, value, hot]) => (
                        <button
                            key={id}
                            type="button"
                            disabled={value === 0}
                            onClick={() =>
                                document
                                    .getElementById(`leader-${id}`)
                                    ?.scrollIntoView({
                                        behavior: reduce ? 'auto' : 'smooth',
                                        block: 'center',
                                    })
                            }
                            className={cn(
                                'gc-solid-2 flex min-w-0 flex-col items-center gap-0.5 rounded-xl px-1 py-3 transition disabled:cursor-default sm:flex-row sm:gap-2.5 sm:px-4',
                                value > 0 && 'hover:bg-white/[0.12]',
                            )}
                        >
                            <Icon className="size-4 shrink-0 text-white/55" />
                            <span
                                className={cn(
                                    'font-display text-xl font-bold tabular-nums',
                                    value === 0
                                        ? 'text-white/45'
                                        : hot
                                          ? 'text-amber-300'
                                          : 'text-white',
                                )}
                            >
                                {value}
                            </span>
                            <span className="max-w-full truncate text-xs text-white/60 sm:text-sm">
                                {label}
                            </span>
                        </button>
                    ))}
                </div>
                <p className="mt-3 flex items-center gap-2 text-sm text-white/75">
                    {tasks === 0 ? (
                        <CircleCheck className="size-4 shrink-0 text-emerald-400" />
                    ) : (
                        <Inbox className="size-4 shrink-0 text-amber-300" />
                    )}
                    {tasks === 0
                        ? tr('Усе зроблено, нових справ немає')
                        : tr('Чекає вашого рішення: {n}', { n: tasks })}
                </p>
            </section>
            <LeadershipCard
                state={group.leadership}
                className=""
                link={false}
            />

            <div className="columns-1 gap-4 space-y-4 lg:columns-2 [&>*]:break-inside-avoid">
                <Block
                    id="leader-requests"
                    icon={UserPlus}
                    title={tr('Заявки')}
                    count={group.requests_total}
                    href={group.members_href}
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
                    id="leader-queue"
                    icon={ClipboardCheck}
                    title={tr('Чекає перевірки')}
                    count={checks}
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
                    id="leader-events"
                    icon={CalendarDays}
                    title={tr('Найближчі події')}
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
                    id="leader-away"
                    icon={Moon}
                    title={tr('Давно не заходили')}
                    count={group.away_total}
                    href={group.members_href}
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
            </div>

            <nav
                aria-label={tr('Керування')}
                className="gc-solid divide-y divide-(--gc-hairline) rounded-2xl"
            >
                <Link
                    href={group.members_href}
                    className="flex min-h-13 items-center gap-3 px-4 text-sm font-medium text-white hover:underline"
                >
                    <UsersRound className="size-4 text-white/60" />
                    <span className="flex-1">{tr('Учасники')}</span>
                    <ChevronRight className="size-4 text-white/45" />
                </Link>
                {group.blocked && (
                    <button
                        type="button"
                        onClick={() => setBlacklist(true)}
                        className="flex min-h-13 w-full items-center gap-3 px-4 text-left text-sm font-medium text-white hover:underline"
                    >
                        <ShieldBan className="size-4 text-white/60" />
                        <span className="flex-1">{tr('Чорний список')}</span>
                        <span className="text-white/50 tabular-nums">
                            {group.blocked.length}
                        </span>
                        <ChevronRight className="size-4 text-white/45" />
                    </button>
                )}
            </nav>
            {group.blocked && (
                <Dialog open={blacklist} onOpenChange={setBlacklist}>
                    <DialogContent>
                        <DialogTitle>{tr('Чорний список')}</DialogTitle>
                        <DialogDescription>
                            {group.blocked.length === 0
                                ? tr('Порожньо: приймати можна всіх')
                                : tr('Ці люди не зможуть вступити.')}
                        </DialogDescription>
                        <Blacklist base={base} people={group.blocked} />
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}

const queueLabel = (key: string): string =>
    ({
        reports: tr('Звіти учасників'),
        cashouts: tr('Запити на виплату'),
        tasks: tr('Прострочені справи'),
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
    id,
    icon: Icon,
    title,
    count,
    href,
    children,
}: {
    id: string;
    icon: LucideIcon;
    title: string;
    count?: number;
    href?: string;
    children: ReactNode[];
}) {
    // Порожніх карток не показуємо: нуль видно в підсумку вгорі.
    if (children.length === 0) return null;
    return (
        <section id={id} className="gc-solid scroll-mt-24 rounded-2xl p-4">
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
            <ul className="mt-1 divide-y divide-(--gc-hairline)">{children}</ul>
        </section>
    );
}

function Blacklist({ base, people }: { base: string; people: UserCard[] }) {
    const id = useId();
    const form = useForm({ username: '' });

    return (
        <div>
            <form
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
        </div>
    );
}
