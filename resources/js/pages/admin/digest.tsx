import { Head, Link } from '@inertiajs/react';
import {
    ArrowRight,
    BellOff,
    BellRing,
    ChevronLeft,
    ChevronRight,
    CircleCheck,
    DatabaseBackup,
    LifeBuoy,
    ShieldAlert,
    TriangleAlert,
    UsersRound,
    Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { PageHeader } from '@/components/gc/admin';
import { formatBytes, timeAgo } from '@/lib/format';
import { LOCALE, tr } from '@/lib/i18n';
import { uah } from '@/lib/money';
import { cn } from '@/lib/utils';

type Pair = { now: number; before: number };
type Report = {
    day: string;
    people: { signups: Pair; active: Pair; active_app: Pair };
    reports: {
        new: Pair;
        waiting: number;
        child_safety: number;
        appeals: number;
        appeals_overdue: number;
    };
    support: { new: Pair; waiting: number; oldest_at: string | null };
    errors: {
        failures: Pair;
        requests: Pair;
        site_new: Pair;
        site_open: number;
        app_new: Pair;
        app_open: number;
        jobs_failed: Pair;
    };
    money: {
        count: Pair;
        sums: { currency: string; now: number; before: number }[];
        refunds: Pair;
        failed: Pair;
    };
    backup: {
        ok: boolean;
        last_at: string | null;
        size: number | null;
        count: number;
        cloud_ready: boolean;
        cloud: { at: string; ok: boolean } | null;
    };
    attention: { key: string; count: number; href: string }[];
};

const num = (n: number) => n.toLocaleString(LOCALE);
const dayLabel = (day: string, weekday = false) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(LOCALE, {
        day: 'numeric',
        month: 'long',
        ...(weekday ? { weekday: 'long' as const } : {}),
        timeZone: 'UTC',
    });

/** Зміна проти попередньої доби. Колір лише там, де відомо, що краще. */
function Delta({
    pair,
    good,
    format = num,
}: {
    pair: Pair;
    good?: 'up' | 'down';
    format?: (n: number) => string;
}) {
    const diff = pair.now - pair.before;
    if (diff === 0)
        return <span className="text-white/60">{tr('без змін')}</span>;
    const better = good && (good === 'up' ? diff > 0 : diff < 0);

    return (
        <span
            className={cn(
                'tabular-nums',
                good
                    ? better
                        ? 'text-emerald-300'
                        : 'text-amber-200'
                    : 'text-white/60',
            )}
        >
            {diff > 0 ? '+' : '−'}
            {format(Math.abs(diff))}{' '}
            <span className="text-white/60">
                {tr('(було {n})', { n: format(pair.before) })}
            </span>
        </span>
    );
}

function Row({
    label,
    value,
    children,
}: {
    label: string;
    value: ReactNode;
    children?: ReactNode;
}) {
    return (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
            <dt className="text-sm text-white/75">{label}</dt>
            <dd className="ml-auto text-right text-sm">
                <span className="font-semibold text-white tabular-nums">
                    {value}
                </span>
                {children && <span className="ml-2 text-xs">{children}</span>}
            </dd>
        </div>
    );
}

function Block({
    title,
    icon: Icon,
    href,
    link,
    children,
}: {
    title: string;
    icon: LucideIcon;
    href: string;
    link: string;
    children: ReactNode;
}) {
    return (
        <section className="gc-solid flex flex-col rounded-[20px] p-4 sm:p-5">
            <h2 className="mb-1 flex items-center gap-2 text-[15.5px] font-bold text-white">
                <Icon className="size-[18px] text-sky-400" />
                {title}
            </h2>
            <dl className="divide-y divide-white/[0.06]">{children}</dl>
            <Link
                href={href}
                className="mt-auto inline-flex min-h-11 items-center gap-1.5 self-start pt-1 text-sm text-sky-400 hover:underline"
            >
                {link}
                <ArrowRight className="size-4" />
            </Link>
        </section>
    );
}

const attentionText = (key: string, count: number) =>
    ({
        child_safety: tr('Скарги про безпеку дітей: {count}', { count }),
        backup: tr('Свіжої резервної копії немає'),
        backup_cloud: tr('Копія не потрапила в хмару'),
        appeals_overdue: tr('Прострочені оскарження: {count}', { count }),
        payments_failed: tr('Невдалі оплати за добу: {count}', { count }),
        failures: tr('Збоїв сайту стало помітно більше: {count}', { count }),
        reports: tr('Скарги чекають рішення: {count}', { count }),
        support: tr('Звернення чекають відповіді: {count}', { count }),
    })[key] ?? key;

/** Адмінка → Зведення дня: доба за Києвом проти попередньої й те, що чекає на рішення зараз. */
export default function AdminDigest({
    report,
    previous,
    next,
    notify,
}: {
    report: Report;
    previous: string | null;
    next: string | null;
    notify: boolean;
}) {
    const { people, reports, support, errors, money, backup } = report;
    const step =
        'gc-solid-2 flex size-11 items-center justify-center rounded-xl text-white/80 hover:text-white';

    return (
        <>
            <Head title={tr('Зведення дня — адмінка')} />
            <PageHeader
                title={tr('Зведення дня')}
                description={tr(
                    'Що сталося за добу за Києвом і як це проти попередньої. Те, що чекає рішення, показано станом на зараз.',
                )}
                actions={
                    <nav
                        aria-label={tr('День')}
                        className="flex items-center gap-2"
                    >
                        {previous ? (
                            <Link
                                href={`/admin/digest?day=${previous}`}
                                aria-label={tr('Попередній день')}
                                className={step}
                            >
                                <ChevronLeft className="size-5" />
                            </Link>
                        ) : (
                            <span className={cn(step, 'opacity-35')}>
                                <ChevronLeft className="size-5" />
                            </span>
                        )}
                        <span className="min-w-36 text-center text-sm font-semibold text-white">
                            {dayLabel(report.day, true)}
                        </span>
                        {next ? (
                            <Link
                                href={`/admin/digest?day=${next}`}
                                aria-label={tr('Наступний день')}
                                className={step}
                            >
                                <ChevronRight className="size-5" />
                            </Link>
                        ) : (
                            <span className={cn(step, 'opacity-35')}>
                                <ChevronRight className="size-5" />
                            </span>
                        )}
                    </nav>
                }
            />

            <section className="gc-solid mb-3 rounded-[20px] p-4 sm:p-5">
                <h2 className="mb-2 text-[15.5px] font-bold text-white">
                    {tr('Потребує уваги зараз')}
                </h2>
                {report.attention.length === 0 ? (
                    <p className="flex items-center gap-2 text-sm text-white/75">
                        <CircleCheck className="size-5 text-emerald-300" />
                        {tr('Нічого термінового.')}
                    </p>
                ) : (
                    <ul className="grid gap-1.5 sm:grid-cols-2">
                        {report.attention.map((item) => (
                            <li key={item.key}>
                                <Link
                                    href={item.href}
                                    className="gc-solid-2 flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-white hover:underline"
                                >
                                    <TriangleAlert
                                        className={cn(
                                            'size-4 shrink-0',
                                            ['child_safety', 'backup'].includes(
                                                item.key,
                                            )
                                                ? 'text-red-400'
                                                : 'text-amber-200',
                                        )}
                                    />
                                    <span className="min-w-0 flex-1">
                                        {attentionText(item.key, item.count)}
                                    </span>
                                    <ArrowRight className="size-4 shrink-0 text-white/50" />
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                <Block
                    title={tr('Люди')}
                    icon={UsersRound}
                    href="/admin/metrics"
                    link={tr('Метрики')}
                >
                    <Row
                        label={tr('Реєстрації')}
                        value={num(people.signups.now)}
                    >
                        <Delta pair={people.signups} good="up" />
                    </Row>
                    <Row
                        label={tr('Активні люди')}
                        value={num(people.active.now)}
                    >
                        <Delta pair={people.active} good="up" />
                    </Row>
                    <Row
                        label={tr('З них у застосунку')}
                        value={num(people.active_app.now)}
                    >
                        <Delta pair={people.active_app} good="up" />
                    </Row>
                </Block>

                <Block
                    title={tr('Скарги')}
                    icon={ShieldAlert}
                    href="/admin/moderation"
                    link={tr('Модерація')}
                >
                    <Row label={tr('Нові')} value={num(reports.new.now)}>
                        <Delta pair={reports.new} good="down" />
                    </Row>
                    <Row
                        label={tr('Чекають рішення')}
                        value={num(reports.waiting)}
                    />
                    <Row label={tr('Оскарження')} value={num(reports.appeals)}>
                        {reports.appeals_overdue > 0 && (
                            <span className="text-amber-200">
                                {tr('прострочено {n}', {
                                    n: reports.appeals_overdue,
                                })}
                            </span>
                        )}
                    </Row>
                </Block>

                <Block
                    title={tr('Підтримка')}
                    icon={LifeBuoy}
                    href="/admin/support"
                    link={tr('Черга звернень')}
                >
                    <Row
                        label={tr('Нові звернення')}
                        value={num(support.new.now)}
                    >
                        <Delta pair={support.new} />
                    </Row>
                    <Row
                        label={tr('Чекають відповіді')}
                        value={num(support.waiting)}
                    />
                    {support.oldest_at && (
                        <Row
                            label={tr('Найдовше чекає')}
                            value={timeAgo(support.oldest_at)}
                        />
                    )}
                </Block>

                <Block
                    title={tr('Помилки')}
                    icon={TriangleAlert}
                    href="/admin/health"
                    link={tr('Здоров’я сайту')}
                >
                    <Row
                        label={tr('Збої сайту')}
                        value={num(errors.failures.now)}
                    >
                        <Delta pair={errors.failures} good="down" />
                    </Row>
                    <Row
                        label={tr('Нові помилки сайту')}
                        value={num(errors.site_new.now)}
                    >
                        <span className="text-white/60">
                            {tr('відкрито {n}', { n: num(errors.site_open) })}
                        </span>
                    </Row>
                    <Row
                        label={tr('Нові помилки застосунку')}
                        value={num(errors.app_new.now)}
                    >
                        <span className="text-white/60">
                            {tr('відкрито {n}', { n: num(errors.app_open) })}
                        </span>
                    </Row>
                    <Row
                        label={tr('Провалені задачі')}
                        value={num(errors.jobs_failed.now)}
                    >
                        <Delta pair={errors.jobs_failed} good="down" />
                    </Row>
                    <Row
                        label={tr('Запити до сайту')}
                        value={num(errors.requests.now)}
                    >
                        <Delta pair={errors.requests} />
                    </Row>
                </Block>

                <Block
                    title={tr('Оплати')}
                    icon={Wallet}
                    href="/admin/revenue"
                    link={tr('Доходи')}
                >
                    {money.sums.map((sum) => {
                        const format = (n: number) =>
                            sum.currency === 'UAH'
                                ? uah(n)
                                : `${num(n / 100)} ${sum.currency}`;
                        return (
                            <Row
                                key={sum.currency}
                                label={
                                    sum.currency === 'UAH'
                                        ? tr('Сума')
                                        : tr('Сума, {currency}', {
                                              currency: sum.currency,
                                          })
                                }
                                value={format(sum.now)}
                            >
                                <Delta pair={sum} good="up" format={format} />
                            </Row>
                        );
                    })}
                    <Row label={tr('Кількість')} value={num(money.count.now)}>
                        <Delta pair={money.count} good="up" />
                    </Row>
                    <Row label={tr('Невдалі')} value={num(money.failed.now)}>
                        <Delta pair={money.failed} good="down" />
                    </Row>
                    <Row
                        label={tr('Повернення')}
                        value={num(money.refunds.now)}
                    >
                        <Delta pair={money.refunds} good="down" />
                    </Row>
                </Block>

                <Block
                    title={tr('Резервні копії')}
                    icon={DatabaseBackup}
                    href="/admin/system"
                    link={tr('Журнали й копії')}
                >
                    <Row
                        label={tr('Стан')}
                        value={
                            <span
                                className={
                                    backup.ok
                                        ? 'text-emerald-300'
                                        : 'text-red-400'
                                }
                            >
                                {backup.ok
                                    ? tr('Копія свіжа')
                                    : tr('Свіжої копії немає')}
                            </span>
                        }
                    />
                    <Row
                        label={tr('Остання')}
                        value={
                            backup.last_at
                                ? timeAgo(backup.last_at)
                                : tr('ще не було')
                        }
                    >
                        {backup.size !== null && (
                            <span className="text-white/60">
                                {formatBytes(backup.size)}
                            </span>
                        )}
                    </Row>
                    <Row
                        label={tr('У хмарі')}
                        value={
                            !backup.cloud_ready
                                ? tr('не підключено')
                                : backup.cloud === null
                                  ? tr('ще не було')
                                  : backup.cloud.ok
                                    ? timeAgo(backup.cloud.at)
                                    : tr('не вдалося')
                        }
                    />
                </Block>
            </div>

            <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-white/65">
                {notify ? (
                    <BellRing className="size-4" />
                ) : (
                    <BellOff className="size-4" />
                )}
                {notify
                    ? tr('Щодня о 08:41 зведення приходить сповіщенням.')
                    : tr('Щоденне сповіщення вимкнено.')}
                <Link
                    href="/settings/notifications"
                    className="inline-flex min-h-10 items-center text-sky-400 hover:underline"
                >
                    {tr('Налаштування сповіщень')}
                </Link>
            </p>
        </>
    );
}
