import { formatText } from '@/components/gc/inline-format';
import { Deferred, Head, Link } from '@inertiajs/react';
import { ActivityHeatmap } from '@/components/admin/activity-heatmap';
import type { HeatmapData } from '@/components/admin/activity-heatmap';
import {
    Activity,
    Ban,
    Blocks,
    CircleCheck,
    CalendarClock,
    FileText,
    Heart,
    MessageSquare,
    Server,
    UserPlus,
    UsersRound,
    Wifi,
} from 'lucide-react';
import { useState } from 'react';
import { PageHeader, Pill, StatCard } from '@/components/gc/admin';
import { UserAvatar } from '@/components/gc/user-avatar';
import { cn } from '@/lib/utils';
import { compactNumber, formatDate, timeAgo } from '@/lib/format';
import type { UserCard } from '@/types';
import { tr } from '@/lib/i18n';

type Stats = {
    users: number;
    users_today: number;
    online: number;
    active_week: number;
    posts: number;
    posts_today: number;
    comments: number;
    likes: number;
    friendships: number;
    banned: number;
    modules_enabled: number;
    modules_total: number;
};

type ChartPoint = { date: string; users: number; posts: number };

type WaitingItem = { key: string; count: number; href: string };

type Props = {
    waiting: WaitingItem[];
    stats: Stats;
    chart?: ChartPoint[];
    heatmap?: HeatmapData;
    latestUsers: (UserCard & { created_at: string })[];
    latestPosts: {
        id: number;
        body: string | null;
        author: UserCard;
        likes_count: number;
        comments_count: number;
        created_at: string;
    }[];
    system: Record<string, string>;
};

const SERIES = {
    posts: { label: tr('Записи'), color: '#22d3ee' },
    users: { label: tr('Реєстрації'), color: '#2f7bff' },
} as const;

function path(points: [number, number][]) {
    if (points.length < 2) {
        return '';
    }

    let d = `M${points[0][0]},${points[0][1]}`;

    for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1];
        const [x1, y1] = points[i];
        const cx = (x0 + x1) / 2;
        d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
    }

    return d;
}

function ActivityChart({ data }: { data: ChartPoint[] }) {
    const [hover, setHover] = useState<number | null>(null);
    const W = 760;
    const H = 240;
    const pad = { t: 16, r: 8, b: 26, l: 8 };
    const max = Math.max(4, ...data.flatMap((d) => [d.users, d.posts]));
    const x = (i: number) =>
        pad.l + (i / (data.length - 1)) * (W - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b);

    const lines = (Object.keys(SERIES) as (keyof typeof SERIES)[]).map(
        (key) => {
            const line = path(
                data.map((d, i) => [x(i), y(d[key])] as [number, number]),
            );

            return {
                key,
                line,
                area: `${line} L${x(data.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`,
            };
        },
    );

    const totals = {
        users: data.reduce((s, d) => s + d.users, 0),
        posts: data.reduce((s, d) => s + d.posts, 0),
    };
    const point = hover !== null ? data[hover] : null;

    return (
        <div>
            <div className="mb-4 flex flex-wrap gap-3.5">
                {(Object.keys(SERIES) as (keyof typeof SERIES)[]).map((key) => (
                    <div key={key} className="flex items-center gap-2.5">
                        <span
                            className="size-2.5 rounded-full"
                            style={{
                                background: SERIES[key].color,
                            }}
                        />
                        <span className="text-sm text-(--gc-text-2)">
                            {SERIES[key].label}
                        </span>
                        <span className="font-display text-lg font-bold text-(--gc-text)">
                            {totals[key]}
                        </span>
                    </div>
                ))}
                {point && (
                    <div className="ml-auto text-sm text-(--gc-text-2)">
                        {formatDate(point.date, false)}:{' '}
                        <span className="text-gc-sky">{point.users}</span> /{' '}
                        <span className="text-(--gc-accent)">
                            {point.posts}
                        </span>
                    </div>
                )}
            </div>
            <svg
                viewBox={`0 0 ${W} ${H}`}
                className="h-[240px] w-full overflow-visible"
                preserveAspectRatio="none"
                onMouseLeave={() => setHover(null)}
            >
                <defs>
                    {lines.map(({ key }) => (
                        <linearGradient
                            key={key}
                            id={`area-${key}`}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            <stop
                                offset="0%"
                                stopColor={SERIES[key].color}
                                stopOpacity="0.35"
                            />
                            <stop
                                offset="100%"
                                stopColor={SERIES[key].color}
                                stopOpacity="0"
                            />
                        </linearGradient>
                    ))}
                </defs>
                {[0.25, 0.5, 0.75, 1].map((f) => (
                    <line
                        key={f}
                        x1={pad.l}
                        x2={W - pad.r}
                        y1={y(max * f)}
                        y2={y(max * f)}
                        stroke="rgb(255 255 255 / 0.05)"
                        strokeDasharray="3 5"
                    />
                ))}
                {lines.map(({ key, line, area }) => (
                    <g key={key}>
                        <path d={area} fill={`url(#area-${key})`} />
                        <path
                            d={line}
                            fill="none"
                            stroke={SERIES[key].color}
                            strokeWidth="2.5"
                            strokeLinecap="round"
                        />
                    </g>
                ))}
                {hover !== null && (
                    <g>
                        <line
                            x1={x(hover)}
                            x2={x(hover)}
                            y1={pad.t}
                            y2={H - pad.b}
                            stroke="rgb(255 255 255 / 0.2)"
                        />
                        {(Object.keys(SERIES) as (keyof typeof SERIES)[]).map(
                            (key) => (
                                <circle
                                    key={key}
                                    cx={x(hover)}
                                    cy={y(data[hover][key])}
                                    r="4.5"
                                    fill="#05070f"
                                    stroke={SERIES[key].color}
                                    strokeWidth="2.5"
                                />
                            ),
                        )}
                    </g>
                )}
                {data.map((d, i) => (
                    <rect
                        key={d.date}
                        x={x(i) - W / data.length / 2}
                        y={0}
                        width={W / data.length}
                        height={H}
                        fill="transparent"
                        onMouseEnter={() => setHover(i)}
                    />
                ))}
                {data.map((d, i) =>
                    (i % 5 === 0 && data.length - 1 - i >= 5) ||
                    i === data.length - 1 ? (
                        <text
                            key={d.date}
                            x={x(i)}
                            y={H - 6}
                            textAnchor={
                                i === 0
                                    ? 'start'
                                    : i === data.length - 1
                                      ? 'end'
                                      : 'middle'
                            }
                            className="fill-white/30 text-xs"
                        >
                            {formatDate(d.date, false)}
                        </text>
                    ) : null,
                )}
            </svg>
        </div>
    );
}

export default function AdminDashboard({
    waiting,
    stats,
    chart,
    heatmap,
    latestUsers,
    latestPosts,
    system,
}: Props) {
    return (
        <>
            <Head title={tr('Адмін-панель')} />
            <PageHeader
                title={tr('Центр керування GameCon')}
                description={tr(
                    'Спершу те, що чекає на вас, далі — показники. Будь-яке налаштування, людину чи розділ швидко знайде пошук (Ctrl K).',
                )}
            />
            <Waiting items={waiting} />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                    label={tr('Користувачі')}
                    value={compactNumber(stats.users)}
                    hint={
                        <>
                            <span className="text-emerald-300">
                                +{stats.users_today}
                            </span>{' '}
                            {tr('сьогодні')}
                        </>
                    }
                    icon={UsersRound}
                />
                <StatCard
                    label={tr('Онлайн зараз')}
                    value={stats.online}
                    hint={tr('{active_week} активних за тиждень', {
                        active_week: stats.active_week,
                    })}
                    icon={Wifi}
                    tone="from-gc-mint to-gc-cyan"
                    delay={60}
                />
                <StatCard
                    label={tr('Записи')}
                    value={compactNumber(stats.posts)}
                    hint={
                        <>
                            <span className="text-emerald-300">
                                +{stats.posts_today}
                            </span>{' '}
                            {tr('сьогодні')}
                        </>
                    }
                    icon={FileText}
                    tone="from-gc-indigo to-gc-purple"
                    delay={120}
                />
                <StatCard
                    label={tr('Реакції')}
                    value={compactNumber(stats.likes)}
                    hint={tr('{compactNumber} коментарів', {
                        compactNumber: compactNumber(stats.comments),
                    })}
                    icon={Heart}
                    tone="from-gc-pink to-[#ff8a5c]"
                    delay={180}
                />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
                <section className="gc-solid rounded-2xl p-3.5 sm:p-4">
                    <div className="mb-4 flex items-center gap-2">
                        <Activity className="size-4 text-sky-400" />
                        <h2 className="font-display text-sm font-semibold text-(--gc-text)/90">
                            {tr('Активність за 30 днів')}
                        </h2>
                    </div>
                    <Deferred
                        data="chart"
                        fallback={
                            <div className="skeleton h-[280px] rounded-2xl" />
                        }
                    >
                        <ActivityChart data={chart ?? []} />
                    </Deferred>
                    <div className="mt-6 mb-3 flex items-center gap-2">
                        <CalendarClock className="size-4 text-sky-400" />
                        <h2 className="font-display text-sm font-semibold text-(--gc-text)/90">
                            {tr('Коли люди активні')}
                        </h2>
                        <span className="text-xs text-(--gc-text-2)">
                            {tr('4 тижні, час київський')}
                        </span>
                    </div>
                    <Deferred
                        data="heatmap"
                        fallback={
                            <div className="skeleton h-[170px] rounded-2xl" />
                        }
                    >
                        {heatmap ? <ActivityHeatmap data={heatmap} /> : <></>}
                    </Deferred>
                </section>

                <div className="grid content-start gap-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="gc-solid rounded-2xl p-4">
                            <UserPlus className="size-4 text-gc-sky" />
                            <div className="mt-3 font-display text-xl font-bold text-(--gc-text) sm:text-2xl">
                                {compactNumber(stats.friendships)}
                            </div>
                            <div className="text-xs text-(--gc-text-2)">
                                {tr('дружб')}
                            </div>
                        </div>
                        <div className="gc-solid rounded-2xl p-4">
                            <Ban className="size-4 text-red-400" />
                            <div className="mt-3 font-display text-xl font-bold text-(--gc-text) sm:text-2xl">
                                {stats.banned}
                            </div>
                            <div className="text-xs text-(--gc-text-2)">
                                {tr('заблоковано')}
                            </div>
                        </div>
                    </div>
                    <Link
                        href="/admin/modules"
                        className="gc-solid group rounded-2xl p-3.5 transition hover:border-white/15"
                    >
                        <div className="flex items-center justify-between">
                            <Blocks className="size-5 text-[#d3b0ff]" />
                            <span className="text-xs text-(--gc-text-2) group-hover:text-(--gc-text-2)">
                                {tr('Керувати →')}
                            </span>
                        </div>
                        <div className="mt-3 font-display text-xl font-bold text-(--gc-text) sm:text-2xl">
                            {stats.modules_enabled}
                            <span className="text-base text-(--gc-text-2)">
                                {' '}
                                / {stats.modules_total}
                            </span>
                        </div>
                        <div className="text-xs text-(--gc-text-2)">
                            {tr('модулів увімкнено')}
                        </div>
                        <div className="gc-solid-2 mt-3 h-1.5 overflow-hidden rounded-full">
                            <div
                                className="h-full rounded-full bg-sky-500"
                                style={{
                                    width: `${(stats.modules_enabled / Math.max(1, stats.modules_total)) * 100}%`,
                                }}
                            />
                        </div>
                    </Link>
                    <section className="gc-solid rounded-2xl p-3.5">
                        <div className="mb-3 flex items-center gap-2">
                            <Server className="size-4 text-sky-400" />
                            <h2 className="font-display text-xs font-semibold text-(--gc-text)">
                                {tr('Система')}
                            </h2>
                        </div>
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                            {Object.entries({
                                PHP: system.php,
                                Laravel: system.laravel,
                                База: system.database,
                                Кеш: system.cache,
                                Черги: system.queue,
                                Режим: system.environment,
                            }).map(([k, v]) => (
                                <div
                                    key={k}
                                    className="flex justify-between gap-2"
                                >
                                    <dt className="text-(--gc-text-2)">{k}</dt>
                                    <dd className="truncate font-medium text-(--gc-text)">
                                        {v}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <section className="gc-solid rounded-2xl p-3.5">
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="font-display text-sm font-semibold text-(--gc-text)/90">
                            {tr('Нові користувачі')}
                        </h2>
                        <Link
                            href="/admin/users"
                            className="-my-2 -mr-2 grid min-h-9 place-items-center px-2 text-xs text-(--gc-text-2) hover:text-(--gc-text)"
                        >
                            {tr('Усі')}
                        </Link>
                    </div>
                    <ul className="divide-y divide-white/[0.05]">
                        {latestUsers.map((u) => (
                            <li
                                key={u.id}
                                className="flex items-center gap-3 py-2.5"
                            >
                                <UserAvatar user={u} size="sm" />
                                <Link
                                    href={`/${u.username}`}
                                    className="min-w-0 flex-1"
                                >
                                    <span className="block text-sm font-medium break-words text-(--gc-text)">
                                        {u.name}
                                    </span>
                                    <span className="block text-xs text-(--gc-text-2)">
                                        @{u.username}
                                    </span>
                                </Link>
                                {u.is_online ? (
                                    <Pill tone="green">{tr('онлайн')}</Pill>
                                ) : null}
                                <span className="text-xs text-(--gc-text-2)">
                                    {timeAgo(u.created_at)}
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
                <section className="gc-solid rounded-2xl p-3.5">
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="font-display text-sm font-semibold text-(--gc-text)/90">
                            {tr('Останні записи')}
                        </h2>
                        <Link
                            href="/admin/posts"
                            className="-my-2 -mr-2 grid min-h-9 place-items-center px-2 text-xs text-(--gc-text-2) hover:text-(--gc-text)"
                        >
                            {tr('Усі')}
                        </Link>
                    </div>
                    <ul className="divide-y divide-white/[0.05]">
                        {latestPosts.map((p) => (
                            <li key={p.id} className="flex gap-3 py-2.5">
                                <UserAvatar
                                    user={p.author}
                                    size="sm"
                                    showOnline={false}
                                />
                                <Link
                                    href={`/posts/${p.id}`}
                                    className="min-w-0 flex-1"
                                >
                                    <span className="block text-xs text-(--gc-text-2)">
                                        <span className="font-medium text-(--gc-text)">
                                            {p.author.name}
                                        </span>{' '}
                                        · {timeAgo(p.created_at)}
                                    </span>
                                    <span className="line-clamp-2 text-sm text-(--gc-text-2)">
                                        {formatText(p.body) || tr('Фото')}
                                    </span>
                                </Link>
                                <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-(--gc-text-2)">
                                    <span className="flex items-center gap-1">
                                        <Heart className="size-3" />{' '}
                                        {p.likes_count}
                                    </span>
                                    <span className="flex items-center gap-1">
                                        <MessageSquare className="size-3" />{' '}
                                        {p.comments_count}
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ul>
                </section>
            </div>
        </>
    );
}

const waitingText = (key: string) =>
    ({
        child_safety: tr('Скарги про безпеку дітей'),
        reports: tr('Скарги'),
        appeals: tr('Оскарження'),
        support: tr('Звернення в підтримку'),
        verification: tr('Заявки на верифікацію'),
        errors: tr('Відкриті помилки сайту'),
        app_errors: tr('Помилки застосунку'),
    })[key] ?? key;

/** Що чекає рішення просто зараз: натиснув — і вже в потрібній черзі. */
function Waiting({ items }: { items: WaitingItem[] }) {
    if (items.length === 0)
        return (
            <p className="gc-solid mb-4 flex items-center gap-2 rounded-2xl p-4 text-sm text-(--gc-text)">
                <CircleCheck className="size-5 text-emerald-400" />
                {tr('Усе розглянуто: нічого не чекає.')}
            </p>
        );
    return (
        <section className="mb-4">
            <h2 className="mb-2 font-display text-base font-semibold">
                {tr('Чекає на вас')}
            </h2>
            <ul className="flex flex-wrap gap-2">
                {items.map((item) => (
                    <li key={item.key}>
                        <Link
                            href={item.href}
                            className={cn(
                                'gc-solid flex min-h-11 items-center gap-2.5 rounded-2xl px-4 text-sm font-medium text-(--gc-text) hover:underline',
                                item.key === 'child_safety' && 'text-red-300',
                            )}
                        >
                            <span className="font-display text-lg font-bold tabular-nums">
                                {item.count}
                            </span>
                            {waitingText(item.key)}
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
